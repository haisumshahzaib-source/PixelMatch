// ============================================================
// PixelMatch - Installment payments and booking balance
// A client can pay a booking in parts; every step reports how much
// was agreed, paid, held, released, refunded and what is still owed.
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

describe("Installment payments", () => {
  const ts = Date.now();
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  let client, photographer, booking, tokens;
  const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" })}` });
  const card = { cardNumber: "4242424242424242", expMonth: "12", expYear: "34", cvc: "123" };

  const pay = async (body) => {
    const created = await request(app).post("/api/v1/payments/create").set(tokens.client)
      .send({ bookingId: String(booking._id), ...body });
    if (created.status !== 201) return created;
    return request(app).post(`/api/v1/payments/${created.body.data.paymentId}/demo-confirm`).set(tokens.client).send(card);
  };
  const balance = async () => {
    const res = await request(app).get(`/api/v1/payments/booking/${booking._id}`).set(tokens.client);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    return { balance: res.body.balance, payments: res.body.data };
  };

  before(async () => {
    process.env.PAYMENTS_MODE = "demo";
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const mk = (tag, role) => User.create({ fullName: `Inst ${tag}`, email: `inst_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true });
    client = await mk("client", "client");
    photographer = await mk("photographer", "photographer");
    booking = await Booking.create({
      client: client._id, contractor: photographer._id, eventDate: new Date(Date.now() + 86400000 * 20),
      eventType: "Installments", location: "Lahore", totalAmount: 10000, agreedPrice: 10000, status: "accepted",
    });
    tokens = { client: auth(client), photographer: auth(photographer) };
  });

  after(async () => {
    delete process.env.PAYMENTS_MODE;
    await Payment.deleteMany({ booking: booking._id });
    await Booking.deleteMany({ _id: booking._id });
    await User.deleteMany({ email: new RegExp(`^inst_.*_${ts}@test\\.com$`) });
    await mongoose.disconnect();
  });

  it("starts with nothing paid and the full price owed", async () => {
    const { balance: b } = await balance();
    assert.deepStrictEqual(
      { agreed: b.agreed, paid: b.paid, remaining: b.remaining, isFullyPaid: b.isFullyPaid },
      { agreed: 10000, paid: 0, remaining: 10000, isFullyPaid: false }
    );
  });

  it("rejects a part payment below 10% of the agreed price", async () => {
    const res = await pay({ amount: 500, installment: true });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.data.minInstallment, 1000);
  });

  it("takes a 3,000 deposit and shows 7,000 still owed", async () => {
    const res = await pay({ amount: 3000, installment: true });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const { balance: b } = await balance();
    assert.strictEqual(b.paid, 3000);
    assert.strictEqual(b.inEscrow, 3000);
    assert.strictEqual(b.remaining, 7000);
    assert.strictEqual(b.percentPaid, 30);
  });

  it("never charges more than what is still owed", async () => {
    const res = await pay({ amount: 999999, installment: true });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const { balance: b } = await balance();
    assert.strictEqual(b.paid, 10000);
    assert.strictEqual(b.remaining, 0);
    assert.strictEqual(b.isFullyPaid, true);
  });

  it("refuses further payments once fully paid", async () => {
    const res = await pay({ amount: 1000, installment: true });
    assert.strictEqual(res.status, 409);
  });

  it("releasing one part does not complete the booking; releasing the last part does", async () => {
    const { payments } = await balance();
    const [newest, oldest] = payments; // newest first
    let res = await request(app).post(`/api/v1/payments/${oldest._id}/release`).set(tokens.client);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.notStrictEqual((await Booking.findById(booking._id)).status, "completed");
    let { balance: b } = await balance();
    assert.strictEqual(b.released, 3000);
    assert.strictEqual(b.inEscrow, 7000);

    res = await request(app).post(`/api/v1/payments/${newest._id}/release`).set(tokens.client);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual((await Booking.findById(booking._id)).status, "completed");
    ({ balance: b } = await balance());
    assert.strictEqual(b.released, 10000);
    assert.strictEqual(b.inEscrow, 0);
  });

  it("the photographer cannot release or refund the client's money", async () => {
    const p = await Payment.create({
      booking: booking._id, payer: client._id, payee: photographer._id, userId: client._id,
      paymentType: "client_to_contractor", amount: 100, currency: "pkr", status: "held_in_escrow",
    });
    const rel = await request(app).post(`/api/v1/payments/${p._id}/release`).set(tokens.photographer);
    const ref = await request(app).post(`/api/v1/payments/${p._id}/refund`).set(tokens.photographer);
    assert.strictEqual(rel.status, 403);
    assert.strictEqual(ref.status, 403);
    await Payment.deleteOne({ _id: p._id });
  });
});
