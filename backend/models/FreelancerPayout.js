// ============================================================
// PixelMatch - Freelancer Payout Model (FR-10, T8.2)
// Tracks payout disbursements from contractors to assigned freelancers.
// ============================================================

const mongoose = require("mongoose");

const freelancerPayoutSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },
    contractor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    freelancer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: [true, "Payout amount is required"],
      min: 0,
    },
    currency: {
      type: String,
      default: "usd",
      lowercase: true,
    },
    status: {
      type: String,
      enum: ["pending", "processing", "paid", "failed"],
      default: "pending",
      index: true,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    proofUrl: {
      type: String,
      default: null,
    },
    notes: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

freelancerPayoutSchema.index({ booking: 1, freelancer: 1 });
freelancerPayoutSchema.index({ contractor: 1, status: 1 });

module.exports = mongoose.model("FreelancerPayout", freelancerPayoutSchema);
