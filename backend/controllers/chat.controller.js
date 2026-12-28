// ============================================================
// PixelMatch - Chat Controller (FR-7 Text Chat & REST Fallback)
// Handles channel-based history, reconnect catch-up, REST send,
// and legacy conversation endpoints with strict membership checks.
// ============================================================

const Channel = require("../models/Channel");
const Message = require("../models/Message");
const Conversation = require("../models/Conversation");
const Booking = require("../models/Booking");
const { getBookingMembership, canAccessChannel } = require("../utils/chatMembership");
const { uploadToCloudinary } = require("../utils/cloudinaryUploader");
const { checkMessagingAllowed } = require("../utils/profileCompleteness");
const {
  ChatError,
  sendConversationMessage,
  markConversationRead,
  listConversationMessages,
} = require("../utils/conversationMessaging");

const MAX_MESSAGE_LENGTH = parseInt(process.env.CHAT_MAX_MESSAGE_LENGTH) || 2000;
const READ_ONLY_DAYS = parseInt(process.env.CHAT_READ_ONLY_DAYS) || 30;

// ── FR-7 CHANNEL REST ENDPOINTS ──────────────────────────────────────────────

/**
 * GET /api/v1/chat/bookings/:bookingId/channels/:channelType/messages
 * Retrieves message history or catch-up messages for a booking channel.
 * Query params:
 *   - before: Get messages with seq < before (for older history pagination)
 *   - lastSeq: Get messages with seq > lastSeq (for reconnect catch-up)
 *   - limit: Number of messages to return (default 50)
 */
exports.getChannelMessages = async (req, res) => {
  try {
    const { bookingId, channelType } = req.params;
    const userId = req.user._id || req.user.id;

    if (!["CLIENT", "TEAM"].includes(channelType)) {
      return res.status(400).json({ success: false, message: "Invalid channel type" });
    }

    // Membership check — non-members get 404
    const { membership, booking } = await getBookingMembership(userId, bookingId);
    if (!membership || !canAccessChannel(membership, channelType, booking)) {
      return res.status(404).json({ success: false, message: "Booking or channel not found" });
    }

    const channel = await Channel.findOne({ booking: bookingId, channelType });
    if (!channel) {
      return res.status(200).json({ success: true, count: 0, data: [] });
    }

    const query = { channel: channel._id };
    const limit = Math.min(parseInt(req.query.limit) || 50, 100);

    if (req.query.lastSeq !== undefined) {
      // Reconnect catch-up: fetch messages AFTER lastSeq
      query.seq = { $gt: parseInt(req.query.lastSeq) };
    } else if (req.query.before !== undefined) {
      // Older history pagination: fetch messages BEFORE sequence
      query.seq = { $lt: parseInt(req.query.before) };
    }

    // Filter out messages before the user's clear timestamp
    const clearedAt = channel.clearedAt && channel.clearedAt.get(userId.toString());
    if (clearedAt) {
      query.createdAt = { $gt: clearedAt };
    }

    const messages = await Message.find(query)
      .sort({ seq: 1 })
      .limit(limit)
      .populate("sender", "fullName email avatar role activeRole");

    return res.status(200).json({
      success: true,
      count: messages.length,
      data: messages,
    });
  } catch (error) {
    console.error("Error in getChannelMessages:", error);
    return res.status(500).json({ success: false, message: "Fetch channel messages failed: " + error.message });
  }
};

/**
 * POST /api/v1/chat/bookings/:bookingId/channels/:channelType/messages
 * REST Fallback for sending a message to a booking channel.
 */
exports.sendChannelMessage = async (req, res) => {
  try {
    const { bookingId, channelType } = req.params;
    const { content, clientMessageId, messageType, attachment } = req.body;
    const userId = req.user._id || req.user.id;

    if (!["CLIENT", "TEAM"].includes(channelType)) {
      return res.status(400).json({ success: false, message: "Invalid channel type" });
    }

    const trimmedContent = (content || "").trim();
    if (!trimmedContent && !attachment) {
      return res.status(400).json({ success: false, message: "Message content cannot be empty" });
    }

    if (trimmedContent.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
      });
    }

    if (!clientMessageId) {
      return res.status(400).json({ success: false, message: "clientMessageId is required" });
    }

    // Membership check — non-members get 404
    const { membership, booking } = await getBookingMembership(userId, bookingId);
    if (!membership || !canAccessChannel(membership, channelType, booking)) {
      return res.status(404).json({ success: false, message: "Booking or channel not found" });
    }

    // Lifecycle status rules
    if (["PENDING", "REJECTED"].includes(booking.status)) {
      return res.status(400).json({ success: false, message: "Messaging is disabled for pending or rejected bookings" });
    }

    if (["COMPLETED", "CANCELLED"].includes(booking.status)) {
      return res.status(400).json({ success: false, message: "Booking is completed/cancelled and read-only" });
    }

    // Find or create Channel atomically
    const channel = await Channel.findOneAndUpdate(
      { booking: bookingId, channelType },
      { $setOnInsert: { booking: bookingId, channelType, seq: 0 } },
      { upsert: true, new: true }
    );

    // Idempotency check
    const existingMsg = await Message.findOne({
      channel: channel._id,
      sender: userId,
      clientMessageId,
    }).populate("sender", "fullName email avatar role activeRole");

    if (existingMsg) {
      return res.status(200).json({ success: true, data: existingMsg });
    }

    let messageDoc;
    try {
      // Atomic sequence increment and auto-read for sender
      const updatedChannel = await Channel.findByIdAndUpdate(
        channel._id,
        { 
            $inc: { seq: 1 },
            $set: { [`lastReadSeq.${userId}`]: channel.seq + 1 }
        },
        { new: true, upsert: true }
      );

      messageDoc = await Message.create({
        channel: channel._id,
        booking: bookingId,
        channelType,
        seq: updatedChannel.seq,
        sender: userId,
        content: trimmedContent,
        clientMessageId,
        messageType: messageType || "text",
        attachment: attachment
          ? {
              url: attachment.url || null,
              publicId: attachment.publicId || null,
              fileName: attachment.fileName || attachment.name || null,
              fileSize: attachment.fileSize || attachment.size || null,
            }
          : null,
      });
    } catch (dbErr) {
      if (dbErr.code === 11000) {
        const dupMsg = await Message.findOne({
          channel: channel._id,
          sender: userId,
          clientMessageId,
        }).populate("sender", "fullName email avatar role activeRole");
        if (dupMsg) {
          return res.status(200).json({ success: true, data: dupMsg });
        }
      }
      throw dbErr;
    }

    const populatedMessage = await Message.findById(messageDoc._id).populate(
      "sender",
      "fullName email avatar role activeRole"
    );

    // Determine target recipient user IDs
    let targetUserIds = [];
    if (channelType === "CLIENT") {
      if (booking.client) targetUserIds.push(booking.client.toString());
      if (booking.contractor) targetUserIds.push(booking.contractor.toString());
      (booking.freelancers || []).forEach((f) => {
        const fId = f?.user ? f.user.toString() : f?.toString();
        if (fId) targetUserIds.push(fId);
      });
    } else if (channelType === "TEAM") {
      if (booking.contractor) targetUserIds.push(booking.contractor.toString());
      (booking.freelancers || []).forEach((f) => {
        const fId = f?.user ? f.user.toString() : f?.toString();
        if (fId) targetUserIds.push(fId);
      });
    }
    targetUserIds = [...new Set(targetUserIds)].filter((id) => id !== userId.toString());

    // Emit via Socket.IO if server is attached
    const io = req.app?.get ? req.app.get("io") : null;
    if (io) {
      const roomName = `booking:${bookingId}:channel:${channelType}`;
      io.to(roomName).emit("message_received", populatedMessage);

      targetUserIds.forEach((targetId) => {
        io.to(`user:${targetId}`).emit("inbox:update", {
          channelId: channel._id,
          bookingId: booking._id,
          lastMessage: populatedMessage,
          seq: messageDoc.seq,
          unreadDelta: 1,
        });
      });
    }

    // Persist in-app notification & push alert for recipients
    targetUserIds.forEach((targetId) => {
      try {
        const Notification = require("../models/Notification");
        const { NOTIFICATION_TYPES } = require("../utils/constants");
        const { sendPush } = require("../services/pushNotificationService");
        const preview = trimmedContent
          ? trimmedContent.length > 80
            ? trimmedContent.slice(0, 77) + "..."
            : trimmedContent
          : "Sent an attachment";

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

        sendPush(targetId, `New message in ${channelType} chat`, preview, {
          type: "chat",
          bookingId: booking._id.toString(),
          channelType,
        }).catch((e) => console.log("[Chat Push] Notice:", e.message));
      } catch (_) {}
    });

    return res.status(201).json({ success: true, data: populatedMessage });
  } catch (error) {
    console.error("Error in sendChannelMessage:", error);
    return res.status(500).json({ success: false, message: "Send channel message failed: " + error.message });
  }
};

exports.uploadChatImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No image file provided" });
    }

    // Direct conversations share the photographer profile gate with text messages.
    if (req.body && req.body.conversationId) {
      const blocked = await checkMessagingAllowed(req.user);
      if (blocked) return res.status(403).json(blocked);
    }

    const { streamUploadToCloudinary } = require("../utils/cloudinaryUploader");
    const result = await streamUploadToCloudinary(req.file.buffer, "pixelmatch/chat");

    // Photographers sending several photos ask for delivery order (solo half,
    // solo full, couple half, couple full). Never fails the upload.
    const wantsSort = String(req.body?.classify || "").toLowerCase() === "true";
    const deliverySort = wantsSort && req.user?.role === "photographer"
      ? await require("../services/chatPhotoSort").classifyChatPhoto(result.secure_url)
      : undefined;

    return res.status(201).json({
      success: true,
      data: {
        url: result.secure_url,
        publicId: result.public_id,
        format: result.format,
        width: result.width,
        height: result.height,
        bytes: result.bytes,
        ...(deliverySort && { deliverySort }),
      },
    });
  } catch (error) {
    console.error("[ChatController] uploadChatImage error:", error);
    return res.status(500).json({ success: false, message: "Upload failed: " + error.message });
  }
};

exports.getInboxChannels = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const Conversation = require("../models/Conversation");

    const bookings = await Booking.find({
      $or: [
        { client: userId },
        { contractor: userId },
        { "freelancers.user": userId, "freelancers.status": { $in: ["assigned", "accepted"] } }
      ]
    }).populate("client contractor freelancers.user", "fullName avatar");

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const activeBookings = bookings.filter(b => {
      if (["COMPLETED", "CANCELLED", "REJECTED"].includes((b.status||"").toUpperCase())) {
        return b.updatedAt >= thirtyDaysAgo;
      }
      return true;
    });

    const bookingIds = activeBookings.map(b => b._id);
    const dbChannels = await Channel.find({ booking: { $in: bookingIds } }).lean();
    
    let inboxItems = [];

    for (const b of activeBookings) {
      let isClient = b.client && b.client._id.toString() === userId.toString();
      let isContractor = b.contractor && b.contractor._id.toString() === userId.toString();
      let isFreelancer = b.freelancers.some(f => f.user && f.user._id.toString() === userId.toString() && ["assigned", "accepted"].includes((f.status||"").toLowerCase()));
      
      const hasFreelancers = b.freelancers.some(f => ["assigned", "accepted"].includes((f.status||"").toLowerCase()));

      let state = ["COMPLETED", "CANCELLED", "REJECTED"].includes((b.status||"").toUpperCase()) ? "read_only" : "open";
      if (["PENDING", "REJECTED"].includes((b.status||"").toUpperCase())) {
         state = "disabled";
      }

      const buildCounterparts = (excludeClient) => {
          let users = [];
          if (!excludeClient && !isClient && b.client) users.push(b.client);
          if (!isContractor && b.contractor) users.push(b.contractor);
          b.freelancers.forEach(f => {
              if (f.user && f.user._id.toString() !== userId.toString() && ["assigned", "accepted"].includes((f.status||"").toLowerCase())) {
                  users.push(f.user);
              }
          });
          return users.map(u => ({ id: u._id, name: u.fullName, avatar: u.avatar }));
      };

      if (isClient || isContractor || isFreelancer) {
        const cChan = dbChannels.find(c => c.booking.toString() === b._id.toString() && c.channelType === "CLIENT");
        if (cChan) {
            const seq = cChan.seq || 0;
            const lastReadMap = cChan.lastReadSeq || {};
            const lastRead = lastReadMap[userId.toString()] || 0;
            const unreadCount = Math.max(0, seq - lastRead);
            const clearedAt = cChan.clearedAt && cChan.clearedAt[userId.toString()];
            inboxItems.push({
                channelId: cChan._id,
                channelType: "CLIENT",
                bookingId: b._id,
                bookingTitle: `${b.eventType} with ${isClient ? b.contractor.fullName : b.client.fullName}`,
                bookingDate: b.eventDate,
                counterparts: buildCounterparts(false),
                seq,
                unreadCount,
                state,
                clearedAt
            });
        }
      }

      if ((isContractor || isFreelancer) && hasFreelancers) {
        const tChan = dbChannels.find(c => c.booking.toString() === b._id.toString() && c.channelType === "TEAM");
        if (tChan) {
            const seq = tChan.seq || 0;
            const lastReadMap = tChan.lastReadSeq || {};
            const lastRead = lastReadMap[userId.toString()] || 0;
            const unreadCount = Math.max(0, seq - lastRead);
            const clearedAt = tChan.clearedAt && tChan.clearedAt[userId.toString()];
            inboxItems.push({
                channelId: tChan._id,
                channelType: "TEAM",
                bookingId: b._id,
                bookingTitle: `Team: ${b.eventType}`,
                bookingDate: b.eventDate,
                counterparts: buildCounterparts(true),
                seq,
                unreadCount,
                state,
                clearedAt
            });
        }
      }
    }

    for (let item of inboxItems) {
        const lastMsg = await Message.findOne({ channel: item.channelId }).sort({ seq: -1 }).populate("sender", "fullName avatar");
        if (lastMsg) {
            item.lastMessage = lastMsg;
            item.lastMessageAt = lastMsg.createdAt;
        } else {
            item.lastMessage = null;
            item.lastMessageAt = new Date(0);
        }
    }
    
    // Add legacy conversations
    const convs = await Conversation.find({ participants: userId }).populate("participants", "fullName avatar");
    for (let conv of convs) {
        const otherUser = conv.participants.find(p => p._id.toString() !== userId.toString());
        const lastMsg = await Message.findOne({ conversation: conv._id }).sort({ createdAt: -1, seq: -1 }).populate("sender", "fullName avatar");
        const clearedAt = conv.clearedAt && (typeof conv.clearedAt.get === 'function' ? conv.clearedAt.get(userId.toString()) : conv.clearedAt[userId.toString()]);
        
        inboxItems.push({
            channelId: conv._id,
            isConversation: true,
            channelType: "DIRECT",
            bookingId: "",
            bookingTitle: otherUser ? `Direct: ${otherUser.fullName}` : "Direct Message",
            bookingDate: null,
            counterparts: otherUser ? [{ id: otherUser._id, name: otherUser.fullName, avatar: otherUser.avatar }] : [],
            seq: conv.seq || 0,
            unreadCount: (conv.unreadCounts && typeof conv.unreadCounts.get === "function"
              ? conv.unreadCounts.get(userId.toString())
              : (conv.unreadCounts || {})[userId.toString()]) || 0,
            state: "open",
            lastMessage: lastMsg,
            lastMessageAt: lastMsg ? lastMsg.createdAt : conv.createdAt,
            clearedAt
        });
    }

    inboxItems = inboxItems.filter(item => {
        if (item.clearedAt && item.lastMessageAt && item.lastMessageAt <= item.clearedAt) {
            return false;
        }
        return true;
    });

    inboxItems.sort((a, b) => b.lastMessageAt - a.lastMessageAt);

    return res.status(200).json({ success: true, data: inboxItems });
  } catch (error) {
    console.error("Error in getInboxChannels:", error);
    return res.status(500).json({ success: false, message: "Fetch channels failed: " + error.message });
  }
};

exports.getUnreadCount = async (req, res) => {
   try {
      const userId = req.user._id || req.user.id;
      
      const bookings = await Booking.find({
      $or: [
        { client: userId },
        { contractor: userId },
        { "freelancers.user": userId, "freelancers.status": { $in: ["assigned", "accepted"] } }
      ]
      }).select('_id client contractor freelancers status updatedAt');

      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const activeBookings = bookings.filter(b => {
         if (["COMPLETED", "CANCELLED", "REJECTED"].includes((b.status||"").toUpperCase())) return b.updatedAt >= thirtyDaysAgo;
         return true;
      });
      const bookingIds = activeBookings.map(b => b._id);
      const dbChannels = await Channel.find({ booking: { $in: bookingIds } }).lean();
      
      let totalUnread = 0;
      for (const b of activeBookings) {
          let isClient = b.client && b.client.toString() === userId.toString();
          let isContractor = b.contractor && b.contractor.toString() === userId.toString();
          let isFreelancer = b.freelancers.some(f => f.user && f.user.toString() === userId.toString() && ["assigned", "accepted"].includes((f.status||"").toLowerCase()));
          const hasFreelancers = b.freelancers.some(f => ["assigned", "accepted"].includes((f.status||"").toLowerCase()));

          if (isClient || isContractor || isFreelancer) {
             const cChan = dbChannels.find(c => c.booking.toString() === b._id.toString() && c.channelType === "CLIENT");
             if (cChan) {
                 const seq = cChan.seq || 0;
                 const lastRead = (cChan.lastReadSeq || {})[userId.toString()] || 0;
                 totalUnread += Math.max(0, seq - lastRead);
             }
          }
          if ((isContractor || isFreelancer) && hasFreelancers) {
             const tChan = dbChannels.find(c => c.booking.toString() === b._id.toString() && c.channelType === "TEAM");
             if (tChan) {
                 const seq = tChan.seq || 0;
                 const lastRead = (tChan.lastReadSeq || {})[userId.toString()] || 0;
                 totalUnread += Math.max(0, seq - lastRead);
             }
          }
      }

      return res.status(200).json({ success: true, unreadCount: totalUnread });
   } catch(error) {
      console.error("Error getUnreadCount:", error);
      return res.status(500).json({ success: false, message: error.message });
   }
};

exports.markChannelRead = async (req, res) => {
   try {
       const { channelId } = req.params;
       const { seq } = req.body;
       const userId = req.user._id || req.user.id;
       
       const channel = await Channel.findById(channelId);
       if (!channel) {
           return res.status(404).json({ success: false, message: "Channel not found" });
       }

       const { membership, booking } = await getBookingMembership(userId, channel.booking);
       if (!membership || !canAccessChannel(membership, channel.channelType, booking)) {
           return res.status(404).json({ success: false, message: "Channel not found" });
       }
       
       const currentLastRead = channel.lastReadSeq?.get(userId.toString()) || 0;
       const newSeq = Math.min(seq, channel.seq);
       
       if (newSeq > currentLastRead) {
          const key = `lastReadSeq.${userId.toString()}`;
          await Channel.updateOne({ _id: channelId }, { $set: { [key]: newSeq } });
       }
       
       return res.status(200).json({ success: true, message: "Marked as read" });
   } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
   }
};

// ── LEGACY REST ENDPOINTS (Hardened with membership checks) ─────────────────

exports.getConversations = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const conversations = await Conversation.find({ participants: userId })
      .populate("participants", "fullName email avatar role activeRole")
      .populate("lastMessage")
      .sort({ updatedAt: -1 });

    const visibleConversations = conversations.filter(c => {
      const clearedAt = c.clearedAt && c.clearedAt.get(userId.toString());
      if (clearedAt && c.lastMessageAt && c.lastMessageAt <= clearedAt) {
        return false;
      }
      return true;
    });

    return res.status(200).json({ success: true, count: visibleConversations.length, data: visibleConversations });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Fetch conversations failed: " + error.message });
  }
};

exports.getOrCreateConversation = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { recipientId, bookingId } = req.body;

    if (!recipientId || !require("mongoose").Types.ObjectId.isValid(recipientId)) {
      return res.status(400).json({ success: false, message: "recipientId is required" });
    }
    if (String(recipientId) === String(userId)) {
      return res.status(400).json({ success: false, message: "You cannot start a chat with yourself." });
    }
    const recipient = await require("../models/User").findById(recipientId).select("_id isActive");
    if (!recipient || recipient.isActive === false) {
      return res.status(404).json({ success: false, message: "That user is not available." });
    }

    let conversation = await Conversation.findOne({
      participants: { $all: [userId, recipientId] },
      ...(bookingId ? { booking: bookingId } : {}),
    }).populate("participants", "fullName email avatar role activeRole");

    if (!conversation) {
      conversation = await Conversation.create({
        participants: [userId, recipientId],
        booking: bookingId || null,
      });
      conversation = await conversation.populate("participants", "fullName email avatar role activeRole");
    }

    return res.status(200).json({ success: true, data: conversation });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Start conversation failed: " + error.message });
  }
};

exports.getMessages = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const messages = await listConversationMessages({
      userId, conversationId: req.params.conversationId, limit: req.query.limit, before: req.query.before,
    });
    return res.status(200).json({ success: true, count: messages.length, data: messages });
  } catch (error) {
    if (error instanceof ChatError) return res.status(error.status).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: "Fetch messages failed: " + error.message });
  }
};

// REST twin of the socket "conversation:read" event
exports.markConversationRead = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const updated = await markConversationRead(req.app?.get?.("io"), { userId, conversationId: req.params.conversationId });
    return res.status(200).json({ success: true, updated });
  } catch (error) {
    if (error instanceof ChatError) return res.status(error.status).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: "Mark read failed: " + error.message });
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { conversationId, content, messageType, attachment, clientMessageId } = req.body;
    if (!conversationId) {
      return res.status(400).json({ success: false, message: "conversationId is required" });
    }
    const message = await sendConversationMessage(req.app?.get?.("io"), {
      userId, conversationId, content, messageType, attachment, clientMessageId,
    });
    return res.status(201).json({ success: true, data: message });
  } catch (error) {
    if (error instanceof ChatError) {
      return res.status(error.status).json({ success: false, message: error.message, ...error.extra });
    }
    return res.status(500).json({ success: false, message: "Send message failed: " + error.message });
  }
};

exports.clearChat = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { bookingId, channelType, conversationId } = req.body;

    if (conversationId) {
      const conv = await Conversation.findById(conversationId);
      if (!conv || !conv.participants.some((p) => p.toString() === userId.toString())) {
        return res.status(404).json({ success: false, message: "Conversation not found" });
      }
      const key = `clearedAt.${userId.toString()}`;
      await Conversation.updateOne({ _id: conversationId }, { $set: { [key]: new Date() } });
      return res.status(200).json({ success: true, message: "Chat cleared successfully" });
    }

    if (bookingId && channelType) {
      const channel = await Channel.findOne({ booking: bookingId, channelType });
      if (!channel) {
        return res.status(404).json({ success: false, message: "Channel not found" });
      }
      const key = `clearedAt.${userId.toString()}`;
      await Channel.updateOne({ _id: channel._id }, { $set: { [key]: new Date() } });
      return res.status(200).json({ success: true, message: "Chat cleared successfully" });
    }

    return res.status(400).json({ success: false, message: "Must provide conversationId or bookingId+channelType" });
  } catch (error) {
    console.error("clearChat error:", error);
    return res.status(500).json({ success: false, message: "Clear chat failed: " + error.message });
  }
};
