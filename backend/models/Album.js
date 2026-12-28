// ============================================================
// PixelMatch - Album Model (UC-9, FR-8/FR-9)
// Manages photo deliverables per booking with watermark gating
// and client delivery confirmation.
// ============================================================

const mongoose = require("mongoose");
const { PHOTO_CATEGORIES } = require("../utils/deliverySort");

const photoSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: true,
    },
    watermarkedUrl: {
      type: String,
      required: true,
    },
    thumbnailUrl: {
      type: String,
      default: "",
    },
    publicId: {
      type: String,
      default: "",
    },
    title: {
      type: String,
      default: "",
      trim: true,
    },
    caption: {
      type: String,
      default: "",
    },
    tags: [
      {
        type: String,
      },
    ],
    isFavorite: {
      type: Boolean,
      default: false,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    fileSize: {
      type: Number,
      default: 0,
    },
    // Delivery sorting: position in the original upload sequence, the
    // assigned category, and the final position shown to the client.
    uploadIndex: {
      type: Number,
      default: 0,
    },
    category: {
      type: String,
      enum: PHOTO_CATEGORIES,
      default: "unsorted",
    },
    categorySource: {
      type: String,
      enum: ["auto", "manual", null],
      default: null,
    },
    sortIndex: {
      type: Number,
      default: 0,
    },
    classification: {
      status:     { type: String, enum: ["pending", "done", "failed"], default: "pending" },
      subjects:   { type: String, default: null },
      framing:    { type: String, default: null },
      confidence: { type: Number, default: null },
      // Which classifier provider answered (primary or a fallback).
      provider:   { type: String, default: null },
      // Why the photo landed in "unsorted": low_confidence | other | error
      reason:     { type: String, default: null },
      error:      { type: String, default: null },
      classifiedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

const sortingSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      // "paused": stopped on a provider usage limit; resumes on its own at resumeAt.
      enum: ["idle", "running", "paused", "done", "failed"],
      default: "idle",
    },
    resumeAt:    { type: Date, default: null },
    // Automatic resumes since the photographer last pressed Sort.
    autoResumes: { type: Number, default: 0 },
    total:      { type: Number, default: 0 },
    processed:  { type: Number, default: 0 },
    failed:     { type: Number, default: 0 },
    startedAt:  { type: Date, default: null },
    // Updated as each photo finishes; used to detect abandoned runs.
    heartbeatAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    error:      { type: String, default: null },
  },
  { _id: false }
);

const albumSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      unique: true,
      index: true,
    },
    contractor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    client: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      default: "Event Album",
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    folder: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["draft", "delivered", "accepted", "completed"],
      // Photos stay private to the photographer until "Send to client".
      default: "draft",
    },
    sorting: {
      type: sortingSchema,
      default: () => ({}),
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    photos: [photoSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Album", albumSchema);
