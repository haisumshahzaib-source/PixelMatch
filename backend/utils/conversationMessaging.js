// ============================================================
// PixelMatch - Direct Conversation Messaging (client <-> photographer)
//
// Single implementation used by BOTH the Socket.IO handlers and the
// REST endpoints, so every path gets the same guarantees:
//   • ordering   — each message gets a per-conversation `seq` (atomic $inc)
//                  and clients sort by (createdAt, seq) from the server clock
//   • idempotent — (conversation, sender, clientMessageId) is unique; a retry
//                  returns the stored message instead of creating a duplicate
//   • receipts   — deliveredTo / readBy drive ✓ (sent), ✓✓ (delivered),
//                  blue ✓✓ (read), pushed live over the socket
//   • realtime   — message_received → conversation room
//                  inbox:update     → every other participant's user room
//
// Socket rooms:  conversation:<id>   user:<id>   presence:<id>
// ============================================================

const mongoose = require("mongoose");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const { checkMessagingAllowed } = require("./profileCompleteness");

const MAX_MESSAGE_LENGTH = parseInt(process.env.CHAT_MAX_MESSAGE_LENGTH) || 2000;
const SENDER_FIELDS = "fullName email avatar role activeRole";

class ChatError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const idStr = (v) => (v && v._id ? v._id : v).toString();

// Per-conversation FIFO lock. Socket.IO delivers a client's events in order,
// but async handlers would otherwise interleave their DB writes, so a burst
// of messages could get seq/createdAt out of send order. Chaining sends per
// conversation keeps storage order == arrival order. (Single-process lock;
// a multi-instance deployment would need a shared lock, e.g. Redis.)
const sendQueues = new Map();
function runSerialized(key, task) {
  const prev = sendQueues.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(task);
  const tail = run.catch(() => {});
  sendQueues.set(key, tail);
  tail.then(() => { if (sendQueues.get(key) === tail) sendQueues.delete(key); });
  return run;
}

async function loadConversationFor(userId, conversationId) {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) throw new ChatError(404, "Conversation not found");
  const conv = await Conversation.findById(conversationId);
  if (!conv || !conv.participants.some((p) => idStr(p) === idStr(userId))) {
    throw new ChatError(404, "Conversation not found");
  }
  return conv;
}

async function isUserOnline(io, userId) {
  if (!io) return false;
  try {
    const sockets = await io.in(`user:${idStr(userId)}`).fetchSockets();
    return sockets.length > 0;
  } catch (_) {
    return false;
  }
}

/**
 * Validates, stores and broadcasts a direct message.
 * @returns populated Message document
 * @throws ChatError with HTTP-style status
 */
function sendConversationMessage(io, args) {
  const key = String(args && args.conversationId);
  return runSerialized(key, () => sendConversationMessageNow(io, args));
}

// An image message must point at an uploaded file: any https URL (Cloudinary),
// or our own /uploads/ path when uploads fall back to local disk (dev without
// Cloudinary credentials, which serves over plain http).
function isUploadedImageUrl(url) {
  if (/^https:\/\//i.test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === "http:" && u.pathname.startsWith("/uploads/");
  } catch {
    return false;
  }
}

async function sendConversationMessageNow(io, { userId, conversationId, content, messageType, attachment, clientMessageId }) {
  const type = messageType || "text";
  if (!["text", "image"].includes(type)) throw new ChatError(400, "Unsupported message type");

  const text = (content || "").trim();
  if (type === "text" && !text) throw new ChatError(400, "Message content cannot be empty");
  if (text.length > MAX_MESSAGE_LENGTH) {
    throw new ChatError(400, `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`);
  }

  let cleanAttachment = null;
  if (type === "image") {
    const url = attachment && typeof attachment.url === "string" ? attachment.url.trim() : "";
    if (!isUploadedImageUrl(url)) throw new ChatError(400, "Image messages need an uploaded image URL");
    cleanAttachment = {
      url,
      publicId: attachment.publicId || null,
      fileName: attachment.fileName || null,
      fileSize: Number(attachment.fileSize) || null,
    };
  }

  const conv = await loadConversationFor(userId, conversationId);

  const blocked = await checkMessagingAllowed(userId);
  if (blocked) throw new ChatError(403, blocked.message, blocked);

  const cmid = clientMessageId || `srv_${new mongoose.Types.ObjectId().toString()}`;

  // Idempotent retry: same sender + clientMessageId in this conversation
  const existing = await Message.findOne({ conversation: conv._id, sender: userId, clientMessageId: cmid })
    .populate("sender", SENDER_FIELDS);
  if (existing) return existing;

  // Atomic per-conversation sequence number
  const counter = await Conversation.findByIdAndUpdate(conv._id, { $inc: { seq: 1 } }, { new: true, select: "seq" });

  const others = conv.participants.filter((p) => idStr(p) !== idStr(userId));
  const onlineOthers = [];
  for (const p of others) {
    if (await isUserOnline(io, p)) onlineOthers.push(p);
  }

  let msg;
  try {
    msg = await Message.create({
      conversation: conv._id,
      sender: userId,
      content: text,
      messageType: type,
      attachment: cleanAttachment || undefined,
      clientMessageId: cmid,
      seq: counter.seq,
      deliveredTo: onlineOthers,
      readBy: [],
    });
  } catch (err) {
    if (err && err.code === 11000) {
      // Lost a race with a concurrent retry of the same message
      const dup = await Message.findOne({ conversation: conv._id, sender: userId, clientMessageId: cmid })
        .populate("sender", SENDER_FIELDS);
      if (dup) return dup;
    }
    throw err;
  }

  const unreadInc = {};
  others.forEach((p) => { unreadInc[`unreadCounts.${idStr(p)}`] = 1; });
  await Conversation.updateOne(
    { _id: conv._id },
    { $set: { lastMessage: msg._id, lastMessageAt: msg.createdAt }, $inc: unreadInc }
  );

  const populated = await Message.findById(msg._id).populate("sender", SENDER_FIELDS);

  if (io) {
    io.to(`conversation:${conv._id}`).emit("message_received", populated);
    others.forEach((p) => {
      io.to(`user:${idStr(p)}`).emit("inbox:update", {
        conversationId: conv._id,
        channelId: conv._id, // mobile inbox keys rows by channelId
        isConversation: true,
        lastMessage: populated,
        unreadDelta: 1,
      });
    });
    // Sender's other devices / inbox also see the new last message
    io.to(`user:${idStr(userId)}`).emit("inbox:update", {
      conversationId: conv._id,
      channelId: conv._id,
      isConversation: true,
      lastMessage: populated,
      unreadDelta: 0,
    });
  }

  return populated;
}

/**
 * Marks every message from the other participant(s) as read by `userId`
 * and tells everyone in the conversation (blue ticks) in real time.
 */
async function markConversationRead(io, { userId, conversationId }) {
  const conv = await loadConversationFor(userId, conversationId);
  const uid = new mongoose.Types.ObjectId(idStr(userId));

  const result = await Message.updateMany(
    { conversation: conv._id, sender: { $ne: uid }, readBy: { $ne: uid } },
    { $addToSet: { readBy: uid, deliveredTo: uid } }
  );
  await Conversation.updateOne({ _id: conv._id }, { $set: { [`unreadCounts.${idStr(userId)}`]: 0 } });

  const payload = { conversationId: conv._id.toString(), readerId: idStr(userId), readAt: new Date().toISOString() };
  if (io && result.modifiedCount > 0) {
    io.to(`conversation:${conv._id}`).emit("conversation:read", payload);
    conv.participants.forEach((p) => io.to(`user:${idStr(p)}`).emit("conversation:read", payload));
  } else if (io) {
    // Still clear the reader's own unread badge on their other screens
    io.to(`user:${idStr(userId)}`).emit("conversation:read", payload);
  }
  return result.modifiedCount;
}

/**
 * Called when a user comes online: everything waiting for them becomes
 * "delivered" (grey ✓✓) and senders are told immediately.
 */
async function markDeliveredOnConnect(io, userId) {
  const uid = new mongoose.Types.ObjectId(idStr(userId));
  const convs = await Conversation.find({ participants: uid }).select("_id participants").lean();
  if (!convs.length) return;

  const pending = await Message.aggregate([
    { $match: { conversation: { $in: convs.map((c) => c._id) }, sender: { $ne: uid }, deliveredTo: { $ne: uid } } },
    { $group: { _id: "$conversation" } },
  ]);
  if (!pending.length) return;

  await Message.updateMany(
    { conversation: { $in: pending.map((p) => p._id) }, sender: { $ne: uid }, deliveredTo: { $ne: uid } },
    { $addToSet: { deliveredTo: uid } }
  );

  if (!io) return;
  for (const p of pending) {
    const conv = convs.find((c) => c._id.toString() === p._id.toString());
    const payload = { conversationId: p._id.toString(), recipientId: idStr(uid) };
    io.to(`conversation:${p._id}`).emit("conversation:delivered", payload);
    (conv ? conv.participants : []).forEach((pid) => {
      if (idStr(pid) !== idStr(uid)) io.to(`user:${idStr(pid)}`).emit("conversation:delivered", payload);
    });
  }
}

/** Messages of a conversation, oldest first, for one participant. */
async function listConversationMessages({ userId, conversationId, limit = 200, before }) {
  const conv = await loadConversationFor(userId, conversationId);
  const query = { conversation: conv._id, isDeleted: { $ne: true } };
  const clearedAt = conv.clearedAt && conv.clearedAt.get(idStr(userId));
  const createdAt = {};
  if (clearedAt) createdAt.$gt = clearedAt;
  // Paging: "before" = ISO timestamp of the oldest message the client has
  if (before && !Number.isNaN(Date.parse(before))) createdAt.$lt = new Date(before);
  if (Object.keys(createdAt).length) query.createdAt = createdAt;

  const capped = Math.min(Math.max(parseInt(limit) || 200, 1), 500);
  const newestFirst = await Message.find(query)
    .populate("sender", SENDER_FIELDS)
    .sort({ createdAt: -1, seq: -1, _id: -1 })
    .limit(capped);
  return newestFirst.reverse();
}

module.exports = {
  ChatError,
  sendConversationMessage,
  markConversationRead,
  markDeliveredOnConnect,
  listConversationMessages,
  isUserOnline,
  loadConversationFor,
};
