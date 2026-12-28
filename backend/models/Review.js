// ============================================================
// PixelMatch - Review Model (FR-9)
// Ratings and reviews submitted after completed bookings.
// ============================================================

const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema(
  {
    booking: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "Booking",
      required: true,
    },
    reviewer: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    target: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    targetType: {
      type:    String,
      enum:    ["photographer", "freelancer"],
      required: true,
    },
    rating: {
      type:     Number,
      required: true,
      min:      1,
      max:      5,
    },
    comment: {
      type:      String,
      required:  [true, "Review comment is required"],
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
  }
);

// One review per booking per target
reviewSchema.index({ booking: 1, reviewer: 1, target: 1 }, { unique: true });
reviewSchema.index({ target: 1, targetType: 1 });

module.exports = mongoose.model("Review", reviewSchema);
