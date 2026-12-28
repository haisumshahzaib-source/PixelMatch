// ============================================================
// PixelMatch - Channel Model (FR-7)
// Represents a specific channel (CLIENT or TEAM) for a Booking.
// ============================================================

const mongoose = require("mongoose");

const channelSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },
    channelType: {
      type: String,
      enum: ["CLIENT", "TEAM"],
      required: true,
    },
    // Atomic sequence counter for messages in this channel
    seq: {
      type: Number,
      default: 0,
    },
    // Map of userId -> last read sequence number
    lastReadSeq: {
      type: Map,
      of: Number,
      default: {}
    },
    // Track when each participant cleared the channel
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

channelSchema.index({ booking: 1, channelType: 1 }, { unique: true });

module.exports = mongoose.model("Channel", channelSchema);
