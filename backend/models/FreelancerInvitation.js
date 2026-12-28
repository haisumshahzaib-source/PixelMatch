// ============================================================
// PixelMatch - FreelancerInvitation Model (FR-14)
// Tracks project invitations sent by contractors to freelancers.
// ============================================================

const mongoose = require("mongoose");
const { INVITATION_STATUS } = require("../utils/constants");

const freelancerInvitationSchema = new mongoose.Schema(
  {
    booking: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "Booking",
      required: true,
    },
    contractor: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    freelancer: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    message: {
      type:    String,
      default: "",
    },
    role: {
      type:    String,
      default: "Assistant",
    },
    offeredRate: {
      type:    Number,
      default: 0,
    },
    agreedRate: {
      type:    Number,
      default: 0,
    },
    status: {
      type:    String,
      enum:    Object.values(INVITATION_STATUS),
      default: INVITATION_STATUS.PENDING,
    },
    responseMessage: {
      type:    String,
      default: null,
    },
    respondedAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate invitations for the same booking + freelancer pair
freelancerInvitationSchema.index({ booking: 1, freelancer: 1 }, { unique: true });
freelancerInvitationSchema.index({ freelancer: 1, status: 1 });

module.exports = mongoose.model("FreelancerInvitation", freelancerInvitationSchema);
