// ============================================================
// PixelMatch - DEF-01 SlotHold & 20-Parallel-Request Concurrency Test
// Verifies:
// 1. 20 parallel requests for the same slot -> exactly 1 success (201), 19 conflict (409)
// 2. Release hold on booking rejection
// 3. Release hold on booking cancellation
// 4. Expiry checked at create (expired hold cleaned up on create)
// 5. Verification of indexes: SlotHold has unique compound & TTL, Booking has NO TTL
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const SlotHold = require("../models/SlotHold");
const User = require("../models/User");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const bookingController = require("../controllers/booking.controller");
const { ROLES, BOOKING_STATUS } = require("../utils/constants");

function futureDateString(daysAhead) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

function mockReq({ user, body = {}, params = {}, query = {}, headers = {} }) {
  return {
    user: user || { id: new mongoose.Types.ObjectId().toString(), role: "client" },
    body,
    params,
    query,
    headers,
    app: { get: () => null },
  };
}

function mockRes() {
  let statusCode = 200;
  let responseData = null;
  const res = {
    status(code) {
      statusCode = code;
      return res;
    },
    json(data) {
      responseData = data;
      return res;
    },
    getStatus() {
      return statusCode;
    },
    getBody() {
      return responseData;
    },
  };
  return res;
}

test("DEF-01 SlotHold Suite", async (t) => {
  let photographer;
  let clientUsers = [];
  const targetDateStr = futureDateString(30);
  const targetDateIso = `${targetDateStr}T00:00:00.000Z`;
  const expiredDateStr = futureDateString(31);

  t.before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_slothold_test");
    }
    await Booking.init();
    await SlotHold.init();

    await User.deleteMany({});
    await Booking.deleteMany({});
    await SlotHold.deleteMany({});
    await AvailabilityCalendar.deleteMany({});

    photographer = await User.create({
      fullName: "Test Photographer DEF01",
      email: "photog_def01@test.com",
      role: ROLES.PHOTOGRAPHER,
      isActive: true,
    });

    for (let i = 0; i < 20; i++) {
      const u = await User.create({
        fullName: `Client User DEF01_${i}`,
        email: `client_def01_${i}@test.com`,
        role: ROLES.CLIENT,
        isActive: true,
      });
      clientUsers.push(u);
    }
  });

  t.after(async () => {
    await User.deleteMany({});
    await Booking.deleteMany({});
    await SlotHold.deleteMany({});
    await AvailabilityCalendar.deleteMany({});
    await mongoose.disconnect();
  });

  await t.test("Verify schema constraints: SlotHold has unique+TTL, Booking has NO TTL", async () => {
    // Check SlotHold indexes
    const slotHoldIndexes = SlotHold.schema.indexes();
    const hasCompoundUnique = slotHoldIndexes.some(([fields, options]) => {
      return fields.photographer === 1 && fields.date === 1 && fields.slot === 1 && options?.unique === true;
    });
    assert.strictEqual(hasCompoundUnique, true, "SlotHold must have compound unique index on { photographer: 1, date: 1, slot: 1 }");

    const hasTtl = slotHoldIndexes.some(([fields, options]) => {
      return fields.expiresAt === 1 && options?.expireAfterSeconds === 0;
    });
    assert.strictEqual(hasTtl, true, "SlotHold must have TTL index on expiresAt");

    // Check Booking indexes: NO TTL
    const bookingIndexes = Booking.schema.indexes();
    const bookingHasTtl = bookingIndexes.some(([, options]) => {
      return options && typeof options.expireAfterSeconds !== "undefined";
    });
    assert.strictEqual(bookingHasTtl, false, "Booking collection must NOT have any TTL index");
  });

  await t.test("20-parallel-request test: exactly 1 success (201), 19 conflicts (409)", async () => {
    const slot = "11:00";

    // Launch 20 concurrent requests for the exact same slot
    const promises = clientUsers.map((client) => {
      const req = mockReq({
        user: { id: String(client._id), role: ROLES.CLIENT },
        body: {
          photographerId: String(photographer._id),
          eventDate: targetDateIso,
          startTime: slot,
          duration: 2,
          eventType: "Concurrent Test Shoot",
          location: "Lahore",
        },
      });
      const res = mockRes();
      return bookingController.createBooking(req, res).then(() => res);
    });

    const results = await Promise.all(promises);

    const statusCounts = { 201: 0, 409: 0, other: 0 };
    for (const res of results) {
      const code = res.getStatus();
      if (code === 201) statusCounts[201]++;
      else if (code === 409) statusCounts[409]++;
      else statusCounts.other++;
    }

    console.log("20 Parallel Requests Result:", statusCounts);
    assert.strictEqual(statusCounts[201], 1, "Exactly 1 request must succeed with HTTP 201");
    assert.strictEqual(statusCounts[409], 19, "Exactly 19 requests must fail with HTTP 409 Conflict");
    assert.strictEqual(statusCounts.other, 0, "No unexpected status codes");

    // Verify exactly 1 hold exists in DB
    const holds = await SlotHold.find({
      photographer: photographer._id,
      date: targetDateStr,
      slot: slot,
    });
    assert.strictEqual(holds.length, 1, "Exactly 1 SlotHold document must exist in DB");
  });

  await t.test("Release hold on booking rejection", async () => {
    const slot = "11:00";

    // Find the successful booking
    const hold = await SlotHold.findOne({
      photographer: photographer._id,
      date: targetDateStr,
      slot: slot,
    });
    assert.ok(hold, "Hold must exist before rejection");

    const bookingId = hold.bookingId;
    assert.ok(bookingId, "Booking ID must be linked to hold");

    // Photographer rejects booking
    const rejectReq = mockReq({
      user: { id: String(photographer._id), role: ROLES.PHOTOGRAPHER },
      params: { id: String(bookingId) },
      body: { status: "rejected" },
    });
    const rejectRes = mockRes();
    await bookingController.updateBookingStatus(rejectReq, rejectRes);
    assert.strictEqual(rejectRes.getStatus(), 200);

    // Verify hold is released
    const holdAfter = await SlotHold.findOne({
      photographer: photographer._id,
      date: targetDateStr,
      slot: slot,
    });
    assert.strictEqual(holdAfter, null, "SlotHold document must be released on rejection");

    // Client can now successfully book the slot again
    const rebookReq = mockReq({
      user: { id: String(clientUsers[1]._id), role: ROLES.CLIENT },
      body: {
        photographerId: String(photographer._id),
        eventDate: targetDateIso,
        startTime: slot,
        duration: 2,
        eventType: "Rebooked Shoot",
        location: "Lahore",
      },
    });
    const rebookRes = mockRes();
    await bookingController.createBooking(rebookReq, rebookRes);
    assert.strictEqual(rebookRes.getStatus(), 201, "Slot can be booked after rejection");
  });

  await t.test("Release hold on booking cancellation", async () => {
    const slot = "11:00";

    const hold = await SlotHold.findOne({
      photographer: photographer._id,
      date: targetDateStr,
      slot: slot,
    });
    assert.ok(hold, "Hold must exist");

    // Client cancels booking
    const cancelReq = mockReq({
      user: { id: String(hold.clientId), role: ROLES.CLIENT },
      params: { id: String(hold.bookingId) },
      body: { status: "cancelled" },
    });
    const cancelRes = mockRes();
    await bookingController.updateBookingStatus(cancelReq, cancelRes);
    assert.strictEqual(cancelRes.getStatus(), 200);

    // Verify hold is deleted
    const holdAfter = await SlotHold.findOne({
      photographer: photographer._id,
      date: targetDateStr,
      slot: slot,
    });
    assert.strictEqual(holdAfter, null, "SlotHold document must be released on cancellation");
  });

  await t.test("Expiry checked at create: expired hold is purged and slot is booked", async () => {
    const expiredSlot = "15:00";

    // Manually insert an expired hold (expired 10 minutes ago)
    await SlotHold.create({
      photographer: photographer._id,
      date: expiredDateStr,
      slot: expiredSlot,
      clientId: clientUsers[0]._id,
      expiresAt: new Date(Date.now() - 10 * 60 * 1000),
    });

    // Attempting to book this slot should detect expiry, clear the old hold, and succeed
    const req = mockReq({
      user: { id: String(clientUsers[2]._id), role: ROLES.CLIENT },
      body: {
        photographerId: String(photographer._id),
        eventDate: `${expiredDateStr}T00:00:00.000Z`,
        startTime: expiredSlot,
        duration: 1,
        eventType: "Expired Slot Takeover Shoot",
        location: "Karachi",
      },
    });
    const res = mockRes();
    await bookingController.createBooking(req, res);

    assert.strictEqual(res.getStatus(), 201, "Create booking must succeed over expired hold");

    const newHold = await SlotHold.findOne({
      photographer: photographer._id,
      date: expiredDateStr,
      slot: expiredSlot,
    });
    assert.ok(newHold, "New hold must exist");
    assert.strictEqual(String(newHold.clientId), String(clientUsers[2]._id));
    assert.ok(newHold.expiresAt.getTime() > Date.now(), "New hold must have future expiresAt");
  });
});
