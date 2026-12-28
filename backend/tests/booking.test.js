// ============================================================
// PixelMatch - Booking Management Test Suite (FR-5)
// Covers: Booking submission, Idempotency, Single Confirmed Booking
// Business Rule (Double booking prevention & race condition handling),
// Contractor inviting freelancers (post-acceptance restriction),
// and Freelancer accept/reject invitation workflow.
//
// Run: node tests/booking.test.js
// ============================================================

const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const User = require("../models/User");
const Booking = require("../models/Booking");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const { ROLES, BOOKING_STATUS } = require("../utils/constants");

let mongod;

// Mock Users
let clientUser, contractorUser, freelancerUser1, freelancerUser2;

const mockRes = () => {
  let status = 200;
  let body = null;
  return {
    status(s) { status = s; return this; },
    json(b) { body = b; return this; },
    getStatus() { return status; },
    getBody() { return body; },
  };
};

const mockReq = ({ user, params = {}, body = {}, headers = {}, query = {} } = {}) => ({
  app: { get: () => null }, // no Socket.IO in unit tests
  user,
  params,
  body,
  headers,
  query,
});

async function setup() {
  const tmpDbPath = path.join(os.tmpdir(), `mongo_booking_test_${Date.now()}`);
  fs.mkdirSync(tmpDbPath, { recursive: true });
  try {
    mongod = await MongoMemoryServer.create({
      instance: {
        dbName: "pixelmatch_booking_test",
        dbPath: tmpDbPath,
      },
    });
    await mongoose.connect(mongod.getUri());
  } catch (memErr) {
    console.warn("MongoMemoryServer warning:", memErr.message, "— attempting local mongodb fallback...");
    // This suite wipes whole collections, so it only ever uses its own database name.
    const base = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017";
    await mongoose.connect(base, { dbName: "pixelmatch_booking_test" });
  }

  await Booking.init();
  const SlotHold = require("../models/SlotHold");
  await SlotHold.init();

  await User.deleteMany({});
  await Booking.deleteMany({});
  await AvailabilityCalendar.deleteMany({});
  await SlotHold.deleteMany({});

  clientUser = await User.create({
    fullName: "Client User",
    email: "client@test.com",
    role: ROLES.CLIENT,
    isActive: true,
  });

  contractorUser = await User.create({
    fullName: "Contractor Photographer",
    email: "contractor@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });

  freelancerUser1 = await User.create({
    fullName: "Freelancer One",
    email: "free1@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });

  freelancerUser2 = await User.create({
    fullName: "Freelancer Two",
    email: "free2@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });

  console.log("✓ Setup complete — test users created for FR-5 booking tests.\n");
}

async function teardown() {
  if (mongoose.connection.readyState !== 0) {
    try {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    } catch (e) {}
  }
}

const tests = [];
let passed = 0, failed = 0;
const run = (name, fn) => tests.push({ name, fn });

// ══════════════════════════════════════════════════════════════════════════════
//  FR-5 BOOKING MANAGEMENT TEST CASES
// ══════════════════════════════════════════════════════════════════════════════

let createdBookingId;
let conflictingBookingId;
// Dates relative to today: fixed dates expire and turn into "past date" rejections.
const daysAhead = (n) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  d.setUTCHours(10, 0, 0, 0);
  return d;
};
const targetDate = daysAhead(30);
const idempotencyDate = daysAhead(31).toISOString();
// "YYYY-MM-DD" n days from now (used by the time-slot tests)
const futureDay = (days) => daysAhead(days).toISOString().slice(0, 10);

run("FR-5 Create Booking Request: End user submits booking request to photographer", async () => {
  const ctrl = require("../controllers/booking.controller");
  const req = mockReq({
    user: { id: String(clientUser._id) },
    body: {
      photographerId: String(contractorUser._id),
      eventDate: targetDate.toISOString(),
      eventType: "Wedding Cinematic Shoot",
      location: "Islamabad Club",
      agreedPrice: 85000,
      notes: "Full day event coverage required.",
    },
  });
  const res = mockRes();
  await ctrl.createBooking(req, res);

  assert.strictEqual(res.getStatus(), 201);
  const body = res.getBody();
  assert.strictEqual(body.success, true);
  assert.ok(body.data._id);
  assert.strictEqual(body.data.status, BOOKING_STATUS.PENDING);
  createdBookingId = String(body.data._id);
});

run("FR-5 Idempotency: Submitting request with same idempotency key returns existing booking", async () => {
  const ctrl = require("../controllers/booking.controller");
  const key = "IDEMPOTENT_KEY_123";
  const req1 = mockReq({
    user: { id: String(clientUser._id) },
    headers: { "x-idempotency-key": key },
    body: {
      photographerId: String(contractorUser._id),
      eventDate: idempotencyDate,
      eventType: "Portrait Shoot",
      location: "F-6 Islamabad",
    },
  });
  const res1 = mockRes();
  await ctrl.createBooking(req1, res1);
  assert.strictEqual(res1.getStatus(), 201);
  const b1 = res1.getBody().data;

  // Duplicate request
  const req2 = mockReq({
    user: { id: String(clientUser._id) },
    headers: { "x-idempotency-key": key },
    body: {
      photographerId: String(contractorUser._id),
      eventDate: idempotencyDate,
      eventType: "Portrait Shoot",
      location: "F-6 Islamabad",
    },
  });
  const res2 = mockRes();
  await ctrl.createBooking(req2, res2);
  assert.strictEqual(res2.getStatus(), 200);
  assert.strictEqual(String(res2.getBody().data._id), String(b1._id));
});

run("FR-5 Requirement: Contractor cannot invite freelancers BEFORE accepting the booking", async () => {
  const ctrl = require("../controllers/booking.controller");
  const req = mockReq({
    user: { id: String(contractorUser._id) },
    params: { id: createdBookingId },
    body: { freelancerId: String(freelancerUser1._id) },
  });
  const res = mockRes();
  await ctrl.inviteFreelancer(req, res);

  assert.strictEqual(res.getStatus(), 400);
  assert.strictEqual(res.getBody().success, false);
  assert.ok(res.getBody().message.includes("Contractor must accept the booking before inviting freelancers"));
});

run("FR-5 Photographer Acceptance: Photographer accepts booking request", async () => {
  const ctrl = require("../controllers/booking.controller");
  const req = mockReq({
    user: { id: String(contractorUser._id) },
    params: { id: createdBookingId },
    body: { status: "accepted" },
  });
  const res = mockRes();
  await ctrl.updateBookingStatus(req, res);

  assert.strictEqual(res.getStatus(), 200, JSON.stringify(res.getBody()));
  assert.strictEqual(res.getBody().data.status, "accepted");
});

run("FR-5 Business Rule: Cannot confirm 2nd booking for same photographer on same date/time", async () => {
  const ctrl = require("../controllers/booking.controller");
  
  // 1. Create a 2nd booking directly in DB to test acceptance conflict rule
  const conflictingBooking = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    eventDate: targetDate,
    startTime: "09:00",
    eventType: "Corporate Event",
    location: "Serena Hotel Islamabad",
    status: BOOKING_STATUS.PENDING,
  });
  conflictingBookingId = String(conflictingBooking._id);

  // 2. Attempt to ACCEPT the 2nd booking -> should be BLOCKED by Business Rule
  const acceptReq = mockReq({
    user: { id: String(contractorUser._id) },
    params: { id: conflictingBookingId },
    body: { status: "accepted" },
  });
  const acceptRes = mockRes();
  await ctrl.updateBookingStatus(acceptReq, acceptRes);

  assert.strictEqual(acceptRes.getStatus(), 409);
  assert.strictEqual(acceptRes.getBody().success, false);
  assert.ok(acceptRes.getBody().message.includes("cannot have more than one confirmed booking"));
});

run("FR-5 State Machine: Pending booking cannot jump directly to active", async () => {
  const ctrl = require("../controllers/booking.controller");
  const req = mockReq({
    user: { id: String(contractorUser._id) },
    params: { id: conflictingBookingId },
    body: { status: "active" },
  });
  const res = mockRes();
  await ctrl.updateBookingStatus(req, res);

  assert.strictEqual(res.getStatus(), 409);
  assert.strictEqual(res.getBody().success, false);
  assert.strictEqual(res.getBody().code, "BOOKING_TRANSITION_NOT_ALLOWED");
  assert.match(res.getBody().message, /can't be started/i);
});

run("FR-5 Concurrency: Simultaneous confirmations reserve only one slot", async () => {
  const ctrl = require("../controllers/booking.controller");
  const created = [];
  for (const index of [1, 2]) {
    const booking = await Booking.create({
      client: clientUser._id,
      contractor: contractorUser._id,
      eventDate: daysAhead(45),
      startTime: "14:00",
      duration: 2,
      eventType: `Concurrent booking ${index}`,
      location: "Islamabad",
      status: BOOKING_STATUS.PENDING,
    });
    created.push(booking);
  }

  const responses = await Promise.all(created.map((booking) => {
    const req = mockReq({
      user: { id: String(contractorUser._id) },
      params: { id: String(booking._id) },
      body: { status: "accepted" },
    });
    const res = mockRes();
    return ctrl.updateBookingStatus(req, res).then(() => res);
  }));

  const statuses = responses.map((res) => res.getStatus()).sort((a, b) => a - b);
  assert.deepStrictEqual(statuses, [200, 409]);
});

run("FR-5 Freelancer Invitation: Contractor invites available Freelancer AFTER accepting booking", async () => {
  const ctrl = require("../controllers/booking.controller");
  const req = mockReq({
    user: { id: String(contractorUser._id) },
    params: { id: createdBookingId },
    body: { freelancerId: String(freelancerUser1._id) },
  });
  const res = mockRes();
  await ctrl.inviteFreelancer(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.freelancerInvitations.length, 1);
  assert.strictEqual(String(data.freelancerInvitations[0].freelancer._id), String(freelancerUser1._id));
  assert.strictEqual(data.freelancerInvitations[0].status, "invited");
});

run("FR-5 Freelancer Response: Invited Freelancer accepts participation request", async () => {
  const ctrl = require("../controllers/booking.controller");
  const req = mockReq({
    user: { id: String(freelancerUser1._id) },
    params: { id: createdBookingId },
    body: { status: "accepted" },
  });
  const res = mockRes();
  await ctrl.respondToFreelancerInvitation(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.freelancerInvitations[0].status, "accepted");
  const freelancerIds = data.freelancers.map(f => String(f._id || f));
  assert.ok(freelancerIds.includes(String(freelancerUser1._id)), "Accepted freelancer must be added to project freelancers");
});

run("FR-5 Freelancer Response: Invited Freelancer declines participation request", async () => {
  const ctrl = require("../controllers/booking.controller");

  // Invite Freelancer 2
  const inviteReq = mockReq({
    user: { id: String(contractorUser._id) },
    params: { id: createdBookingId },
    body: { freelancerId: String(freelancerUser2._id) },
  });
  await ctrl.inviteFreelancer(inviteReq, mockRes());

  // Freelancer 2 declines
  const respReq = mockReq({
    user: { id: String(freelancerUser2._id) },
    params: { id: createdBookingId },
    body: { status: "rejected" },
  });
  const respRes = mockRes();
  await ctrl.respondToFreelancerInvitation(respReq, respRes);

  assert.strictEqual(respRes.getStatus(), 200);
  const data = respRes.getBody().data;
  const inv2 = data.freelancerInvitations.find(i => String(i.freelancer._id) === String(freelancerUser2._id));
  assert.strictEqual(inv2.status, "rejected");
});

// ── Time of day + time zone ────────────────────────────────────────────────

const bookAt = async (body) => {
  const ctrl = require("../controllers/booking.controller");
  const res = mockRes();
  await ctrl.createBooking(mockReq({
    user: { id: String(clientUser._id) },
    body: { photographerId: String(freelancerUser1._id), eventType: "Portrait", location: "Lahore", ...body },
  }), res);
  return res;
};

run("Time slots: evening booking stores slot, zone and the exact UTC start", async () => {
  const day = futureDay(60);
  const res = await bookAt({ eventDate: day, timeSlot: "evening", startTime: "18:30", timeZone: "Asia/Karachi", duration: 2 });
  assert.strictEqual(res.getStatus(), 201, JSON.stringify(res.getBody()));
  const b = res.getBody().data;
  assert.strictEqual(b.timeSlot, "evening");
  assert.strictEqual(b.timeZone, "Asia/Karachi");
  assert.strictEqual(b.startTime, "18:30");
  // 18:30 in Karachi (UTC+5) is 13:30 UTC
  assert.strictEqual(new Date(b.startsAt).toISOString(), `${day}T13:30:00.000Z`);
  assert.strictEqual(new Date(b.eventDate).toISOString().slice(0, 10), day);
});

run("Time slots: start time outside the chosen part of day is rejected", async () => {
  const res = await bookAt({ eventDate: futureDay(61), timeSlot: "morning", startTime: "19:00" });
  assert.strictEqual(res.getStatus(), 400);
  assert.ok(/not in the morning/i.test(res.getBody().message));
});

run("Time slots: unknown slot and unknown time zone are rejected", async () => {
  const a = await bookAt({ eventDate: futureDay(62), timeSlot: "brunch", startTime: "10:00" });
  assert.strictEqual(a.getStatus(), 400);
  const b = await bookAt({ eventDate: futureDay(62), timeSlot: "noon", startTime: "13:00", timeZone: "Mars/Olympus" });
  assert.strictEqual(b.getStatus(), 400);
  assert.ok(/time zone/i.test(b.getBody().message));
});

run("Time slots: a time earlier today (already passed) is rejected", async () => {
  const res = await bookAt({ eventDate: new Date().toISOString().slice(0, 10), startTime: "00:00", timeSlot: "night", timeZone: "Pacific/Kiritimati" });
  // 00:00 in UTC+14 today is always in the past
  assert.strictEqual(res.getStatus(), 400);
  assert.ok(/already passed/i.test(res.getBody().message));
});

run("Time slots: night slot defaults its start time when none is given", async () => {
  const res = await bookAt({ eventDate: futureDay(63), timeSlot: "night" });
  assert.strictEqual(res.getStatus(), 201, JSON.stringify(res.getBody()));
  assert.strictEqual(res.getBody().data.startTime, "20:00");
});

run("Overlap: a booking in another time zone that lands on a different calendar date still clashes", async () => {
  // 02:00 in Karachi (UTC+5) on day D is 21:00 UTC on day D-1.
  const dayD = futureDay(70);
  const dayBefore = futureDay(69);
  const first = await bookAt({ eventDate: dayD, timeSlot: "night", startTime: "02:00", timeZone: "Asia/Karachi", duration: 2 });
  assert.strictEqual(first.getStatus(), 201, JSON.stringify(first.getBody()));
  assert.strictEqual(new Date(first.getBody().data.startsAt).toISOString(), `${dayBefore}T21:00:00.000Z`);

  // 21:30 UTC on D-1 is inside that shoot, though the calendar dates differ
  const clash = await bookAt({ eventDate: dayBefore, timeSlot: "night", startTime: "21:30", timeZone: "UTC", duration: 1 });
  assert.strictEqual(clash.getStatus(), 409, JSON.stringify(clash.getBody()));
  assert.ok(/already booked/i.test(clash.getBody().message));

  // 22:30 in Karachi on D-1 (17:30 UTC) does not overlap
  const fine = await bookAt({ eventDate: dayBefore, timeSlot: "night", startTime: "22:30", timeZone: "Asia/Karachi", duration: 1 });
  assert.strictEqual(fine.getStatus(), 201, JSON.stringify(fine.getBody()));
});

run("Time options endpoint lists the four parts of the day", async () => {
  const ctrl = require("../controllers/booking.controller");
  const res = mockRes();
  ctrl.getTimeOptions(mockReq(), res);
  const keys = res.getBody().data.slots.map((s) => s.key);
  assert.deepStrictEqual(keys, ["morning", "noon", "evening", "night"]);
  assert.strictEqual(res.getBody().data.defaultTimeZone, "Asia/Karachi");
});

// ══════════════════════════════════════════════════════════════════════════════
//  RUNNER
// ══════════════════════════════════════════════════════════════════════════════

(async () => {
  let setupFailed = false;
  try {
    await setup();

    console.log("══════════════════════════════════════════════");
    console.log("  FR-5 BOOKING MANAGEMENT TEST SUITE");
    console.log("══════════════════════════════════════════════");

    for (const { name, fn } of tests) {
      try {
        await fn();
        console.log(`  ✅ PASS: ${name}`);
        passed++;
      } catch (err) {
        console.error(`  ❌ FAIL: ${name}`);
        console.error(`     → ${err.message}`);
        failed++;
      }
    }

    console.log(`\n══════════════════════════════════════════════`);
    console.log(`  Booking Results: ${passed} passed, ${failed} failed out of ${tests.length} tests`);
    if (failed === 0) {
      console.log("  🎉 All FR-5 booking tests passed!");
    } else {
      console.log(`  ⚠️  ${failed} test(s) failed — review output.`);
    }
    console.log(`══════════════════════════════════════════════\n`);
  } catch (err) {
    setupFailed = true;
    console.error("FATAL SETUP ERROR:", err);
  } finally {
    await teardown();
    process.exit((setupFailed || failed > 0) ? 1 : 0);
  }
})();
