// ============================================================
// PixelMatch - Conversation Model (FR-7)
// Represents a chat thread between two or more participants.
// ============================================================

const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
  {
    // Participants: client + contractor, or contractor + freelancer(s)
    participants: [
      {
        type:     mongoose.Schema.Types.ObjectId,
        ref:      "User",
        required: true,
      },
    ],
    // The booking this conversation belongs to (enforces FR-7 business rule)
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref:  "Booking",
      default: null,
    },
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref:  "Message",
      default: null,
    },
    lastMessageAt: {
      type:    Date,
      default: null,
    },
    // Monotonic message counter; each message stores the value it got (ordering tiebreak)
    seq: {
      type:    Number,
      default: 0,
    },
    // Track unread counts per participant
    unreadCounts: {
      type:    Map,
      of:      Number,
      default: {},
    },
    // Track when each participant cleared the conversation
    clearedAt: {
      type: Map,
      of: Date,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

conversationSchema.index({ participants: 1 });
conversationSchema.index({ booking: 1 });

module.exports = mongoose.model("Conversation", conversationSchema);
