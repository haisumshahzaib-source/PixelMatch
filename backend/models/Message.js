// ============================================================
// PixelMatch - Message Model (FR-7)
// Individual chat messages within a conversation or channel.
// ============================================================

const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    channel: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Channel",
      default: null,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    channelType: {
      type: String,
      enum: ["CLIENT", "TEAM"],
      default: null,
    },
    seq: {
      type: Number,
      default: null,
    },
    clientMessageId: {
      type: String,
      default: null,
      index: true,
    },
    // Legacy conversation reference (kept for backward compatibility)
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      default: null,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    content: {
      type: String,
      default: "",
    },
    messageType: {
      type: String,
      enum: ["text", "image", "file", "mood_board_share"],
      default: "text",
    },
    attachmentId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    attachment: {
      url: { type: String, default: null },
      publicId: { type: String, default: null },
      fileName: { type: String, default: null },
      fileSize: { type: Number, default: null },
    },
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    // Direct conversations: recipients whose device received the message (grey ✓✓)
    deliveredTo: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

messageSchema.index({ conversation: 1, createdAt: -1 });
messageSchema.index({ conversation: 1, sender: 1, clientMessageId: 1 });
messageSchema.index({ channel: 1, seq: 1 });
messageSchema.index(
  { channel: 1, sender: 1, clientMessageId: 1 },
  { unique: true, sparse: true }
);

module.exports = mongoose.model("Message", messageSchema);
