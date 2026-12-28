// ============================================================
// PixelMatch - AI Analysis Sub-Schema
// Features extracted by the Python AI microservice (ai-service/),
// embedded in mood board images and portfolio items.
// ============================================================

const mongoose = require("mongoose");

const aiAnalysisSchema = new mongoose.Schema(
  {
    dominantColors: [
      {
        _id:   false,
        hex:   { type: String },
        ratio: { type: Number },
      },
    ],
    colorTemperature: {
      label: { type: String },
      score: { type: Number },
    },
    tags:       [{ type: String }],
    // { "Portrait": 0.87, ... } - kept as Mixed so tag names are never schema keys
    tagScores:  { type: mongoose.Schema.Types.Mixed },
    sceneType:  { type: String },
    confidence: { type: Number },
    status:     { type: String, enum: ["pending", "done", "failed"], default: "done" },
    error:      { type: String, default: null },
    retryCount: { type: Number, default: 0 },
    analyzedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

module.exports = aiAnalysisSchema;
