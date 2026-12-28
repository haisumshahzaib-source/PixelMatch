// ============================================================
// PixelMatch - Booking lifecycle as the app drives it
// Request -> accept -> complete -> review, plus cancel/decline, with
// the exact messages people see when a change is not allowed.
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
const Review = require("../models/Review");
const Notification = require("../models/Notification");
const PhotographerProfile = require("../models/PhotographerProfile");

describe("Booking lifecycle feedback", () => {
  const ts = Date.now();
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  let client, photographer, freelancer, tokens;
  const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" })}` });
  const day = (n) => {
    const d = new Date(Date.now() + 86400000 * n);
    return d.toISOString().slice(0, 10);
  };

  // Same payload the app's "Submit Booking Request" sends.
  const requestBooking = (daysAhead, startTime = "10:00") =>
    request(app).post("/api/v1/bookings").set(tokens.client).send({
      photographerId: String(photographer._id),
      contractorId: String(photographer._id),
      eventDate: day(daysAhead),
      startTime,
      timeSlot: "morning",
      timeZone: "Asia/Karachi",
      eventType: "Wedding",
      location: "Lahore",
      duration: 2,
      notes: "",
      agreedPrice: 20000,
      idempotencyKey: `booking_${ts}_${daysAhead}_${startTime}`,
    });
  const setStatus = (id, who, status) =>
    request(app).patch(`/api/v1/bookings/${id}/status`).set(tokens[who]).send({ status });

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const mk = (tag, role) => User.create({
      fullName: `Life ${tag}`, email: `life_${tag}_${ts}@test.com`, password: "password123",
      role, isEmailVerified: true, phone: "03001234567",
    });
    client = await mk("client", "client");
    photographer = await mk("photographer", "photographer");
    freelancer = await mk("freelancer", "photographer");
    const profile = await PhotographerProfile.create({
      user: photographer._id, bio: "Wedding and portrait photographer", categories: ["Wedding"],
      location: { city: "Lahore", country: "Pakistan" }, basePrice: 20000, verificationStatus: "VERIFIED",
      isProfileComplete: true,
    });
    photographer.photographerProfile = profile._id;
    await photographer.save();
    tokens = { client: auth(client), photographer: auth(photographer) };
  });

  after(async () => {
    const ids = [client._id, photographer._id, freelancer._id];
    const bookings = await Booking.find({ client: client._id }).select("_id");
    await Payment.deleteMany({ booking: { $in: bookings.map((b) => b._id) } });
    await Review.deleteMany({ reviewer: { $in: ids } });
    await Notification.deleteMany({ recipient: { $in: ids } });
    await Booking.deleteMany({ client: client._id });
    await PhotographerProfile.deleteMany({ user: photographer._id });
    await User.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  });

  let bookingId;

  it("creates a booking request from the app's payload", async () => {
    const res = await requestBooking(30);
    assert.ok([200, 201].includes(res.status), JSON.stringify(res.body));
    bookingId = String(res.body.data._id);
    assert.strictEqual(res.body.data.status, "pending");
  });

  it("tells a client in plain words that only the photographer can accept", async () => {
    const res = await setStatus(bookingId, "client", "accepted");
    assert.strictEqual(res.status, 403);
    assert.match(res.body.message, /Only the photographer can do that/);
  });

  it("lets the photographer accept, then mark completed", async () => {
    let res = await setStatus(bookingId, "photographer", "accepted");
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.body.data.status, "accepted");
    res = await setStatus(bookingId, "photographer", "completed");
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.body.data.status, "completed");
  });

  it("explains why a completed booking can't be cancelled", async () => {
    const res = await setStatus(bookingId, "client", "cancelled");
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.code, "BOOKING_TRANSITION_NOT_ALLOWED");
    assert.strictEqual(res.body.message, "This booking is already completed, so it can't be cancelled.");
  });

  it("shows the client's review, not the photographer's review of a freelancer", async () => {
    // The photographer reviews a freelancer on the same booking first.
    await Review.create({
      booking: bookingId, reviewer: photographer._id, target: freelancer._id,
      targetType: "freelancer", rating: 2, comment: "Freelancer was late",
    });
    let res = await request(app).get(`/api/v1/reviews/booking/${bookingId}`).set(tokens.client);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data, null, "the client has not reviewed yet");

    res = await request(app).post("/api/v1/reviews").set(tokens.client)
      .send({ bookingId, rating: 5, comment: "Amazing photos" });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));

    for (const who of ["client", "photographer"]) {
      res = await request(app).get(`/api/v1/reviews/booking/${bookingId}`).set(tokens[who]);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.comment, "Amazing photos");
      assert.strictEqual(String(res.body.data.reviewer._id), String(client._id));
      assert.strictEqual(res.body.data.reviewer.fullName, "Life client");
    }
  });

  it("refuses a second review with a clear message", async () => {
    const res = await request(app).post("/api/v1/reviews").set(tokens.client)
      .send({ bookingId, rating: 4, comment: "Again" });
    assert.strictEqual(res.status, 400);
    assert.match(res.body.message, /already submitted a review/);
  });

  it("updates the photographer's rating from the review", async () => {
    const profile = await PhotographerProfile.findOne({ user: photographer._id });
    assert.strictEqual(profile.averageRating, 5);
    assert.strictEqual(profile.totalReviews, 1);
  });

  it("lets a client cancel a pending request, after which it can't be accepted", async () => {
    const created = await requestBooking(31);
    assert.ok([200, 201].includes(created.status), JSON.stringify(created.body));
    const id = String(created.body.data._id);
    let res = await setStatus(id, "client", "cancelled");
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    res = await setStatus(id, "photographer", "accepted");
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.message, "This booking has been cancelled, so it can't be accepted.");
  });

  it("lets the photographer decline, after which the client can't cancel it", async () => {
    const created = await requestBooking(32);
    const id = String(created.body.data._id);
    let res = await setStatus(id, "photographer", "rejected");
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    res = await setStatus(id, "client", "cancelled");
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.message, "This booking was declined, so it can't be cancelled.");
  });

  it("does not allow skipping straight from pending to completed", async () => {
    const created = await requestBooking(33);
    const id = String(created.body.data._id);
    const res = await setStatus(id, "photographer", "completed");
    assert.strictEqual(res.status, 400);
    assert.match(res.body.message, /must be accepted/);
  });
});
