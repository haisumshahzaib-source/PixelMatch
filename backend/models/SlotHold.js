// ============================================================
// PixelMatch - SlotHold Model (DEF-01)
// Temporary hold reservation on a photographer's slot.
// Unique compound index prevents concurrent double-holds.
// MongoDB TTL index cleans up expired holds automatically.
// ============================================================

const mongoose = require("mongoose");

const slotHoldSchema = new mongoose.Schema(
  {
    photographer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    date: {
      type: String, // Normalized "YYYY-MM-DD"
      required: true,
    },
    slot: {
      type: String, // Normalized "HH:mm", e.g. "09:00"
      required: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["held", "released"],
      default: "held",
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique index on photographer + date + slot
slotHoldSchema.index({ photographer: 1, date: 1, slot: 1 }, { unique: true });

// TTL index on expiresAt (deletes when expiresAt <= current date)
slotHoldSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("SlotHold", slotHoldSchema, "slotHolds");
