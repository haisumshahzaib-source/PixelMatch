// ============================================================
// PixelMatch - Multi-day events
// A booking can run 1-7 consecutive days (same start time and hours each
// day). Every day is held, checked, confirmed, moved and freed; freelancer
// search and invitations require the person to be free on every day.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const SlotHold = require("../models/SlotHold");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const Notification = require("../models/Notification");
const PhotographerProfile = require("../models/PhotographerProfile");
const FreelancerInvitation = require("../models/FreelancerInvitation");
const Payment = require("../models/Payment");

describe("Multi-day events", () => {
  const ts = Date.now();
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" })}` });
  // Days far ahead so nothing is in the past; D(0) is the first event day.
  const base = new Date(Date.now() + 86400000 * 60);
  const D = (n) => new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + n)).toISOString().slice(0, 10);
  let client, client2, photographer, freelancerFree, freelancerBusy;
  const users = [];
  const tokens = {};
  let bookingId;

  const book = (who, body) => request(app).post("/api/v1/bookings").set(tokens[who]).send({
    photographerId: String(photographer._id), eventType: "Wedding", location: "Lahore",
    startTime: "18:00", timeSlot: "evening", timeZone: "Asia/Karachi", duration: 4, agreedPrice: 90000, ...body,
  });

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const mk = async (tag, role, extra = {}) => {
      const u = await User.create({ fullName: `MD ${tag}`, email: `md_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true, ...extra });
      users.push(u);
      return u;
    };
    client = await mk("client", "client");
    client2 = await mk("client2", "client");
    photographer = await mk("photographer", "photographer");
    freelancerFree = await mk("free", "photographer", { activeRole: "freelancer" });
    freelancerBusy = await mk("busy", "photographer", { activeRole: "freelancer" });
    for (const u of [photographer, freelancerFree, freelancerBusy]) {
      const p = await PhotographerProfile.create({
        user: u._id, bio: "Weddings", categories: ["Wedding"], basePrice: 20000, currentRole: u === photographer ? "both" : "freelancer",
        location: { city: "Lahore", country: "Pakistan" }, verificationStatus: "VERIFIED", isProfileComplete: true,
      });
      u.photographerProfile = p._id;
      await u.save();
      await AvailabilityCalendar.create({ photographer: u._id, workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] });
    }
    for (const [k, u] of Object.entries({ client, client2, photographer, freelancerFree, freelancerBusy })) tokens[k] = auth(u);
  });

  after(async () => {
    const ids = users.map((u) => u._id);
    const bookings = await Booking.find({ $or: [{ client: { $in: ids } }, { contractor: { $in: ids } }] }).select("_id");
    const bIds = bookings.map((b) => b._id);
    await SlotHold.deleteMany({ $or: [{ bookingId: { $in: bIds } }, { photographer: { $in: ids } }] });
    await FreelancerInvitation.deleteMany({ booking: { $in: bIds } });
    await Payment.deleteMany({ booking: { $in: bIds } });
    await Booking.deleteMany({ _id: { $in: bIds } });
    await AvailabilityCalendar.deleteMany({ photographer: { $in: ids } });
    await Notification.deleteMany({ $or: [{ recipient: { $in: ids } }, { sender: { $in: ids } }] });
    await PhotographerProfile.deleteMany({ user: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  });

  it("rejects more than 7 days or a non-whole number", async () => {
    for (const eventDays of [0, 8, 2.5, "x"]) {
      const res = await book("client", { eventDate: D(0), eventDays });
      assert.strictEqual(res.status, 400, `eventDays=${eventDays}: ${JSON.stringify(res.body)}`);
      assert.match(res.body.message, /1 to 7 days/);
    }
  });

  it("books a 3-day event: end date, a hold and an on-hold calendar entry for every day", async () => {
    const res = await book("client", { eventDate: D(0), eventDays: 3 });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    bookingId = res.body.data._id;
    const b = await Booking.findById(bookingId);
    assert.strictEqual(b.eventDays, 3);
    assert.strictEqual(b.eventEndDate.toISOString().slice(0, 10), D(2));
    const holds = await SlotHold.find({ bookingId }).lean();
    assert.deepStrictEqual(holds.map((h) => h.date).sort(), [D(0), D(1), D(2)]);
    const cal = await AvailabilityCalendar.findOne({ photographer: photographer._id }).lean();
    const onHold = cal.dates.filter((d) => String(d.bookingId) === bookingId).map((d) => d.date.toISOString().slice(0, 10)).sort();
    assert.deepStrictEqual(onHold, [D(0), D(1), D(2)]);
    const note = await Notification.findOne({ recipient: photographer._id }).sort({ createdAt: -1 }).lean();
    assert.match(note.body, /3-day event/);
  });

  it("blocks another booking on any day of the event, but not the day after", async () => {
    let res = await book("client2", { eventDate: D(2), startTime: "19:00" });
    assert.strictEqual(res.status, 409, JSON.stringify(res.body));
    res = await book("client2", { eventDate: D(-1), eventDays: 2, startTime: "19:00" }); // runs into day 1
    assert.strictEqual(res.status, 409, JSON.stringify(res.body));
    res = await book("client2", { eventDate: D(3), startTime: "18:00" });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    // That one is cancelled again so it doesn't affect later tests.
    await request(app).patch(`/api/v1/bookings/${res.body.data._id}/status`).set(tokens.client2).send({ status: "cancelled" });
  });

  it("accepting locks every day (slot keys and calendar)", async () => {
    const res = await request(app).patch(`/api/v1/bookings/${bookingId}/status`).set(tokens.photographer).send({ status: "accepted" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const b = await Booking.findById(bookingId).lean();
    const keyDays = [...new Set(b.confirmedSlotKeys.map((k) => k.split("|")[1]))].sort();
    assert.deepStrictEqual(keyDays, [D(0), D(1), D(2)]);
    assert.strictEqual(b.confirmedSlotKeys.length, 3 * 8, "4 hours = 8 half-hour keys per day");
    const cal = await AvailabilityCalendar.findOne({ photographer: photographer._id }).lean();
    const booked = cal.dates.filter((d) => String(d.bookingId) === bookingId && d.status === "booked");
    assert.strictEqual(booked.length, 3);
  });

  it("freelancer search for a 3-day event only lists people free on all 3 days", async () => {
    // freelancerBusy has their own booking on day 2 only.
    const own = await Booking.create({
      client: client2._id, contractor: freelancerBusy._id, eventDate: new Date(`${D(1)}T00:00:00.000Z`), eventType: "Portrait",
      location: "Lahore", startTime: "10:00", duration: 2, status: "confirmed",
    });
    const ids = async (q) => {
      const res = await request(app).get(`/api/v1/freelancers/search?${q}`).set(tokens.photographer);
      assert.strictEqual(res.status, 200, JSON.stringify(res.body));
      return res.body.data.map((p) => String(p.user._id));
    };
    const threeDays = await ids(`eventDate=${D(0)}&eventDays=3`);
    assert.ok(threeDays.includes(String(freelancerFree._id)), "free freelancer listed");
    assert.ok(!threeDays.includes(String(freelancerBusy._id)), "busy on day 2: not listed");
    const dayOne = await ids(`eventDate=${D(0)}`);
    assert.ok(dayOne.includes(String(freelancerBusy._id)), "free on day 1 alone");
    await Booking.deleteOne({ _id: own._id });
  });

  it("inviting a freelancer who is on another team during the event is refused", async () => {
    const other = await Booking.create({
      client: client2._id, contractor: users[0]._id, freelancers: [freelancerBusy._id], eventDate: new Date(`${D(2)}T00:00:00.000Z`),
      eventType: "Event", location: "Lahore", startTime: "12:00", duration: 2, status: "confirmed",
    });
    const res = await request(app).post("/api/v1/freelancers/invite").set(tokens.photographer)
      .send({ freelancerId: String(freelancerBusy._id), bookingId });
    assert.strictEqual(res.status, 409, JSON.stringify(res.body));
    const ok = await request(app).post("/api/v1/freelancers/invite").set(tokens.photographer)
      .send({ freelancerId: String(freelancerFree._id), bookingId });
    assert.ok(ok.status >= 200 && ok.status < 300, JSON.stringify(ok.body));
    await Booking.deleteOne({ _id: other._id });
  });

  it("moving the event by one day works (it never clashes with itself) and keeps 3 days", async () => {
    let res = await request(app).post(`/api/v1/bookings/${bookingId}/reschedule`).set(tokens.client).send({ proposedDate: D(1) });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    res = await request(app).patch(`/api/v1/bookings/${bookingId}/reschedule/respond`).set(tokens.photographer).send({ action: "accept" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const b = await Booking.findById(bookingId).lean();
    assert.strictEqual(b.eventDays, 3);
    assert.strictEqual(b.eventEndDate.toISOString().slice(0, 10), D(3));
    assert.deepStrictEqual([...new Set(b.confirmedSlotKeys.map((k) => k.split("|")[1]))].sort(), [D(1), D(2), D(3)]);
    const holds = await SlotHold.find({ bookingId }).lean();
    assert.deepStrictEqual(holds.map((h) => h.date).sort(), [D(1), D(2), D(3)]);
    const cal = await AvailabilityCalendar.findOne({ photographer: photographer._id }).lean();
    const mine = cal.dates.filter((d) => String(d.bookingId) === bookingId).map((d) => d.date.toISOString().slice(0, 10)).sort();
    assert.deepStrictEqual(mine, [D(1), D(2), D(3)]);
  });

  it("cancelling frees every day", async () => {
    const res = await request(app).patch(`/api/v1/bookings/${bookingId}/status`).set(tokens.client).send({ status: "cancelled" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(await SlotHold.countDocuments({ bookingId }), 0);
    const cal = await AvailabilityCalendar.findOne({ photographer: photographer._id }).lean();
    assert.strictEqual(cal.dates.filter((d) => String(d.bookingId) === bookingId).length, 0);
    const again = await book("client2", { eventDate: D(2), startTime: "18:00" });
    assert.strictEqual(again.status, 201, JSON.stringify(again.body));
  });

  it("a one-day booking is unchanged (no end date, 1 day)", async () => {
    const res = await book("client", { eventDate: D(10) });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    const b = await Booking.findById(res.body.data._id).lean();
    assert.strictEqual(b.eventDays, 1);
    assert.strictEqual(b.eventEndDate, null);
  });
});
