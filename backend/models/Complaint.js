// ============================================================
// PixelMatch - Complaint Model (FR-15)
// Complaints and reports submitted by clients or photographers.
// ============================================================

const mongoose = require("mongoose");
const { COMPLAINT_STATUS } = require("../utils/constants");

const complaintSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      unique: true,
      sparse: true,
    },
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    targetUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    target: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    targetType: {
      type: String,
      enum: ["user", "photographer", "other"],
      default: "user",
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },
    bookingReference: {
      type: String,
      trim: true,
      default: null,
    },
    category: {
      type: String,
      enum: [
        "SERVICE_QUALITY",
        "INAPPROPRIATE_BEHAVIOR",
        "PAYMENT_ISSUE",
        "PAYMENT_DISPUTE",
        "NO_SHOW",
        "MISCONDUCT",
        "FRAUD",
        "COMMUNICATION",
        "OTHER",
      ],
      default: "SERVICE_QUALITY",
    },
    subject: {
      type: String,
      trim: true,
      default: "",
    },
    reason: {
      type: String,
      trim: true,
      default: "",
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      maxlength: 2000,
    },
    evidence: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: "" },
        fileName: { type: String, default: "" },
        fileSize: { type: Number, default: 0 },
      },
    ],
    status: {
      type: String,
      enum: Object.values(COMPLAINT_STATUS),
      default: COMPLAINT_STATUS.OPEN,
    },
    adminNotes: {
      type: String,
      default: null,
    },
    resolutionNotes: {
      type: String,
      default: null,
    },
    resolution: {
      type: String,
      default: null,
    },
    adminActionTaken: {
      type: String,
      enum: ["NONE", "ACCOUNT_WARNED", "ACCOUNT_BLOCKED", "ACCOUNT_SUSPENDED", "REMOVE_REVIEW", "OTHER"],
      default: "NONE",
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Pre-save middleware to synchronize aliases
complaintSchema.pre("save", function (next) {
  if (!this.ticketId) {
    this.ticketId = "TKT-" + Math.floor(100000 + Math.random() * 900000);
  }
  if (!this.reporter && this.submittedBy) this.reporter = this.submittedBy;
  if (!this.submittedBy && this.reporter) this.submittedBy = this.reporter;

  if (!this.targetUser && this.target) this.targetUser = this.target;
  if (!this.target && this.targetUser) this.target = this.targetUser;

  if (!this.subject && this.reason) this.subject = this.reason;
  if (!this.reason && this.subject) this.reason = this.subject;

  if (!this.resolutionNotes && this.resolution) this.resolutionNotes = this.resolution;
  if (!this.resolution && this.resolutionNotes) this.resolution = this.resolutionNotes;

  next();
});

complaintSchema.index({ status: 1, createdAt: -1 });
complaintSchema.index({ targetUser: 1 });
complaintSchema.index({ reporter: 1 });

module.exports = mongoose.model("Complaint", complaintSchema);
