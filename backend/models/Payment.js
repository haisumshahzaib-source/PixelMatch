// ============================================================
// PixelMatch - Payment & Order Model (FR-10)
// Production Stripe order/payment ledger with escrow tracking.
// ============================================================

const mongoose = require("mongoose");
const { PAYMENT_STATUS } = require("../utils/constants");

const paymentSchema = new mongoose.Schema(
  {
    // Associated booking (if payment is for a booking)
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },
    // User initiating the payment (payer / client)
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    payer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Recipient of the funds (contractor / freelancer)
    payee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    paymentType: {
      type: String,
      enum: ["client_to_contractor", "contractor_to_freelancer", "marketplace_order", "print_order"],
      default: "client_to_contractor",
    },
    amount: {
      type: Number,
      required: [true, "Payment amount is required"],
      min: 0,
    },
    currency: {
      type: String,
      default: "usd",
      lowercase: true,
      trim: true,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "processing",
        "paid",
        "held_in_escrow",
        "released",
        "refunded",
        "failed",
        "cancelled",
        ...Object.values(PAYMENT_STATUS),
      ],
      default: "pending",
    },
    // Gateway transaction ID (e.g. Stripe PaymentIntent ID "pi_123...")
    gatewayTransactionId: {
      type: String,
      // Omit until Stripe creates an intent. A sparse unique index must not
      // receive repeated explicit null values, otherwise unrelated payments
      // collide on gatewayTransactionId.
      default: undefined,
    },
    // Stripe client secret needed by mobile app / payment sheet
    stripeClientSecret: {
      type: String,
      default: null,
      select: false, // hidden from public queries
    },
    paymentMethod: {
      type: String,
      default: "card",
    },
    notes: {
      type: String,
      default: "",
    },
    metadata: {
      type: Map,
      of: String,
      default: {},
    },
    paidAt: {
      type: Date,
      default: null,
    },
    proofUrl: {
      type: String,
      default: null,
    },
    proofUploadedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

paymentSchema.index({ booking: 1 });
paymentSchema.index({ userId: 1, status: 1 });
paymentSchema.index({ payer: 1, status: 1 });
paymentSchema.index({ payee: 1, status: 1 });
paymentSchema.index({ gatewayTransactionId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("Payment", paymentSchema);
