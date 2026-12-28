// ============================================================
// PixelMatch - Demo card payments (PAYMENTS_MODE=demo)
// Stripe-like flow without a Stripe account: test cards only.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const { evaluateDemoCard } = require("../services/demoCardPayments");

describe("Demo card rules", () => {
  const ok = { expMonth: 12, expYear: 2099, cvc: "123" };
  it("accepts Stripe's success test cards and declines the decline cards with Stripe's messages", () => {
    assert.deepStrictEqual(evaluateDemoCard({ ...ok, cardNumber: "4242 4242 4242 4242" }), { ok: true, brand: "visa", last4: "4242" });
    assert.strictEqual(evaluateDemoCard({ ...ok, cardNumber: "378282246310005", cvc: "1234" }).ok, true);
    assert.strictEqual(evaluateDemoCard({ ...ok, cardNumber: "4000000000000002" }).code, "card_declined");
    assert.strictEqual(evaluateDemoCard({ ...ok, cardNumber: "4000000000009995" }).code, "insufficient_funds");
  });
  it("rejects invalid numbers, past expiry, bad CVC, and any real (non-test) card", () => {
    assert.strictEqual(evaluateDemoCard({ ...ok, cardNumber: "4242424242424241" }).code, "incorrect_number");
    assert.strictEqual(evaluateDemoCard({ ...ok, cardNumber: "4242424242424242", expYear: 2020 }).code, "expired_card");
    assert.strictEqual(evaluateDemoCard({ ...ok, cardNumber: "4242424242424242", cvc: "12" }).code, "invalid_cvc");
    assert.strictEqual(evaluateDemoCard({ ...ok, cardNumber: "4111111111111111" }).code, "live_card_in_demo");
  });
});

describe("Demo card payment API", () => {
  const ts = Date.now();
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  let client, photographer, other, booking, tokens;
  const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" })}` });
  const card = (cardNumber) => ({ cardNumber, expMonth: "12", expYear: "34", cvc: "123" });

  before(async () => {
    process.env.PAYMENTS_MODE = "demo";
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const mk = (tag, role) => User.create({ fullName: `Demo ${tag}`, email: `dcp_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true });
    client = await mk("client", "client");
    photographer = await mk("photographer", "photographer");
    other = await mk("other", "client");
    booking = await Booking.create({
      client: client._id, contractor: photographer._id, eventDate: new Date(Date.now() + 86400000 * 20),
      eventType: "Demo Pay", location: "Lahore", totalAmount: 85000, agreedPrice: 85000, status: "accepted",
    });
    tokens = { client: auth(client), other: auth(other) };
  });

  after(async () => {
    delete process.env.PAYMENTS_MODE;
    await Payment.deleteMany({ booking: booking._id });
    await Booking.deleteMany({ _id: booking._id });
    await User.deleteMany({ email: new RegExp(`^dcp_.*_${ts}@test\\.com$`) });
    await mongoose.disconnect();
  });

  let paymentId;

  it("creates a demo session in PKR at the booking's agreed price, whatever the app sends", async () => {
    const res = await request(app).post("/api/v1/payments/create").set(tokens.client)
      .send({ bookingId: String(booking._id), amount: 1, currency: "usd" });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    assert.strictEqual(res.body.data.mode, "demo");
    assert.strictEqual(res.body.data.amount, 85000);
    assert.strictEqual(res.body.data.currency, "pkr");
    assert.match(res.body.data.paymentIntentId, /^pi_demo_/);
    paymentId = res.body.data.paymentId;
  });

  it("only the payer can confirm", async () => {
    const res = await request(app).post(`/api/v1/payments/${paymentId}/demo-confirm`).set(tokens.other).send(card("4242424242424242"));
    assert.strictEqual(res.status, 403);
  });

  it("a declined card returns Stripe's message and leaves the payment open", async () => {
    const res = await request(app).post(`/api/v1/payments/${paymentId}/demo-confirm`).set(tokens.client).send(card("4000000000009995"));
    assert.strictEqual(res.status, 402);
    assert.strictEqual(res.body.code, "insufficient_funds");
    assert.strictEqual((await Payment.findById(paymentId)).status, "pending");
    const status = await request(app).get(`/api/v1/payments/status/${paymentId}`).set(tokens.client);
    assert.strictEqual(status.body.data.status, "pending", "never reported as paid");
  });

  it("a test card pays: escrow held, booking confirmed, card number not stored", async () => {
    const res = await request(app).post(`/api/v1/payments/${paymentId}/demo-confirm`).set(tokens.client).send(card("4242 4242 4242 4242"));
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.body.data.status, "held_in_escrow");
    assert.strictEqual(res.body.data.cardLast4, "4242");
    const saved = await Payment.findById(paymentId).lean();
    assert.strictEqual(saved.status, "held_in_escrow");
    assert.ok(!JSON.stringify(saved).includes("4242424242424242"));
    assert.strictEqual((await Booking.findById(booking._id)).status, "confirmed");
  });

  it("cannot be paid twice", async () => {
    const res = await request(app).post(`/api/v1/payments/${paymentId}/demo-confirm`).set(tokens.client).send(card("4242424242424242"));
    assert.strictEqual(res.status, 409);
  });

  it("is disabled outside demo mode", async () => {
    process.env.PAYMENTS_MODE = "test";
    try {
      const res = await request(app).post(`/api/v1/payments/${paymentId}/demo-confirm`).set(tokens.client).send(card("4242424242424242"));
      assert.strictEqual(res.status, 404);
    } finally {
      process.env.PAYMENTS_MODE = "demo";
    }
  });

  it("is refused in production", () => {
    const { getPaymentsMode } = require("../services/stripeService");
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      assert.throws(() => getPaymentsMode(), /not allowed in production/);
    } finally {
      process.env.NODE_ENV = env;
    }
  });
});
