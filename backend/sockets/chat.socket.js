// ============================================================
// PixelMatch - Real-time FR-7 Text Chat Socket Handler
// Secure handshake auth, DB role-based authorization, server-side
// room management, atomic sequence numbers & idempotency.
// ============================================================

const jwt = require("jsonwebtoken");
const Channel = require("../models/Channel");
const Message = require("../models/Message");
const Booking = require("../models/Booking");
const Conversation = require("../models/Conversation");
const { getBookingMembership, canAccessChannel } = require("../utils/chatMembership");
const {
  ChatError,
  sendConversationMessage,
  markConversationRead,
  markDeliveredOnConnect,
  isUserOnline,
  loadConversationFor,
} = require("../utils/conversationMessaging");

const MAX_MESSAGE_LENGTH = parseInt(process.env.CHAT_MAX_MESSAGE_LENGTH) || 2000;
const READ_ONLY_DAYS = parseInt(process.env.CHAT_READ_ONLY_DAYS) || 30;
const idempotencyLocks = new Map();

async function withIdempotencyLock(key, task) {
  const previous = idempotencyLocks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  idempotencyLocks.set(key, current);
  await previous;
  try {
    return await task();
  } finally {
    release();
    if (idempotencyLocks.get(key) === current) idempotencyLocks.delete(key);
  }
}

function getRoomName(bookingId, channelType) {
  return `booking:${bookingId}:channel:${channelType}`;
}

const chatSocket = (io) => {
  // ── 1. Handshake Authentication ───────────────────────────────────────────
  io.use((socket, next) => {
    let token = socket.handshake.auth?.token || socket.handshake.auth?.Authorization;
    if (!token && socket.handshake.headers?.authorization) {
      token = socket.handshake.headers.authorization;
    }
    if (!token && socket.handshake.query?.token) {
      token = socket.handshake.query.token;
    }

    if (!token) {
      console.warn(`[SOCKET SERVER AUTH] Connection ${socket.id} rejected: Token required in handshake auth/headers`);
      return next(new Error("Authentication error: Token required"));
    }

    if (token.startsWith("Bearer ")) {
      token = token.slice(7).trim();
    }

    const secret = process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET;
    if (!secret) {
      console.error(`[SOCKET SERVER AUTH] Connection ${socket.id} rejected: Secret key unconfigured`);
      return next(new Error("Authentication error: Secret key unconfigured"));
    }

    try {
      const decoded = jwt.verify(token, secret);
      socket.user = decoded;
      next();
    } catch (err) {
      console.warn(`[SOCKET SERVER AUTH] Connection ${socket.id} rejected: ${err.name} - ${err.message}`);
      return next(new Error(`Authentication error: ${err.message}`));
    }
  });

  io.on("connection", (socket) => {
    const userId = (socket.user._id || socket.user.id || socket.user.userId || "anonymous").toString();
    console.log(`[SOCKET SERVER] User ${userId} connected on socket ${socket.id}`);

    // Join user's personal room for direct system notifications
    socket.join(`user:${userId}`);
    io.to(`presence:${userId}`).emit("presence:update", { userId, online: true });
    // Anything sent while this user was offline is now delivered (grey ✓✓)
    markDeliveredOnConnect(io, userId).catch((err) => console.warn("[Socket] delivered sync failed:", err.message));

    // ── 2. Join Channel Room (Server-Side Room Names) ───────────────────────
    socket.on("join_channel", async (data, ack) => {
      const callback = typeof ack === "function" ? ack : () => {};
      try {
        const { bookingId, channelType } = data || {};
        if (!bookingId || !["CLIENT", "TEAM"].includes(channelType)) {
          return callback({ success: false, status: 400, message: "Invalid parameters" });
        }

        const { membership, booking } = await getBookingMembership(userId, bookingId);
        if (!membership || !canAccessChannel(membership, channelType, booking)) {
          return callback({ success: false, status: 404, message: "Booking or channel not found" });
        }

        const roomName = getRoomName(bookingId, channelType);
        socket.join(roomName);

        const statusUpper = (booking.status || "").toUpperCase();
        const isCompletedOrCancelled = ["COMPLETED", "CANCELLED"].includes(statusUpper);
        let readOnly = false;

        if (isCompletedOrCancelled) {
          const completedDate = booking.completedAt || booking.updatedAt;
          const daysDiff = (Date.now() - new Date(completedDate).getTime()) / (1000 * 86400);
          if (daysDiff > READ_ONLY_DAYS) {
            return callback({ success: false, status: 404, message: "Channel closed" });
          }
          readOnly = true;
        }

        callback({
          success: true,
          role: membership,
          readOnly,
          bookingStatus: booking.status,
        });
      } catch (error) {
        console.error("[Socket] join_channel error:", error);
        callback({ success: false, status: 500, message: error.message });
      }
    });

    // ── 3. Send Message (Idempotent, Atomic Sequence, Persist-Before-Emit) ────
    socket.on("send_message", async (data, ack) => {
      const callback = typeof ack === "function" ? ack : () => {};
      try {
        const { bookingId, channelType, content, clientMessageId, messageType, attachment } = data || {};
        if (!bookingId || !["CLIENT", "TEAM"].includes(channelType) || !clientMessageId) {
          return callback({ success: false, status: 400, message: "Invalid message payload" });
        }

        const trimmedContent = (content || "").trim();
        const msgType = messageType || "text";
        if (msgType === "text" && !trimmedContent) {
          return callback({ success: false, status: 400, message: "Message content cannot be empty" });
        }

        if (trimmedContent.length > MAX_MESSAGE_LENGTH) {
          return callback({
            success: false,
            status: 400,
            message: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
          });
        }

        // Authorize membership against DB
        const { membership, booking } = await getBookingMembership(userId, bookingId);
        if (!membership || !booking) {
          socket.leave(getRoomName(bookingId, channelType));
          return callback({ success: false, status: 404, message: "Booking or channel not found" });
        }

        // Check booking status rules
        const statusUpper = (booking.status || "").toUpperCase();
        if (["PENDING", "REJECTED"].includes(statusUpper)) {
          return callback({
            success: false,
            status: 400,
            message: "Messaging is disabled for pending or rejected bookings",
          });
        }

        if (["COMPLETED", "CANCELLED"].includes(statusUpper)) {
          return callback({
            success: false,
            status: 400,
            message: "Booking is completed/cancelled and read-only",
          });
        }

        if (!canAccessChannel(membership, channelType, booking)) {
          socket.leave(getRoomName(bookingId, channelType));
          return callback({ success: false, status: 404, message: "Booking or channel not found" });
        }

        // Find or create Channel atomically
        const channel = await Channel.findOneAndUpdate(
          { booking: bookingId, channelType },
          { $setOnInsert: { booking: bookingId, channelType, seq: 0 } },
          { upsert: true, new: true }
        );

        const lockKey = `${channel._id}:${userId}:${clientMessageId}`;
        const messageResult = await withIdempotencyLock(lockKey, async () => {
          // Check and create are serialized per sender/message ID. This
          // closes the race where concurrent retries all pass findOne().
          const existingMsg = await Message.findOne({
            channel: channel._id,
            sender: userId,
            clientMessageId,
          }).populate("sender", "fullName email avatar role activeRole");
          if (existingMsg) return { existingMsg };

          try {
            const updatedChannel = await Channel.findByIdAndUpdate(
              channel._id,
              { $inc: { seq: 1 } },
              { new: true, upsert: true }
            );

            const messageDoc = await Message.create({
              channel: channel._id,
              booking: bookingId,
              channelType,
              seq: updatedChannel.seq,
              sender: userId,
              content: trimmedContent,
              messageType: msgType,
              attachment: attachment || null,
              clientMessageId,
            });
            return { messageDoc };
          } catch (dbErr) {
            if (dbErr.code === 11000) {
              const dupMsg = await Message.findOne({
                channel: channel._id,
                sender: userId,
                clientMessageId,
              }).populate("sender", "fullName email avatar role activeRole");
              if (dupMsg) return { existingMsg: dupMsg };
            }
            throw dbErr;
          }
        });

        if (messageResult.existingMsg) {
          return callback({ success: true, data: messageResult.existingMsg });
        }
        const messageDoc = messageResult.messageDoc;

        const populatedMessage = await Message.findById(messageDoc._id).populate(
          "sender",
          "fullName email avatar role activeRole"
        );

        // Broadcast to channel room
        const roomName = getRoomName(bookingId, channelType);
        io.to(roomName).emit("message_received", populatedMessage);
        
        // Emit inbox:update to members
        let targetUserIds = [];
        if (channelType === "CLIENT") {
           targetUserIds.push(booking.client.toString());
           targetUserIds.push(booking.contractor.toString());
           booking.freelancers.forEach(f => {
              if (["assigned", "accepted"].includes((f.status||"").toLowerCase()) && f.user) {
                 targetUserIds.push(f.user.toString());
              }
           });
        } else if (channelType === "TEAM") {
           targetUserIds.push(booking.contractor.toString());
           booking.freelancers.forEach(f => {
              if (["assigned", "accepted"].includes((f.status||"").toLowerCase()) && f.user) {
                 targetUserIds.push(f.user.toString());
              }
           });
        }
        
        targetUserIds = [...new Set(targetUserIds)].filter(id => id !== userId.toString());
        
        targetUserIds.forEach(targetId => {
           io.to(`user:${targetId}`).emit("inbox:update", {
               channelId: channel._id,
               bookingId: booking._id,
               lastMessage: populatedMessage,
               seq: messageDoc.seq,
               unreadDelta: 1
           });

           try {
             const Notification = require("../models/Notification");
             const { NOTIFICATION_TYPES } = require("../utils/constants");
             const { sendPush } = require("../services/pushNotificationService");
             const preview = trimmedContent ? (trimmedContent.length > 80 ? trimmedContent.slice(0, 77) + "..." : trimmedContent) : "Sent an attachment";
             Notification.create({
               recipient: targetId,
               sender: userId,
               type: NOTIFICATION_TYPES.NEW_CHAT_MESSAGE,
               title: `New message in ${channelType} chat`,
               body: preview,
               data: {
                 bookingId: booking._id.toString(),
                 channelType,
                 channelId: channel._id.toString(),
                 seq: messageDoc.seq,
               },
             }).catch((e) => console.log("[Chat Notice] DB error:", e.message));

             sendPush(
               targetId,
               `New message in ${channelType} chat`,
               preview,
               { type: "chat", bookingId: booking._id.toString(), channelType }
             ).catch((e) => console.log("[Chat Push] Notice:", e.message));
           } catch (_) {}
        });

        // Acknowledge back to sender
        callback({ success: true, data: populatedMessage });
      } catch (error) {
        console.error("[Socket] send_message error:", error);
        callback({ success: false, status: 500, message: "Failed to send message: " + error.message });
      }
    });

    socket.on("channel:read", async (data, ack) => {
      const callback = typeof ack === "function" ? ack : () => {};
      try {
          const { channelId, seq } = data || {};
          if (!channelId || seq === undefined) {
             return callback({ success: false, message: "Invalid parameters" });
          }
          const channel = await Channel.findById(channelId);
          if (!channel) {
             return callback({ success: false, message: "Channel not found" });
          }
          const currentLastRead = channel.lastReadSeq?.get(userId.toString()) || 0;
          const newSeq = Math.min(seq, channel.seq);
          
          if (newSeq > currentLastRead) {
             const key = `lastReadSeq.${userId.toString()}`;
             await Channel.updateOne({ _id: channelId }, { $set: { [key]: newSeq } });
          }
          callback({ success: true });
      } catch (err) {
          callback({ success: false, message: err.message });
      }
    });

    // ── 5. Legacy Conversation Sockets ───────────────────────────────────────
    // ── Direct conversations (client <-> photographer) ──────────────────────
    // All logic lives in utils/conversationMessaging.js (shared with REST).
    const fail = (callback, err) => {
      if (err instanceof ChatError) {
        return callback({ success: false, status: err.status, message: err.message, ...err.extra });
      }
      console.error("[Socket] conversation error:", err);
      return callback({ success: false, status: 500, message: err.message });
    };

    socket.on("join_conversation", async (data, ack) => {
      const callback = typeof ack === "function" ? ack : () => {};
      try {
        const { conversationId } = data || {};
        if (!conversationId) return callback({ success: false, status: 400, message: "Invalid parameters" });
        await loadConversationFor(userId, conversationId);
        socket.join(`conversation:${conversationId}`);
        callback({ success: true, readOnly: false });
        // Opening the chat reads everything from the other side (blue ticks)
        await markConversationRead(io, { userId, conversationId });
      } catch (err) {
        fail(callback, err);
      }
    });

    socket.on("leave_conversation", (data) => {
      const { conversationId } = data || {};
      if (conversationId) socket.leave(`conversation:${conversationId}`);
    });

    socket.on("send_conversation_message", async (data, ack) => {
      const callback = typeof ack === "function" ? ack : () => {};
      try {
        const { conversationId, content, clientMessageId, messageType, attachment } = data || {};
        if (!conversationId || !clientMessageId) {
          return callback({ success: false, status: 400, message: "Invalid payload" });
        }
        const msg = await sendConversationMessage(io, {
          userId, conversationId, content, messageType, attachment, clientMessageId,
        });
        callback({ success: true, data: msg });
      } catch (err) {
        fail(callback, err);
      }
    });

    // Client tells us it has seen new messages while the chat is open
    socket.on("conversation:read", async (data, ack) => {
      const callback = typeof ack === "function" ? ack : () => {};
      try {
        const { conversationId } = data || {};
        if (!conversationId) return callback({ success: false, status: 400, message: "Invalid parameters" });
        const updated = await markConversationRead(io, { userId, conversationId });
        callback({ success: true, updated });
      } catch (err) {
        fail(callback, err);
      }
    });

    socket.on("conversation:typing", async (data) => {
      const { conversationId, isTyping } = data || {};
      if (!conversationId || !socket.rooms.has(`conversation:${conversationId}`)) return;
      socket.to(`conversation:${conversationId}`).emit("conversation:typing", {
        conversationId, userId, isTyping: !!isTyping,
      });
    });

    // Presence: watch a user and get live online/offline updates
    socket.on("presence:watch", async (data, ack) => {
      const callback = typeof ack === "function" ? ack : () => {};
      const { userId: target } = data || {};
      if (!target) return callback({ success: false });
      socket.join(`presence:${target}`);
      callback({ success: true, userId: target, online: await isUserOnline(io, target) });
    });

    // ── 6. Live Location Updates (FR-2 / FR-7 Throttled) ─────────────────────
    socket.on("location:update", async (data) => {
      try {
        const { latitude, longitude, city } = data || {};
        if (latitude != null && longitude != null) {
          console.log(`[SOCKET SERVER] User ${userId} location update: lat=${latitude}, lng=${longitude}, city=${city || 'n/a'}`);
          const mongoose = require("mongoose");
          if (mongoose.Types.ObjectId.isValid(userId)) {
            const PhotographerProfile = require("../models/PhotographerProfile");
            await PhotographerProfile.findOneAndUpdate(
              { user: userId },
              {
                $set: {
                  "location.lat": latitude,
                  "location.lng": longitude,
                  ...(city ? { "location.city": city } : {}),
                },
              }
            );
          }
        }
      } catch (err) {
        console.warn(`[SOCKET SERVER] location:update error for user ${userId}:`, err.message);
      }
    });

    // ── 7. Disconnect & Error Handling ───────────────────────────────────────
    socket.on("disconnect", async (reason) => {
      console.log(`[SOCKET SERVER] User ${userId} disconnected from socket ${socket.id}, reason: ${reason}`);
      // Only "offline" once the user's last socket is gone
      try {
        if (!(await isUserOnline(io, userId))) {
          io.to(`presence:${userId}`).emit("presence:update", { userId, online: false, lastSeen: new Date().toISOString() });
        }
      } catch (_) { /* presence is best-effort */ }
    });

    socket.on("error", (err) => {
      console.error(`[SOCKET SERVER ERROR] User ${userId} socket error on ${socket.id}:`, err?.message || err);
    });
  });
};

module.exports = chatSocket;
