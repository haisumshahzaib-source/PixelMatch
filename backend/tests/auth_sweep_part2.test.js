require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const Review = require("../models/Review");
const MoodBoard = require("../models/MoodBoard");

describe("Authorization Sweep Part 2 - Gap Verification & Outsider Guard Suite", () => {
  let payerToken;
  let outsiderToken;
  let contractorToken;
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
      fullName: "Sweep Payer",
      email: `sweep_payer_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    const contractor = await User.create({
      fullName: "Sweep Contractor",
      email: `sweep_contractor_${ts}@test.com`,
      password: "password123",
      role: "photographer",
      isEmailVerified: true,
    });

    const outsider = await User.create({
      fullName: "Sweep Outsider",
      email: `sweep_outsider_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    payerToken = jwt.sign({ userId: payer._id, role: "client" }, secret, { expiresIn: "1h" });
    contractorToken = jwt.sign({ userId: contractor._id, role: "photographer" }, secret, { expiresIn: "1h" });
    outsiderToken = jwt.sign({ userId: outsider._id, role: "client" }, secret, { expiresIn: "1h" });

    const booking = await Booking.create({
      client: payer._id,
      contractor: contractor._id,
      eventDate: new Date(Date.now() + 86400000),
      eventType: "Portrait",
      location: "Rawalpindi",
      status: "completed",
      totalPrice: 12000,
    });
    bookingId = booking._id.toString();

    const payment = await Payment.create({
      booking: booking._id,
      userId: payer._id,
      payer: payer._id,
      payee: contractor._id,
      amount: 12000,
      status: "held_in_escrow",
    });
    paymentId = payment._id.toString();

    await MoodBoard.create({
      booking: booking._id,
      title: "Sweep Moodboard",
      images: [],
      accessList: [payer._id, contractor._id],
    });

    await Review.create({
      booking: booking._id,
      reviewer: payer._id,
      target: contractor._id,
      targetType: "photographer",
      rating: 5,
      comment: "Superb session!",
    });
  });

  after(async () => {
    await User.deleteMany({ email: { $in: [/sweep_payer_/, /sweep_contractor_/, /sweep_outsider_/] } });
    if (bookingId) {
      await Booking.findByIdAndDelete(bookingId);
      await MoodBoard.deleteMany({ booking: bookingId });
    }
    if (paymentId) await Payment.findByIdAndDelete(paymentId);
    await Review.deleteMany({ comment: "Superb session!" });
    await mongoose.disconnect();
  });

  it("FAILING TEST CHECK: Outsider token MUST receive 403 Forbidden on GET /api/v1/payments/status/:paymentId", async () => {
    const res = await request(app)
      .get(`/api/v1/payments/status/${paymentId}`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for outsider fetching payment status, but got ${res.status}`
    );
  });

  it("FAILING TEST CHECK: Outsider token MUST receive 403 Forbidden on GET /api/v1/reviews/booking/:bookingId", async () => {
    const res = await request(app)
      .get(`/api/v1/reviews/booking/${bookingId}`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for outsider accessing booking review, but got ${res.status}`
    );
  });

  it("OUTSIDER TEST: Outsider MUST receive 403 Forbidden on POST /api/v1/payments/:paymentId/release", async () => {
    const res = await request(app)
      .post(`/api/v1/payments/${paymentId}/release`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for outsider attempting escrow release, but got ${res.status}`
    );
  });

  it("OUTSIDER TEST: Outsider MUST receive 403 Forbidden on POST /api/v1/payments/:paymentId/refund", async () => {
    const res = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for outsider attempting escrow refund, but got ${res.status}`
    );
  });

  it("OUTSIDER TEST: Outsider MUST receive 403 Forbidden on POST /api/v1/moodboards/:bookingId/share", async () => {
    const res = await request(app)
      .post(`/api/v1/moodboards/${bookingId}/share`)
      .set("Authorization", `Bearer ${outsiderToken}`)
      .send({ freelancerIds: [] });

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for outsider attempting moodboard share, but got ${res.status}`
    );
  });

  it("OUTSIDER TEST: Outsider MUST receive 403 Forbidden on POST /api/v1/reviews", async () => {
    const res = await request(app)
      .post(`/api/v1/reviews`)
      .set("Authorization", `Bearer ${outsiderToken}`)
      .send({
        bookingId: bookingId,
        rating: 5,
        comment: "Unauthorized outsider attempt to review",
      });

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for outsider attempting review submission, but got ${res.status}`
    );
  });

  it("Authorized party MUST receive 200 OK on GET /api/v1/payments/status/:paymentId", async () => {
    const res = await request(app)
      .get(`/api/v1/payments/status/${paymentId}`)
      .set("Authorization", `Bearer ${payerToken}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.amount, 12000);
  });

  it("Authorized party MUST receive 200 OK on GET /api/v1/reviews/booking/:bookingId", async () => {
    const res = await request(app)
      .get(`/api/v1/reviews/booking/${bookingId}`)
      .set("Authorization", `Bearer ${payerToken}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.comment, "Superb session!");
  });
});
