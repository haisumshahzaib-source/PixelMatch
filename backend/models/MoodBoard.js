// ============================================================
// PixelMatch - MoodBoard Model (FR-6)
// Stores mood board images shared per booking.
// ============================================================

const mongoose = require("mongoose");
const aiAnalysisSchema = require("./schemas/aiAnalysisSchema");

const moodBoardImageSchema = new mongoose.Schema({
  url:      { type: String, required: true },
  publicId: { type: String, required: true }, // Cloudinary public_id
  caption:  { type: String, default: "" },
  hash:     { type: String, required: true },
  originalName: { type: String },
  mimeType: { type: String },
  order:    { type: Number, default: 0 },
  // Extracted by the AI service on upload; absent if the service was unavailable
  aiAnalysis: { type: aiAnalysisSchema, default: undefined },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref:  "User",
  },
  comments: [
    {
      user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      text: { type: String, required: true, trim: true, maxlength: 1000 },
      createdAt: { type: Date, default: Date.now },
    },
  ],
}, { timestamps: true });

const moodBoardSchema = new mongoose.Schema(
  {
    booking: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "Booking",
      required: true,
      unique:   true,
    },
    // Access control: only these users can view this mood board (FR-6 business rule)
    accessList: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref:  "User",
      },
    ],
    title: {
      type:    String,
      default: "Mood Board",
    },
    description: {
      type:    String,
      default: "",
    },
    images: [moodBoardImageSchema],
    comments: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        text: { type: String, required: true, trim: true, maxlength: 1000 },
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("MoodBoard", moodBoardSchema);
