// ============================================================
// PixelMatch - Testimonial Model (FR-12)
// Client testimonials displayed on photographer profiles.
// ============================================================

const mongoose = require("mongoose");

const testimonialSchema = new mongoose.Schema(
  {
    booking: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "Booking",
      required: false,
    },
    client: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    photographer: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    content: {
      type:      String,
      required:  [true, "Testimonial content is required"],
      maxlength: 1500,
    },
    rating: {
      type:    Number,
      default: 5,
    },
    isApproved: {
      type:    Boolean,
      default: true,
    },
    approvedAt: {
      type:    Date,
      default: Date.now,
    },
    isRejected: {
      type:    Boolean,
      default: false,
    },
    rejectionReason: {
      type:    String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

testimonialSchema.index({ photographer: 1, isApproved: 1 });

module.exports = mongoose.model("Testimonial", testimonialSchema);
