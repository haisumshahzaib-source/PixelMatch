require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../server");
const User = require("../models/User");
const Payment = require("../models/Payment");
const Booking = require("../models/Booking");
const { PAYMENT_STATUS } = require("../utils/constants");

describe("Payment Controlled Transitions & Route Hardening (Order Item 2)", () => {
  let payerClientToken;
  let outsiderClientToken;
  let photographerToken;
  let adminToken;
  let paymentId;
  let bookingId;

  before(async () => {
    const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch";
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }

    const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "your_minimum_32_characters_random_secret_key_here";
    const ts = Date.now();

    const payer = await User.create({
      fullName: "Payer Client",
      email: `payer_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    const outsider = await User.create({
      fullName: "Outsider Client",
      email: `outsider_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    const photo = await User.create({
      fullName: "Photographer User",
      email: `photo_${ts}@test.com`,
      password: "password123",
      role: "photographer",
      isEmailVerified: true,
    });

    const admin = await User.create({
      fullName: "Admin User",
      email: `admin_pay_${ts}@test.com`,
      password: "password123",
      role: "admin",
      isEmailVerified: true,
    });

    payerClientToken = jwt.sign({ userId: payer._id, role: "client" }, secret, { expiresIn: "1h" });
    outsiderClientToken = jwt.sign({ userId: outsider._id, role: "client" }, secret, { expiresIn: "1h" });
    photographerToken = jwt.sign({ userId: photo._id, role: "photographer" }, secret, { expiresIn: "1h" });
    adminToken = jwt.sign({ userId: admin._id, role: "admin" }, secret, { expiresIn: "1h" });

    const booking = await Booking.create({
      client: payer._id,
      contractor: photo._id,
      eventDate: new Date(Date.now() + 86400000),
      eventType: "Wedding",
      location: "Islamabad",
      status: "accepted",
      totalPrice: 15000,
    });
    bookingId = booking._id.toString();

    const payment = await Payment.create({
      booking: booking._id,
      userId: payer._id,
      payer: payer._id,
      payee: photo._id,
      amount: 15000,
      status: PAYMENT_STATUS.UNPAID,
    });
    paymentId = payment._id.toString();
  });

  after(async () => {
    await User.deleteMany({ email: { $in: [/payer_/, /outsider_/, /photo_/, /admin_pay_/] } });
    if (bookingId) await Booking.findByIdAndDelete(bookingId);
    if (paymentId) await Payment.findByIdAndDelete(paymentId);
    await mongoose.disconnect();
  });

  it("DELETE /api/v1/payments/:id MUST be completely removed (return 404 or 405)", async () => {
    const res = await request(app)
      .delete(`/api/v1/payments/${paymentId}`)
      .set("Authorization", `Bearer ${adminToken}`);

    assert.ok(
      res.status === 404 || res.status === 405,
      `Expected 404 Not Found or 405 Method Not Allowed for DELETE route, got ${res.status}`
    );
  });

  it("Generic PUT /api/v1/payments/:id MUST be removed (return 404 or 405)", async () => {
    const res = await request(app)
      .put(`/api/v1/payments/${paymentId}`)
      .set("Authorization", `Bearer ${payerClientToken}`)
      .send({ amount: 1000 });

    assert.ok(
      res.status === 404 || res.status === 405,
      `Expected 404 or 405 for generic PUT route, got ${res.status}`
    );
  });

  it("Outsider client MUST receive 403 Forbidden on POST /payments/:id/proof", async () => {
    const res = await request(app)
      .post(`/api/v1/payments/${paymentId}/proof`)
      .set("Authorization", `Bearer ${outsiderClientToken}`)
      .send({ proofUrl: "https://example.com/receipt.jpg" });

    assert.strictEqual(res.status, 403, `Expected 403 for outsider proof upload, got ${res.status}`);
  });

  it("Outsider photographer MUST receive 403 Forbidden on POST /payments/:id/proof", async () => {
    const res = await request(app)
      .post(`/api/v1/payments/${paymentId}/proof`)
      .set("Authorization", `Bearer ${photographerToken}`)
      .send({ proofUrl: "https://example.com/receipt.jpg" });

    assert.strictEqual(res.status, 403, `Expected 403 for non-payer proof upload, got ${res.status}`);
  });

  it("Authorized payer MUST succeed on POST /payments/:id/proof and transition status to processing", async () => {
    const res = await request(app)
      .post(`/api/v1/payments/${paymentId}/proof`)
      .set("Authorization", `Bearer ${payerClientToken}`)
      .send({
        proofUrl: "https://example.com/valid_receipt.jpg",
        notes: "Bank transfer reference #TXN123456",
      });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.status, "processing");
    assert.strictEqual(res.body.data.proofUrl, "https://example.com/valid_receipt.jpg");
    assert.ok(res.body.data.proofUploadedAt);
  });

  it("Non-admin client MUST receive 403 Forbidden on PATCH /payments/:id/confirm-proof", async () => {
    const res = await request(app)
      .patch(`/api/v1/payments/${paymentId}/confirm-proof`)
      .set("Authorization", `Bearer ${payerClientToken}`);

    assert.strictEqual(res.status, 403, `Expected 403 Forbidden for non-admin client, got ${res.status}`);
  });

  it("Non-admin photographer MUST receive 403 Forbidden on PATCH /payments/:id/confirm-proof", async () => {
    const res = await request(app)
      .patch(`/api/v1/payments/${paymentId}/confirm-proof`)
      .set("Authorization", `Bearer ${photographerToken}`);

    assert.strictEqual(res.status, 403, `Expected 403 Forbidden for photographer, got ${res.status}`);
  });

  it("Admin MUST succeed on PATCH /payments/:id/confirm-proof and transition to held_in_escrow", async () => {
    const res = await request(app)
      .patch(`/api/v1/payments/${paymentId}/confirm-proof`)
      .set("Authorization", `Bearer ${adminToken}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.status, PAYMENT_STATUS.HELD_IN_ESCROW);
    assert.ok(res.body.data.paidAt);
  });

  it("Non-admin client MUST receive 403 Forbidden on PATCH /payments/:id/reject-proof", async () => {
    const res = await request(app)
      .patch(`/api/v1/payments/${paymentId}/reject-proof`)
      .set("Authorization", `Bearer ${payerClientToken}`)
      .send({ rejectionReason: "Invalid receipt" });

    assert.strictEqual(res.status, 403, `Expected 403 Forbidden for client on reject, got ${res.status}`);
  });

  it("Admin MUST succeed on PATCH /payments/:id/reject-proof and revert status to unpaid", async () => {
    const res = await request(app)
      .patch(`/api/v1/payments/${paymentId}/reject-proof`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ rejectionReason: "Blurry screenshot, transaction reference unreadable" });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.status, PAYMENT_STATUS.UNPAID);
    assert.strictEqual(res.body.data.rejectionReason, "Blurry screenshot, transaction reference unreadable");
  });

  it("Re-confirm MUST be rejected with 400 when payment is already confirmed/held in escrow", async () => {
    // 1. First confirmation succeeds
    const firstRes = await request(app)
      .patch(`/api/v1/payments/${paymentId}/confirm-proof`)
      .set("Authorization", `Bearer ${adminToken}`);
    assert.strictEqual(firstRes.status, 200);

    // 2. Second confirmation attempt must be rejected
    const secondRes = await request(app)
      .patch(`/api/v1/payments/${paymentId}/confirm-proof`)
      .set("Authorization", `Bearer ${adminToken}`);

    assert.strictEqual(
      secondRes.status,
      400,
      `Expected 400 Bad Request on re-confirmation attempt, but got ${secondRes.status}`
    );
    assert.match(secondRes.body.message, /Cannot re-confirm/i);
  });

  it("Proof access GET /payments/:id/proof: Outsider and Payee receive 403, Payer and Admin receive 200", async () => {
    // 1. Outsider gets 403
    const outRes = await request(app)
      .get(`/api/v1/payments/${paymentId}/proof`)
      .set("Authorization", `Bearer ${outsiderClientToken}`);
    assert.strictEqual(outRes.status, 403);

    // 2. Payee gets 403 (payer + admin only)
    const payeeRes = await request(app)
      .get(`/api/v1/payments/${paymentId}/proof`)
      .set("Authorization", `Bearer ${photographerToken}`);
    assert.strictEqual(payeeRes.status, 403);

    // 3. Payer gets 200
    const payerRes = await request(app)
      .get(`/api/v1/payments/${paymentId}/proof`)
      .set("Authorization", `Bearer ${payerClientToken}`);
    assert.strictEqual(payerRes.status, 200);
    assert.ok(payerRes.body.data.proofUrl);

    // 4. Admin gets 200
    const adminRes = await request(app)
      .get(`/api/v1/payments/${paymentId}/proof`)
      .set("Authorization", `Bearer ${adminToken}`);
    assert.strictEqual(adminRes.status, 200);
    assert.ok(adminRes.body.data.proofUrl);
  });
});
