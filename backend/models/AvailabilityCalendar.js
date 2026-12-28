// ============================================================
// PixelMatch - AvailabilityCalendar Model (FR-3)
// Tracks available and blocked dates per photographer.
// ============================================================

const mongoose = require("mongoose");

const dateEntrySchema = new mongoose.Schema({
  date:      { type: Date,   required: true },
  status:    { type: String, enum: ["available", "blocked", "booked", "on-hold"], required: true },
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", default: null },
  startTime: { type: String, default: null },
  endTime:   { type: String, default: null },
  notes:     { type: String, default: "" },
}, { _id: false });

const availabilityCalendarSchema = new mongoose.Schema(
  {
    photographer: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      "User",
      required: true,
      unique:   true,
    },
    dates: [dateEntrySchema],
    workingDays: {
      type:    [String],
      enum:    ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      default: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    },
    workingHours: {
      startTime: { type: String, default: "09:00" }, // "HH:MM" 24h format
      endTime:   { type: String, default: "18:00" },
    },
  },
  {
    timestamps: true,
  }
);

// Index for freelancer matching queries (FR-3, FR-14)
availabilityCalendarSchema.index({ photographer: 1, "dates.date": 1, "dates.status": 1 });

module.exports = mongoose.model("AvailabilityCalendar", availabilityCalendarSchema);
