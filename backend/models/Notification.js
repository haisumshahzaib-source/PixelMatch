// ============================================================
// PixelMatch - Notification Model (FR-11)
// In-app notifications for all user roles and system events.
// ============================================================

const mongoose = require("mongoose");
const { NOTIFICATION_TYPES } = require("../utils/constants");

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    sender: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      default:  null,
    },
    type: {
      type:    String,
      enum:    Object.values(NOTIFICATION_TYPES),
      required: true,
    },
    title: {
      type:     String,
      required: true,
    },
    body: {
      type:     String,
      required: true,
    },
    // Optional deep-link data (e.g., bookingId, conversationId)
    data: {
      type:    mongoose.Schema.Types.Mixed,
      default: {},
    },
    isRead: {
      type:    Boolean,
      default: false,
    },
    readAt: {
      type:    Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

// Live: every new notification is pushed to its recipient the moment it is
// saved, wherever in the code it was created (badge + list refresh instantly).
notificationSchema.pre("save", function markNew(next) {
  this.$locals.wasNew = this.isNew;
  next();
});

notificationSchema.post("save", function pushNew(doc) {
  if (!doc.$locals.wasNew) return;
  const io = require("../utils/realtime").getIo();
  if (!io || !doc.recipient) return;
  io.to(`user:${String(doc.recipient)}`).emit("notification:new", {
    notificationId: String(doc._id),
    type: doc.type,
    title: doc.title,
    body: doc.body,
    data: doc.data || {},
    createdAt: doc.createdAt,
  });
});

module.exports = mongoose.model("Notification", notificationSchema);
