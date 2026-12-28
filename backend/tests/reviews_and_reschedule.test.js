// ============================================================
// PixelMatch - Reviews anyone can write, the review seeder, and
// rescheduling a booking end to end.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Review = require("../models/Review");
const Testimonial = require("../models/Testimonial");
const Notification = require("../models/Notification");
const PhotographerProfile = require("../models/PhotographerProfile");
const seeder = require("../scripts/seed-reviews");

describe("Reviews and rescheduling", () => {
  const ts = Date.now();
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" })}` });
  let client, photographer, otherPhotographer, profile, seedClients = [];
  const tokens = {};
  const day = (n) => new Date(Date.now() + 86400000 * n).toISOString().slice(0, 10);

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const mk = (tag, role, extra = {}) => User.create({
      fullName: `RR ${tag}`, email: `rr_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true, ...extra,
    });
    client = await mk("client", "client");
    photographer = await mk("photographer", "photographer");
    otherPhotographer = await mk("other", "photographer", { activeMode: "client" });
    profile = await PhotographerProfile.create({
      user: photographer._id, bio: "Weddings and portraits", categories: ["Wedding"], basePrice: 20000,
      location: { city: "Lahore", country: "Pakistan" }, verificationStatus: "VERIFIED", isProfileComplete: true,
    });
    photographer.photographerProfile = profile._id;
    await photographer.save();
    for (let i = 0; i < 4; i++) seedClients.push(await mk(`seed${i}`, "client", { isSeedAccount: true }));
    Object.assign(tokens, { client: auth(client), photographer: auth(photographer), other: auth(otherPhotographer) });
  });

  after(async () => {
    const ids = [client, photographer, otherPhotographer, ...seedClients].map((u) => u._id);
    await Testimonial.deleteMany({ photographer: { $in: ids } });
    const bookings = await Booking.find({ $or: [{ client: { $in: ids } }, { contractor: { $in: ids } }] }).select("_id");
    await Review.deleteMany({ booking: { $in: bookings.map((b) => b._id) } });
    await Booking.deleteMany({ _id: { $in: bookings.map((b) => b._id) } });
    await Notification.deleteMany({ recipient: { $in: ids } });
    await PhotographerProfile.deleteMany({ user: photographer._id });
    await User.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  });

  // ── Reviews ───────────────────────────────────────────────
  const post = (who, body) => request(app).post("/api/v1/testimonials").set(tokens[who]).send({ photographerId: String(photographer._id), ...body });

  it("lets a client post a review that shows at once and sets the rating", async () => {
    const res = await post("client", { rating: 4, comment: "Lovely portraits, on time." });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    assert.strictEqual(res.body.data.isApproved, true);
    const p = await PhotographerProfile.findById(profile._id);
    assert.deepStrictEqual({ avg: p.averageRating, n: p.totalReviews }, { avg: 4, n: 1 });
  });

  it("lets a photographer in client mode review someone else too", async () => {
    const res = await post("other", { rating: 5, comment: "Great colleague and lovely work." });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    const p = await PhotographerProfile.findById(profile._id);
    assert.deepStrictEqual({ avg: p.averageRating, n: p.totalReviews }, { avg: 4.5, n: 2 });
  });

  it("updates instead of duplicating when the same person writes again", async () => {
    const res = await post("client", { rating: 5, comment: "Edited: even better than I first said." });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.updated, true);
    assert.strictEqual(await Testimonial.countDocuments({ photographer: photographer._id, client: client._id }), 1);
    const p = await PhotographerProfile.findById(profile._id);
    assert.strictEqual(p.averageRating, 5);
  });

  it("refuses self-reviews, bad ratings and empty text", async () => {
    assert.strictEqual((await post("photographer", { rating: 5, comment: "I am the best photographer" })).status, 400);
    assert.strictEqual((await post("client", { rating: 9, comment: "Too many stars here" })).status, 400);
    assert.strictEqual((await post("client", { rating: 0, comment: "Too few stars here" })).status, 400);
    assert.strictEqual((await post("client", { rating: 4, comment: "ok" })).status, 400);
  });

  it("editing a review an admin hid does not publish it again", async () => {
    await Testimonial.updateOne({ photographer: photographer._id, client: otherPhotographer._id }, { isApproved: false });
    const res = await post("other", { rating: 5, comment: "Editing to sneak it back in", isApproved: true });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.isApproved, false);
    await Testimonial.updateOne({ photographer: photographer._id, client: otherPhotographer._id }, { isApproved: true });
    await require("../utils/photographerRating").recomputePhotographerRating(photographer._id);
  });

  // ── Seeder ────────────────────────────────────────────────
  it("seeds believable reviews on completed bookings, skips on re-run, and removes cleanly", async () => {
    const quiet = console.log;
    console.log = () => {};
    try {
      await seeder.seed({ apply: true });
      const seeded = await Booking.find({ contractor: photographer._id, idempotencyKey: new RegExp(`^${seeder.TAG}`) });
      assert.ok(seeded.length >= 3, "3 to 7 reviews per photographer");
      assert.ok(seeded.every((b) => b.status === "completed" && b.eventDate < new Date()));
      const reviews = await Review.find({ booking: { $in: seeded.map((b) => b._id) } });
      assert.strictEqual(reviews.length, seeded.length);
      assert.strictEqual(new Set(reviews.map((r) => r.comment)).size, reviews.length, "no repeated comments on one profile");
      assert.ok(reviews.every((r) => seedClients.some((c) => c._id.equals(r.reviewer))), "written by seeded clients");
      let p = await PhotographerProfile.findById(profile._id);
      assert.strictEqual(p.totalReviews, reviews.length + 2, "rating counts seeded reviews and testimonials");

      await seeder.seed({ apply: true });
      assert.strictEqual(await Booking.countDocuments({ contractor: photographer._id, idempotencyKey: new RegExp(`^${seeder.TAG}`) }), seeded.length);

      // Shows on the public profile with the reviewer's name.
      const list = await request(app).get(`/api/v1/reviews/photographer/${photographer._id}`);
      assert.ok(list.body.data.every((r) => r.reviewer && r.reviewer.fullName));

      await seeder.remove();
      assert.strictEqual(await Booking.countDocuments({ idempotencyKey: new RegExp(`^${seeder.TAG}`), contractor: photographer._id }), 0);
      p = await PhotographerProfile.findById(profile._id);
      assert.strictEqual(p.totalReviews, 2, "back to the two testimonials");
    } finally {
      console.log = quiet;
    }
  });

  // ── Reschedule ────────────────────────────────────────────
  let bookingId;
  const reschedule = (who, body) => request(app).post(`/api/v1/bookings/${bookingId}/reschedule`).set(tokens[who]).send(body);
  const respond = (who, action) => request(app).patch(`/api/v1/bookings/${bookingId}/reschedule/respond`).set(tokens[who]).send({ action });

  it("client proposes a new time; nothing moves until the photographer accepts", async () => {
    const created = await request(app).post("/api/v1/bookings").set(tokens.client).send({
      photographerId: String(photographer._id), eventDate: day(40), startTime: "10:00", timeSlot: "morning",
      timeZone: "Asia/Karachi", eventType: "Wedding", location: "Lahore", duration: 2, agreedPrice: 20000,
      idempotencyKey: `rr_${ts}`,
    });
    assert.ok([200, 201].includes(created.status), JSON.stringify(created.body));
    bookingId = String(created.body.data._id);
    assert.strictEqual((await request(app).patch(`/api/v1/bookings/${bookingId}/status`).set(tokens.photographer).send({ status: "accepted" })).status, 200);

    const res = await reschedule("client", { proposedDate: day(45), proposedStartTime: "18:30", proposedDuration: 3, reason: "Venue changed" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.match(res.body.message, /keeps its current time/);
    const b = await Booking.findById(bookingId);
    assert.strictEqual(b.startTime, "10:00", "unchanged until accepted");
    assert.strictEqual(b.rescheduleRequest.status, "pending");
  });

  it("the person who asked can't answer their own request", async () => {
    const res = await respond("client", "accept");
    assert.strictEqual(res.status, 400);
    assert.match(res.body.message, /other person needs to respond/);
  });

  it("the photographer accepts and the booking moves", async () => {
    const res = await respond("photographer", "accept");
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.match(res.body.message, /booking has been moved/);
    const b = await Booking.findById(bookingId);
    assert.strictEqual(b.eventDate.toISOString().slice(0, 10), day(45));
    assert.strictEqual(b.startTime, "18:30");
    assert.strictEqual(b.duration, 3);
    assert.strictEqual(b.timeSlot, "evening");
    assert.strictEqual(b.rescheduleRequest.status, "accepted");
  });

  it("validates time and duration, and blocks finished bookings with a plain reason", async () => {
    assert.strictEqual((await reschedule("client", { proposedDate: day(50), proposedStartTime: "25:99" })).status, 400);
    assert.strictEqual((await reschedule("client", { proposedDate: day(50), proposedDuration: 40 })).status, 400);
    assert.strictEqual((await reschedule("client", { proposedDate: "2020-01-01" })).status, 400);
    await request(app).patch(`/api/v1/bookings/${bookingId}/status`).set(tokens.photographer).send({ status: "completed" });
    const res = await reschedule("client", { proposedDate: day(50) });
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.body.message, "This booking is already completed, so it can't be rescheduled.");
  });
});
