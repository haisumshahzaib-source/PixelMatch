// ============================================================
// PixelMatch - PrintItem Model (FR-8)
// Landscape photographs listed in the print store.
// ============================================================

const mongoose = require("mongoose");

const printItemSchema = new mongoose.Schema(
  {
    photographer: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    title: {
      type:     String,
      required: [true, "Print item title is required"],
      trim:     true,
      maxlength: 120,
    },
    description: {
      type:     String,
      required: [true, "Description is required"],
      maxlength: 1000,
    },
    price: {
      type:     Number,
      required: [true, "Price is required"],
      min:      0,
    },
    image: {
      url:      { type: String, required: true },
      publicId: { type: String, required: true },
    },
    isPublished: {
      type:    Boolean,
      default: false,
    },
    publishedAt: {
      type:    Date,
      default: null,
    },
    tags: [
      {
        type: String,
        trim: true,
      },
    ],
  },
  {
    timestamps: true,
  }
);

printItemSchema.index({ photographer: 1, isPublished: 1 });

module.exports = mongoose.model("PrintItem", printItemSchema);
