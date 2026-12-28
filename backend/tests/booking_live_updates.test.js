// ============================================================
// PixelMatch - Live booking updates (booking:update)
// Any booking.* domain event reaches both the client and the
// photographer, so their booking lists refresh on their own.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const Booking = require("../models/Booking");
const User = require("../models/User");
const eventBus = require("../utils/eventBus");
const { initBookingRealtimeBridge } = require("../services/bookingRealtimeBridge");

describe("Live booking updates", () => {
  const ts = Date.now();
  const sent = [];
  const fakeIo = { to: (room) => ({ emit: (event, payload) => sent.push({ room, event, payload }) }) };
  let client, photographer, booking;

  const waitFor = async (check, ms = 2000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (check()) return true;
      await new Promise((r) => setTimeout(r, 20));
    }
    return false;
  };

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_booking_live_test");
    }
    const mk = (tag, role) => User.create({ fullName: `Live ${tag}`, email: `blu_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true });
    client = await mk("client", "client");
    photographer = await mk("photographer", "photographer");
    booking = await Booking.create({
      client: client._id, contractor: photographer._id, eventDate: new Date(Date.now() + 86400000 * 10),
      eventType: "Live", location: "Lahore", totalAmount: 5000, agreedPrice: 5000, status: "accepted",
    });
    initBookingRealtimeBridge(fakeIo);
  });

  after(async () => {
    await Booking.deleteMany({ _id: booking._id });
    await User.deleteMany({ email: new RegExp(`^blu_.*_${ts}@test\\.com$`) });
    await mongoose.disconnect();
  });

  it("pushes a booking event to both the client and the photographer", async () => {
    sent.length = 0;
    eventBus.publish("booking.accepted", { bookingId: booking._id, contractor: photographer._id, client: client._id });
    assert.ok(await waitFor(() => sent.length >= 2), "expected two pushes");
    const rooms = sent.map((s) => s.room).sort();
    assert.deepStrictEqual(rooms, [`user:${client._id}`, `user:${photographer._id}`].sort());
    assert.ok(sent.every((s) => s.event === "booking:update"));
    assert.strictEqual(sent[0].payload.bookingId, String(booking._id));
    assert.strictEqual(sent[0].payload.status, "accepted");
    assert.strictEqual(sent[0].payload.event, "booking.accepted");
  });

  it("ignores non-booking events and events without a booking id", async () => {
    sent.length = 0;
    eventBus.publish("team.invited", { bookingId: booking._id });
    eventBus.publish("booking.created", {});
    await new Promise((r) => setTimeout(r, 200));
    assert.strictEqual(sent.length, 0);
  });
});
