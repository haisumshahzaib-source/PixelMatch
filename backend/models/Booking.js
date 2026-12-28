// ============================================================
// PixelMatch - Booking Model (FR-5)
// Tracks the full booking lifecycle between clients and photographers.
// ============================================================

const mongoose = require("mongoose");
const { BOOKING_STATUS } = require("../utils/constants");

const bookingSchema = new mongoose.Schema(
  {
    client: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    contractor: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
    },
    freelancers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref:  "User",
      },
    ],
    eventDate: {
      type:     Date,
      required: [true, "Event date is required"],
    },
    // Last day of a multi-day event (UTC midnight); null for a one-day event.
    // Kept in step with eventDate + eventDays by the pre-validate hook below.
    eventEndDate: {
      type:    Date,
      default: null,
    },
    // How many consecutive days the event runs (same start time and hours each day).
    eventDays: {
      type:    Number,
      default: 1,
      min:     [1, "An event lasts at least 1 day."],
      max:     [7, "An event can last at most 7 days."],
      validate: { validator: Number.isInteger, message: "Event days must be a whole number." },
    },
    eventType: {
      type:     String,
      required: [true, "Event type is required"],
      trim:     true,
    },
    location: {
      type:     String,
      required: [true, "Location is required"],
      trim:     true,
    },
    duration: {
      type:    Number, // in hours
      default: 1,
    },
    startTime: {
      type:    String, // local "HH:mm" in `timeZone`
      default: "09:00",
    },
    // Part of the day the client picked: morning (day) / noon / evening / night
    timeSlot: {
      type:    String,
      enum:    ["morning", "noon", "evening", "night", null],
      default: null,
    },
    // IANA zone the start time is in, e.g. "Asia/Karachi"
    timeZone: {
      type:    String,
      default: "Asia/Karachi",
    },
    // Exact UTC instant the shoot starts (eventDate + startTime in timeZone)
    startsAt: {
      type:    Date,
      default: null,
    },
    holdUntil: {
      type:    Date,
      default: null,
    },
    parentBooking: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     "Booking",
      default: null,
    },
    freelancer: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     "User",
      default: null,
    },
    bookingType: {
      type:    String,
      enum:    ["direct_client", "subcontractor"],
      default: "direct_client",
    },
    photographerProfile: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     "PhotographerProfile",
      default: null,
    },
    totalAmount: {
      type:    Number,
      default: 0,
    },
    depositAmount: {
      type:    Number,
      default: 0,
    },
    notes: {
      type:    String,
      default: "",
    },
    status: {
      type:    String,
      enum:    Object.values(BOOKING_STATUS),
      default: BOOKING_STATUS.PENDING,
    },
    // Populated only while the booking is accepted/confirmed. Each value
    // represents a 30-minute interval and is protected by a unique index so
    // concurrent acceptance requests cannot reserve the same contractor slot.
    confirmedSlotKeys: {
      type:    [String],
      default: undefined,
    },
    rejectionReason: {
      type:    String,
      default: null,
    },
    cancellationReason: {
      type:    String,
      default: null,
    },
    agreedPrice: {
      type:    Number,
      default: null,
    },
    completedAt: {
      type:    Date,
      default: null,
    },
    idempotencyKey: {
      type:    String,
      unique:  true,
      sparse:  true,
      index:   true,
    },
    freelancerInvitations: [
      {
        freelancer: {
          type:     mongoose.Schema.Types.ObjectId,
          ref:      "User",
          required: true,
        },
        status: {
          type:    String,
          enum:    ["invited", "accepted", "rejected"],
          default: "invited",
        },
        invitedAt: {
          type:    Date,
          default: Date.now,
        },
        respondedAt: {
          type:    Date,
          default: null,
        },
      },
    ],
    rescheduleRequest: {
      proposedDate:      { type: Date, default: null },
      proposedStartTime: { type: String, default: null },
      proposedDuration:  { type: Number, default: null },
      proposedBy:        { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      status:            { type: String, enum: ["pending", "accepted", "rejected", null], default: null },
      reason:            { type: String, default: "" },
      requestedAt:       { type: Date, default: null },
      respondedAt:       { type: Date, default: null },
    },
    rescheduleHistory: [
      {
        proposedDate:      { type: Date },
        proposedStartTime: { type: String },
        proposedBy:        { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        status:            { type: String, enum: ["accepted", "rejected"] },
        reason:            { type: String, default: "" },
        resolvedAt:        { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Prevent double-booking for same contractor on same date (enforced in controller too)
// eventEndDate follows eventDate and eventDays (also after a reschedule).
bookingSchema.pre("validate", function syncEventEndDate(next) {
  const days = Number.isInteger(this.eventDays) && this.eventDays > 1 ? this.eventDays : 1;
  const first = this.eventDate ? new Date(this.eventDate) : null;
  if (!first || isNaN(first.getTime()) || days === 1) {
    this.eventEndDate = null;
  } else {
    const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate());
    this.eventEndDate = new Date(start + (days - 1) * 86400000);
  }
  next();
});

bookingSchema.index({ contractor: 1, eventDate: 1, status: 1 });
bookingSchema.index({ contractor: 1, eventEndDate: 1 });
bookingSchema.index({ contractor: 1, startsAt: 1 });
bookingSchema.index({ client: 1, status: 1 });
bookingSchema.index({ confirmedSlotKeys: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("Booking", bookingSchema);
