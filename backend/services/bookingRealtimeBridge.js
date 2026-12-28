// ============================================================
// PixelMatch - Live booking updates
// Every booking.* domain event (created, accepted, rejected, cancelled,
// delivered, completed, rescheduled...) is pushed to the client and the
// photographer as `booking:update`, so their booking lists refresh
// without pulling down or reopening the screen.
// ============================================================

const eventBus = require("../utils/eventBus");

let initialized = false;

function bookingIdFrom(payload = {}) {
  const raw = payload.bookingId || payload.booking;
  if (!raw) return null;
  return String(raw._id || raw);
}

/** @param {import("socket.io").Server} io */
function initBookingRealtimeBridge(io) {
  if (initialized || !io) return;
  initialized = true;

  eventBus.on("*", async (record) => {
    if (!record || typeof record.event !== "string" || !record.event.startsWith("booking.")) return;
    const bookingId = bookingIdFrom(record.payload);
    if (!bookingId) return;
    try {
      const Booking = require("../models/Booking");
      const booking = await Booking.findById(bookingId).select("client contractor status").lean();
      if (!booking) return;
      const payload = { bookingId, status: booking.status, event: record.event };
      const people = new Set([booking.client, booking.contractor].filter(Boolean).map(String));
      people.forEach((userId) => io.to(`user:${userId}`).emit("booking:update", payload));
    } catch (err) {
      console.warn("[Booking Live] Could not push update:", err.message);
    }
  });
}

module.exports = { initBookingRealtimeBridge };
