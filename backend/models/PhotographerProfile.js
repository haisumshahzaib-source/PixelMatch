// ============================================================
// PixelMatch - PhotographerProfile Model (FR-2, UC-2)
// Extended profile for photographers. Linked 1:1 to User.
// ============================================================

const mongoose = require("mongoose");
const { VERIFICATION_STATUS, PHOTOGRAPHER_ROLES } = require("../utils/constants");
const aiAnalysisSchema = require("./schemas/aiAnalysisSchema");

const portfolioItemSchema = new mongoose.Schema({
  url:         { type: String, required: true },
  publicId:    { type: String, default: null }, // Cloudinary public_id for deletion (null for URL-only items)
  caption:     { type: String, default: "" },
  title:       { type: String, default: "" },
  category:    { type: String, default: "" },
  description: { type: String, default: "" },
  // Cached AI features; filled lazily by POST /ai/recommend-photographers
  aiAnalysis: { type: aiAnalysisSchema, default: undefined },
}, { _id: true });

const equipmentSchema = new mongoose.Schema({
  category: { type: String, required: true, trim: true, maxlength: 60 },  // e.g. 'Camera Body'
  name:     { type: String, required: true, trim: true, maxlength: 120 }, // e.g. 'Sony A7 IV'
  brand:    { type: String, default: "", trim: true, maxlength: 60 },
  notes:    { type: String, default: "", trim: true, maxlength: 300 },
  specs:    [{ type: String }],                                         // e.g. ['33MP', '4K60']
  image: {
    url:      { type: String, default: null },
    publicId: { type: String, default: null },
  },
}, { _id: true, timestamps: true });

const packageSchema = new mongoose.Schema({
  title:         { type: String, required: true, trim: true, maxlength: 120 },
  description:   { type: String, default: "", maxlength: 500 },
  price:         { type: Number, required: true, min: 0 },
  durationHours: { type: Number, default: 1 },
  deliverables:  [{ type: String }],
}, { _id: true });

const photographerProfileSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
      unique:   true,
    },
    bio: {
      type:      String,
      maxlength: 1000,
      default:   "",
    },
    categories: [
      {
        type: String,
        trim: true,
      },
    ],
    experience: {
      type:    Number, // years of experience
      default: 0,
      min:     0,
    },
    basePrice: {
      type:    Number,
      default: 0,
      min:     0,
    },
    priceDescription: {
      type:    String,
      default: "",
    },
    location: {
      city:     { type: String, default: "" },
      country:  { type: String, default: "Pakistan" },
      coordinates: {
        lat: { type: Number },
        lng: { type: Number },
      },
      geo: {
        type: { type: String, enum: ["Point"], default: "Point" },
        coordinates: { type: [Number], default: [73.0479, 33.6844] }, // [lng, lat]
      },
    },
    phone: {
      type: String,
      default: "",
    },
    website: {
      type: String,
      default: "",
    },
    portfolio: [portfolioItemSchema],
    packages:  [packageSchema],
    equipment: [equipmentSchema], // newest first (controllers unshift)
    socialLinks: {
      website:   { type: String, default: "" },
      instagram: { type: String, default: "" },
    },
    averageRating: {
      type:    Number,
      default: 0,
      min:     0,
      max:     5,
    },
    totalReviews: {
      type:    Number,
      default: 0,
    },
    verificationStatus: {
      type:    String,
      enum:    ["PENDING", "VERIFIED", "REJECTED"],
      default: "PENDING",
    },
    verificationNote: {
      type:    String,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verificationSubmittedAt: {
      type: Date,
      default: null,
    },
    verificationDocuments: [
      {
        url: { type: String, required: true },
        title: { type: String, default: "Proof Document" },
        uploadedAt: { type: Date, default: Date.now },
      }
    ],
    currentRole: {
      type:    String,
      enum:    Object.values(PHOTOGRAPHER_ROLES),
      default: PHOTOGRAPHER_ROLES.BOTH,
    },
    isProfileComplete: {
      type:    Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for fast search, discovery, and geospatial queries (T4.2)
photographerProfileSchema.index({ "location.city": 1, categories: 1, basePrice: 1, averageRating: -1 });
photographerProfileSchema.index({ verificationStatus: 1 });
photographerProfileSchema.index({ "location.geo": "2dsphere" });
photographerProfileSchema.index({ verificationStatus: 1, basePrice: 1, averageRating: -1 });
photographerProfileSchema.index({ verificationStatus: 1, experience: -1 });
photographerProfileSchema.index({ verificationStatus: 1, currentRole: 1 });
photographerProfileSchema.index({ verificationStatus: 1, "location.city": 1, categories: 1 });

// Live home feed: tell open apps to refetch when something the feed shows
// changes (bio, price, rating, portfolio, verification...). Ids only.
const feed = require("../utils/feedBroadcast");

photographerProfileSchema.pre("save", function markFeedRelevant(next) {
  this.$locals.feedChanged =
    this.isNew || feed.PROFILE_FEED_FIELDS.some((f) => this.isModified(f));
  next();
});
photographerProfileSchema.post("save", function pushFeedChange(doc) {
  if (doc.$locals.feedChanged) feed.markFeedChanged(doc._id);
});

const PROFILE_QUERY_UPDATES = ["findOneAndUpdate", "updateOne", "updateMany"];
photographerProfileSchema.pre(PROFILE_QUERY_UPDATES, function markQueryFeedRelevant(next) {
  this._feedChanged = feed.touchesAny(feed.updatedKeys(this.getUpdate()), feed.PROFILE_FEED_FIELDS);
  next();
});
photographerProfileSchema.post(PROFILE_QUERY_UPDATES, function pushQueryFeedChange(res) {
  if (!this._feedChanged) return;
  const id = (res && res._id) || (this.getFilter() || {})._id || null;
  feed.markFeedChanged(id);
});
photographerProfileSchema.post(["deleteOne", "findOneAndDelete"], function pushFeedRemoval(res) {
  feed.markFeedChanged((res && res._id) || (this.getFilter && (this.getFilter() || {})._id) || null);
});

module.exports = mongoose.model("PhotographerProfile", photographerProfileSchema);
