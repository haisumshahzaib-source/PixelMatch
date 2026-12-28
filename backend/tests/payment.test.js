// ============================================================
// PixelMatch - Payment Module Test Suite
// Tests: createPaymentIntent, releaseEscrow, getPaymentHistory
// Uses: mongodb-memory-server (already in devDependencies)
// Run:  node tests/payment.test.js
// ============================================================

const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const assert = require("assert");

// Models
const User = require("../models/User");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const Notification = require("../models/Notification");
const { PAYMENT_STATUS, BOOKING_STATUS, ROLES } = require("../utils/constants");

let mongod;
let client1, photographer1, booking1;

// ── Helpers ──────────────────────────────────────────────────────────────────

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

const mockReq = (overrides = {}) => ({
  user: { id: String(client1._id), role: ROLES.CLIENT },
  body: {},
  params: {},
  app: { get: () => null }, // no socket for tests
  ...overrides,
});

// ── Setup ────────────────────────────────────────────────────────────────────

require("dotenv").config();
process.env.NODE_ENV = "test";
process.env.PAYMENTS_MODE = "mock";

async function setup() {
  const mongoUri = "mongodb://127.0.0.1:27017/pixelmatch_pay_test";
  try {
    await mongoose.connect(mongoUri);
  } catch (err) {
    try {
      mongod = await MongoMemoryServer.create({ instance: { dbName: "pixelmatch_pay_test" } });
      await mongoose.connect(mongod.getUri());
    } catch (memErr) {
      console.warn("MongoDB connection fallback error:", memErr.message);
    }
  }

  await User.deleteMany({ email: { $in: ["testclient@test.com", "testphoto@test.com", "othera@test.com", "otherb@test.com", "stranger@test.com"] } });
  await Booking.deleteMany({});
  await Payment.deleteMany({});

  // Create users
  client1 = new User({
    fullName: "Test Client",
    email: "testclient@test.com",
    password: "password123",
    role: ROLES.CLIENT,
    isEmailVerified: true,
  });
  await client1.save();

  photographer1 = new User({
    fullName: "Test Photographer",
    email: "testphoto@test.com",
    password: "password123",
    role: ROLES.PHOTOGRAPHER,
    isEmailVerified: true,
  });
  await photographer1.save();

  // Create booking with status PENDING
  booking1 = await Booking.create({
    client: client1._id,
    contractor: photographer1._id,
    eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    eventType: "Wedding Photography",
    location: "Islamabad",
    status: BOOKING_STATUS.PENDING,
    agreedPrice: 15000,
  });

  // Accept booking through the real booking controller (DEF-02)
  const bookingController = require("../controllers/booking.controller");
  const acceptReq = mockReq({
    user: { id: String(photographer1._id), role: ROLES.PHOTOGRAPHER },
    params: { id: String(booking1._id) },
    body: { status: "accepted" },
  });
  const acceptRes = mockRes();
  await bookingController.updateBookingStatus(acceptReq, acceptRes);
  assert.strictEqual(acceptRes.getStatus(), 200, "Real booking controller accept must return 200");

  // Verify DEF-02: Payment row was created as 'unpaid'
  const initialPayment = await Payment.findOne({ booking: booking1._id });
  assert.ok(initialPayment, "Real booking acceptance must auto-create initial payment record");
  assert.strictEqual(initialPayment.status, PAYMENT_STATUS.UNPAID, "Payment row must be 'unpaid'");

  console.log("✓ Setup complete — test DB ready, real booking acceptance created unpaid payment.\n");
}

async function teardown() {
  if (mongoose.connection.readyState !== 0) {
    try {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    } catch (e) {}
  }
}

// ── Tests ────────────────────────────────────────────────────────────────────

const tests = [];
const run = (name, fn) => tests.push({ name, fn });
let passed = 0, failed = 0;

// ─────────────────────────────────────────────
// 1. createPaymentIntent — happy path
// ─────────────────────────────────────────────
run("createPaymentIntent: creates escrow payment for valid booking", async () => {
  const controller = require("../controllers/payment.controller");
  const req = mockReq({
    body: { bookingId: String(booking1._id), amount: 15000 },
  });
  const res = mockRes();
  await controller.createPaymentIntent(req, res);
  assert.strictEqual(res.getStatus(), 201, "Expected HTTP 201");
  assert.strictEqual(res.getBody().success, true);
  const data = res.getBody().data;
  assert.strictEqual(data.status, "pending");
  assert.strictEqual(data.amount, 15000);
  // Simulate Stripe's signed payment_intent.succeeded webhook before
  // exercising escrow release in the following cases.
  await Payment.updateOne(
    { booking: booking1._id },
    { $set: { status: PAYMENT_STATUS.HELD_IN_ESCROW, paidAt: new Date() } }
  );
});

// ─────────────────────────────────────────────
// 2. createPaymentIntent — missing bookingId
// ─────────────────────────────────────────────
run("createPaymentIntent: rejects when bookingId is missing", async () => {
  const controller = require("../controllers/payment.controller");
  const req = mockReq({ body: { amount: 15000 } });
  const res = mockRes();
  await controller.createPaymentIntent(req, res);
  assert.strictEqual(res.getStatus(), 400, "Expected HTTP 400");
  assert.strictEqual(res.getBody().success, false);
});

// ─────────────────────────────────────────────
// 3. createPaymentIntent — zero/negative amount
// ─────────────────────────────────────────────
run("createPaymentIntent: rejects amount <= 0", async () => {
  const controller = require("../controllers/payment.controller");
  const req = mockReq({
    body: { bookingId: String(booking1._id), amount: -500 },
  });
  const res = mockRes();
  await controller.createPaymentIntent(req, res);
  assert.strictEqual(res.getStatus(), 400, "Expected HTTP 400");
});

// ─────────────────────────────────────────────
// 4. createPaymentIntent — non-existent booking
// ─────────────────────────────────────────────
run("createPaymentIntent: returns 404 for non-existent booking", async () => {
  const controller = require("../controllers/payment.controller");
  const fakeId = new mongoose.Types.ObjectId();
  const req = mockReq({ body: { bookingId: String(fakeId), amount: 5000 } });
  const res = mockRes();
  await controller.createPaymentIntent(req, res);
  assert.strictEqual(res.getStatus(), 404);
});

// ─────────────────────────────────────────────
// 5. createPaymentIntent — duplicate escrow prevention
// ─────────────────────────────────────────────
run("createPaymentIntent: prevents duplicate escrow on same booking", async () => {
  const controller = require("../controllers/payment.controller");
  // First intent already created in test 1 — try again
  const req = mockReq({
    body: { bookingId: String(booking1._id), amount: 15000 },
  });
  const res = mockRes();
  await controller.createPaymentIntent(req, res);
  assert.strictEqual(res.getStatus(), 409, "Expected HTTP 409 Conflict");
});

// ─────────────────────────────────────────────
// 6. createPaymentIntent — non-client cannot pay
// ─────────────────────────────────────────────
run("createPaymentIntent: photographer cannot initiate payment (handled by isClient middleware)", async () => {
  // middleware tested conceptually — controller allows any authenticated user
  // so we test that wrong user gets 403 if booking client doesn't match
  const controller = require("../controllers/payment.controller");
  const req = mockReq({
    user: { id: String(photographer1._id), role: ROLES.PHOTOGRAPHER },
    body: { bookingId: String(booking1._id), amount: 5000 },
  });
  const res = mockRes();
  await controller.createPaymentIntent(req, res);
  assert.strictEqual(res.getStatus(), 403, "Expected HTTP 403 Forbidden");
});

// ─────────────────────────────────────────────
// 7. releaseEscrow — happy path
// ─────────────────────────────────────────────
run("releaseEscrow: successfully releases held_in_escrow payment", async () => {
  const controller = require("../controllers/payment.controller");
  const payment = await Payment.findOne({
    booking: booking1._id,
    status: PAYMENT_STATUS.HELD_IN_ESCROW,
  });
  assert.ok(payment, "Payment must exist from test 1");

  const req = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    params: { paymentId: String(payment._id) },
  });
  const res = mockRes();
  await controller.releaseEscrow(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.status, PAYMENT_STATUS.RELEASED);
});

// ─────────────────────────────────────────────
// 8. releaseEscrow — non-payer cannot release
// ─────────────────────────────────────────────
run("releaseEscrow: payee (photographer) cannot release their own payment", async () => {
  const controller = require("../controllers/payment.controller");
  // Create a fresh escrow to test this
  const booking2 = await Booking.create({
    client: client1._id,
    contractor: photographer1._id,
    eventDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    eventType: "Fashion Shoot",
    location: "Lahore",
    status: BOOKING_STATUS.CONFIRMED,
    agreedPrice: 25000,
  });
  const newPayment = await Payment.create({
    booking: booking2._id,
    userId: client1._id,
    payer: client1._id,
    payee: photographer1._id,
    paymentType: "client_to_contractor",
    amount: 25000,
    status: PAYMENT_STATUS.HELD_IN_ESCROW,
    paidAt: new Date(),
  });

  const req = mockReq({
    user: { id: String(photographer1._id), role: ROLES.PHOTOGRAPHER },
    params: { paymentId: String(newPayment._id) },
  });
  const res = mockRes();
  await controller.releaseEscrow(req, res);
  assert.strictEqual(res.getStatus(), 403);
});

// ─────────────────────────────────────────────
// 9. releaseEscrow — already released
// ─────────────────────────────────────────────
run("releaseEscrow: cannot release an already released payment", async () => {
  const controller = require("../controllers/payment.controller");
  const releasedPayment = await Payment.findOne({
    payer: client1._id,
    status: PAYMENT_STATUS.RELEASED,
  });
  assert.ok(releasedPayment, "Need a released payment from test 7");

  const req = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    params: { paymentId: String(releasedPayment._id) },
  });
  const res = mockRes();
  await controller.releaseEscrow(req, res);
  assert.strictEqual(res.getStatus(), 400);
  assert.ok(res.getBody().message.toLowerCase().includes("cannot release"));
});

// ─────────────────────────────────────────────
// 10. releaseEscrow — non-existent payment
// ─────────────────────────────────────────────
run("releaseEscrow: returns 404 for non-existent payment", async () => {
  const controller = require("../controllers/payment.controller");
  const fakeId = new mongoose.Types.ObjectId();
  const req = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    params: { paymentId: String(fakeId) },
  });
  const res = mockRes();
  await controller.releaseEscrow(req, res);
  assert.strictEqual(res.getStatus(), 404);
});

// ─────────────────────────────────────────────
// 11. getPaymentHistory — returns correct summary
// ─────────────────────────────────────────────
run("getPaymentHistory: returns payments array and toReceive/toSend summary", async () => {
  const controller = require("../controllers/payment.controller");
  const req = mockReq({ user: { id: String(client1._id), role: ROLES.CLIENT } });
  const res = mockRes();
  await controller.getPaymentHistory(req, res);
  assert.strictEqual(res.getStatus(), 200);
  const body = res.getBody();
  assert.strictEqual(body.success, true);
  assert.ok(Array.isArray(body.data), "data should be an array");
  assert.ok(typeof body.summary.toReceive === "number", "summary.toReceive should be a number");
  assert.ok(typeof body.summary.toSend === "number", "summary.toSend should be a number");
});

// ─────────────────────────────────────────────
// 12. getPaymentHistory — only my payments
// ─────────────────────────────────────────────
run("getPaymentHistory: user sees only their own payments (payer or payee)", async () => {
  const controller = require("../controllers/payment.controller");
  // Create a 3rd user with unrelated payment
  const otherUser1 = await User.create({
    fullName: "Other User A",
    email: "othera@test.com",
    password: "password123",
    role: ROLES.CLIENT,
    isEmailVerified: true,
  });
  const otherUser2 = await User.create({
    fullName: "Other User B",
    email: "otherb@test.com",
    password: "password123",
    role: ROLES.PHOTOGRAPHER,
    isEmailVerified: true,
  });
  const unrelatedBooking = await Booking.create({
    client: otherUser1._id,
    contractor: otherUser2._id,
    eventDate: new Date(),
    eventType: "Corporate",
    location: "Karachi",
    status: BOOKING_STATUS.CONFIRMED,
    agreedPrice: 50000,
  });
  await Payment.create({
    booking: unrelatedBooking._id,
    userId: otherUser1._id,
    payer: otherUser1._id,
    payee: otherUser2._id,
    paymentType: "client_to_contractor",
    amount: 50000,
    status: PAYMENT_STATUS.HELD_IN_ESCROW,
    paidAt: new Date(),
  });

  const req = mockReq({ user: { id: String(client1._id), role: ROLES.CLIENT } });
  const res = mockRes();
  await controller.getPaymentHistory(req, res);

  const myPayments = res.getBody().data;
  const leaked = myPayments.some(
    (p) =>
      String(p.payer?._id || p.payer) === String(otherUser1._id) &&
      String(p.payee?._id || p.payee) === String(otherUser2._id)
  );
  assert.strictEqual(leaked, false, "Unrelated payment must NOT appear in client1's history");
});

// ─────────────────────────────────────────────
// 13. getPaymentDetail — access control
// ─────────────────────────────────────────────
run("getPaymentDetail: denies access to unrelated users", async () => {
  const controller = require("../controllers/payment.controller");
  const payment = await Payment.findOne({ payer: client1._id });
  const strangerUser = await User.create({
    fullName: "Stranger",
    email: "stranger@test.com",
    password: "password123",
    role: ROLES.CLIENT,
    isEmailVerified: true,
  });

  const req = mockReq({
    user: { id: String(strangerUser._id), role: ROLES.CLIENT },
    params: { paymentId: String(payment._id) },
  });
  const res = mockRes();
  await controller.getPaymentDetail(req, res);
  assert.strictEqual(res.getStatus(), 403);
});

// ─────────────────────────────────────────────
// 14. createDirectPayment — creates direct payment record
// ─────────────────────────────────────────────
run("createDirectPayment: stores direct payment record in Mongo", async () => {
  const controller = require("../controllers/payment.controller");
  const req = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    body: {
      bookingId: String(booking1._id),
      payeeId: String(photographer1._id),
      amount: 5000,
      notes: "Advance deposit for equipment rental",
    },
  });
  const res = mockRes();
  await controller.createDirectPayment(req, res);
  assert.strictEqual(res.getStatus(), 201);
  assert.strictEqual(res.getBody().success, true);
  const data = res.getBody().data;
  assert.strictEqual(data.amount, 5000);
  assert.strictEqual(data.notes, "Advance deposit for equipment rental");
});

// ─────────────────────────────────────────────
// 15. refundEscrow — refunds escrow payment in Mongo
// ─────────────────────────────────────────────
run("refundEscrow: marks escrow payment as refunded in Mongo and cancels booking", async () => {
  const controller = require("../controllers/payment.controller");
  // Create an active escrow booking
  const booking3 = await Booking.create({
    client: client1._id,
    contractor: photographer1._id,
    eventDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    eventType: "Birthday Party",
    location: "Rawalpindi",
    status: BOOKING_STATUS.CONFIRMED,
    agreedPrice: 12000,
  });
  const refundPayment = await Payment.create({
    booking: booking3._id,
    userId: client1._id,
    payer: client1._id,
    payee: photographer1._id,
    paymentType: "client_to_contractor",
    amount: 12000,
    status: PAYMENT_STATUS.HELD_IN_ESCROW,
    paidAt: new Date(),
  });

  const req = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    params: { paymentId: String(refundPayment._id) },
  });
  const res = mockRes();
  await controller.refundEscrow(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.status, PAYMENT_STATUS.REFUNDED);

  const updatedBooking = await Booking.findById(booking3._id);
  assert.strictEqual(updatedBooking.status, BOOKING_STATUS.CANCELLED);
});

// ─────────────────────────────────────────────
// 16. getPaymentsByBooking — lists payments for booking
// ─────────────────────────────────────────────
run("getPaymentsByBooking: fetches payments tied to a specific booking from Mongo", async () => {
  const controller = require("../controllers/payment.controller");
  const req = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    params: { bookingId: String(booking1._id) },
  });
  const res = mockRes();
  await controller.getPaymentsByBooking(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);
  assert.ok(Array.isArray(res.getBody().data));
});

// ─────────────────────────────────────────────
// 17. uploadPaymentProof — uploads payment proof
// ─────────────────────────────────────────────
run("uploadPaymentProof: uploads proof receipt and transitions status to processing", async () => {
  const controller = require("../controllers/payment.controller");
  const payment = await Payment.findOne({ payer: client1._id });
  const req = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    params: { paymentId: String(payment._id) },
    body: { proofUrl: "https://example.com/receipt.jpg", notes: "Updated ledger note" },
  });
  const res = mockRes();
  await controller.uploadPaymentProof(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.notes, "Updated ledger note");
  assert.strictEqual(res.getBody().data.status, "processing");
  assert.strictEqual(res.getBody().data.proofUrl, "https://example.com/receipt.jpg");
});

// ─────────────────────────────────────────────
// 18. deletePayment disabled & admin confirmPaymentProof
// ─────────────────────────────────────────────
run("deletePayment disabled & admin confirmPaymentProof", async () => {
  const controller = require("../controllers/payment.controller");
  const payment = await Payment.findOne({ payer: client1._id });

  // 1. Calling deletePayment returns 405 Method Not Allowed (cannot delete financial rows)
  const delReq = mockReq({
    user: { id: String(client1._id), role: ROLES.CLIENT },
    params: { paymentId: String(payment._id) },
  });
  const delRes = mockRes();
  await controller.deletePayment(delReq, delRes);
  assert.strictEqual(delRes.getStatus(), 405, "Payment deletion must be disallowed with 405");

  // 2. Admin confirms payment proof
  const adminReq = mockReq({
    user: { id: new mongoose.Types.ObjectId().toString(), role: ROLES.ADMIN },
    params: { paymentId: String(payment._id) },
  });
  const adminRes = mockRes();
  await controller.confirmPaymentProof(adminReq, adminRes);
  assert.strictEqual(adminRes.getStatus(), 200);
  assert.strictEqual(adminRes.getBody().data.status, PAYMENT_STATUS.HELD_IN_ESCROW);
});

// ─────────────────────────────────────────────
// Runner
// ─────────────────────────────────────────────
(async () => {
  let setupFailed = false;
  try {
    await setup();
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
    console.log(`\n══════════════════════════════════════`);
    console.log(`  Results: ${passed} passed, ${failed} failed`);
    console.log(`══════════════════════════════════════\n`);
  } catch (err) {
    setupFailed = true;
    console.error("FATAL SETUP ERROR:", err);
  } finally {
    await teardown();
    process.exit((setupFailed || failed > 0) ? 1 : 0);
  }
})();

