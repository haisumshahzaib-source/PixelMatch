// ============================================================
// PixelMatch - User Model (FR-1)
// Shared base model for all platform users.
// Role determines which sub-profile is populated.
// ============================================================

const mongoose = require("mongoose");
const bcrypt   = require("bcryptjs");
const { ROLES, PHOTOGRAPHER_ROLES } = require("../utils/constants");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type:     String,
      trim:     true,
      maxlength: 80,
    },
    firstName: {
      type:     String,
      trim:     true,
      maxlength: 40,
    },
    lastName: {
      type:     String,
      trim:     true,
      maxlength: 40,
    },
    phone: {
      type:     String,
      trim:     true,
      default:  null,
    },
    email: {
      type:      String,
      required:  [true, "Email is required"],
      unique:    true,
      lowercase: true,
      trim:      true,
      match:     [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email format"],
    },
    address: {
      type:      String,
      trim:      true,
      maxlength: 200,
      default:   "",
    },
    password: {
      type:      String,
      minlength: 8,
      select:    false, // Never returned in queries by default
    },
    role: {
      type:     String,
      enum:     Object.values(ROLES),
      required: true,
    },
    avatar: {
      type: String,
      default: null,
    },
    googleId: {
      type:    String,
      default: null,
    },
    isEmailVerified: {
      type:    Boolean,
      default: false,
    },
    isActive: {
      type:    Boolean,
      default: true,
    },
    isSuspended: {
      type:    Boolean,
      default: false,
    },
    suspensionReason: {
      type:    String,
      default: null,
    },
    refreshToken: {
      type:   String,
      select: false,
    },
    photographerProfile: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     "PhotographerProfile",
      default: null,
    },
    lastLogin: {
      type: Date,
    },
    activeRole: {
      type:    String,
      enum:    [...Object.values(PHOTOGRAPHER_ROLES), null],
      default: null, // null = not in photographer sub-role mode
    },
    // Fiverr-style account mode: which side of the marketplace the user is
    // currently acting on. null = same as `role`.
    activeMode: {
      type:    String,
      enum:    [ROLES.CLIENT, ROLES.PHOTOGRAPHER, null],
      default: null,
    },
    isBlocked: {
      type:    Boolean,
      default: false,
    },
    failedLoginAttempts: {
      type:    Number,
      default: 0,
    },
    lockUntil: {
      type:    Date,
      default: null,
    },
    followers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    following: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    // Bookmarks: photographers and posts this user saved (Profile > Saved).
    // Private: hidden from every query unless selected with "+savedPosts".
    savedPhotographers: {
      type:   [{ type: mongoose.Schema.Types.ObjectId, ref: "PhotographerProfile" }],
      select: false,
    },
    savedPosts: {
      type:   [{ type: mongoose.Schema.Types.ObjectId, ref: "Post" }],
      select: false,
    },
    // Created by scripts/seed-users.js. The email service never sends mail
    // to these accounts, since their addresses are not verified inboxes.
    isSeedAccount: {
      type:    Boolean,
      default: false,
      select:  false,
    },
    fcmTokens: [
      {
        type: String,
        trim: true,
      },
    ],
  },
  {
    timestamps: true,
    toJSON:     { virtuals: true },
    toObject:   { virtuals: true },
  }
);

// Virtual: fullName computed from firstName + lastName if not set directly
userSchema.virtual('computedFullName').get(function () {
  if (this.fullName) return this.fullName;
  if (this.firstName && this.lastName) return `${this.firstName} ${this.lastName}`;
  return this.firstName || this.lastName || '';
});

// Keep the stored fullName filled: the server reads it in many places (lists,
// invites, notifications), but sign-up only sends first and last name.
userSchema.pre("validate", function fillFullName(next) {
  const derived = [this.firstName, this.lastName].map((s) => (s || "").trim()).filter(Boolean).join(" ");
  const namesChanged = this.isModified("firstName") || this.isModified("lastName");
  if (derived && (!this.fullName || (namesChanged && !this.isModified("fullName")))) {
    this.fullName = derived;
  }
  next();
});

// Hash password before save
userSchema.pre("save", async function (next) {
  if (!this.isModified("password") || !this.password) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Live home feed: a photographer's name/avatar or suspension shows on (or
// hides) their feed card, so changes to those fields refresh open feeds.
const feed = require("../utils/feedBroadcast");

userSchema.pre("save", function markFeedRelevant(next) {
  this.$locals.feedChanged =
    !this.isNew && !!this.photographerProfile &&
    feed.USER_FEED_FIELDS.some((f) => this.isModified(f));
  next();
});
userSchema.post("save", function pushFeedChange(doc) {
  if (doc.$locals.feedChanged) feed.markFeedChanged(doc.photographerProfile);
});

userSchema.pre(["findOneAndUpdate", "updateOne"], function markQueryFeedRelevant(next) {
  this._feedChanged = feed.touchesAny(feed.updatedKeys(this.getUpdate()), feed.USER_FEED_FIELDS);
  next();
});
userSchema.post("findOneAndUpdate", function pushQueryFeedChange(doc) {
  if (this._feedChanged && doc && doc.photographerProfile) feed.markFeedChanged(doc.photographerProfile);
});
userSchema.post("updateOne", function pushUpdateOneFeedChange() {
  // No document here; only refresh feeds when the target is a photographer.
  if (!this._feedChanged) return;
  const filter = this.getFilter() || {};
  if (!filter._id) return;
  this.model.exists({ _id: filter._id, photographerProfile: { $ne: null } })
    .then((hit) => { if (hit) feed.markFeedChanged(null); })
    .catch(() => {});
});

// Compare plain password with hashed
userSchema.methods.comparePassword = async function (plainPassword) {
  return bcrypt.compare(plainPassword, this.password);
};

// Exclude sensitive fields from JSON output
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.refreshToken;
  return obj;
};

module.exports = mongoose.model("User", userSchema);
