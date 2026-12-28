// ============================================================
// PixelMatch - Append-Only Financial Ledger Entry Model (FR-10, T8.2)
// Provides double-entry auditability with strict immutability.
// Direct updates and deletes are permanently prohibited.
// ============================================================

const mongoose = require("mongoose");

const ledgerEntrySchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
      index: true,
    },
    fromUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    toUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    // Stored in integer minor units (e.g. cents) or exact standard currency amount
    amount: {
      type: Number,
      required: [true, "Ledger entry amount is required"],
    },
    currency: {
      type: String,
      default: "usd",
      lowercase: true,
      trim: true,
    },
    type: {
      type: String,
      enum: [
        "escrow_deposit",
        "escrow_release",
        "escrow_refund",
        "freelancer_payout",
        "platform_fee",
        "manual_proof_deposit",
        "direct_payment",
      ],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["pending", "posted", "voided"],
      default: "posted",
    },
    description: {
      type: String,
      default: "",
    },
    reference: {
      type: String,
      default: null,
    },
    metadata: {
      type: Map,
      of: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false }, // append-only: no updatedAt needed
  }
);

// ── Immutability Enforcement (T8.2) ──────────────────────────

// Prevent modification of existing saved ledger entries
ledgerEntrySchema.pre("save", function (next) {
  if (!this.isNew) {
    return next(new Error("LedgerEntry is immutable. Existing records cannot be updated."));
  }
  next();
});

// Reject query-based mutations
ledgerEntrySchema.pre(["updateOne", "updateMany", "findOneAndUpdate"], function (next) {
  return next(new Error("Ledger entries cannot be updated. Append-only ledger policy enforced."));
});

// Reject query-based deletions
ledgerEntrySchema.pre(["deleteOne", "deleteMany", "findOneAndDelete"], function (next) {
  return next(new Error("Ledger entries cannot be deleted. Append-only ledger policy enforced."));
});

// Query optimization indexes
ledgerEntrySchema.index({ booking: 1, createdAt: -1 });
ledgerEntrySchema.index({ fromUser: 1, createdAt: -1 });
ledgerEntrySchema.index({ toUser: 1, createdAt: -1 });
ledgerEntrySchema.index({ reference: 1 });

module.exports = mongoose.model("LedgerEntry", ledgerEntrySchema);
