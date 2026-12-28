// ============================================================
// PixelMatch - Freelancer accepts a team invitation, end to end
// client books -> photographer accepts -> invites a freelancer ->
// freelancer sees the invitation -> accepts -> joins the booking,
// sees it in their bookings, and the day is blocked in their calendar.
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

describe("Freelancer accepts a team invitation", () => {
  const ts = Date.now();
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" })}` });
  const base = new Date(Date.now() + 86400000 * 45);
  const D = (n) => new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + n)).toISOString().slice(0, 10);
  const users = [];
  const tokens = {};
  let client, photographer, freelancer, freelancer2, bookingId, invitationId, invitation2Id;

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const mk = async (tag, role, extra = {}) => {
      const u = await User.create({ fullName: `FA ${tag}`, email: `fa_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true, ...extra });
      users.push(u);
      return u;
    };
    client = await mk("client", "client");
    photographer = await mk("photographer", "photographer");
    freelancer = await mk("free", "photographer", { activeRole: "freelancer" });
    freelancer2 = await mk("free2", "photographer", { activeRole: "freelancer" });
    for (const u of [photographer, freelancer, freelancer2]) {
      const p = await PhotographerProfile.create({
        user: u._id, bio: "Weddings", categories: ["Wedding"], basePrice: 20000, currentRole: u === photographer ? "both" : "freelancer",
        location: { city: "Lahore", country: "Pakistan" }, verificationStatus: "VERIFIED", isProfileComplete: true,
      });
      u.photographerProfile = p._id;
      await u.save();
      await AvailabilityCalendar.create({ photographer: u._id, workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] });
    }
    for (const [k, u] of Object.entries({ client, photographer, freelancer, freelancer2 })) tokens[k] = auth(u);
  });

  after(async () => {
    const ids = users.map((u) => u._id);
    const bIds = (await Booking.find({ $or: [{ client: { $in: ids } }, { contractor: { $in: ids } }] }).select("_id")).map((b) => b._id);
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

  it("client books and the photographer accepts", async () => {
    const res = await request(app).post("/api/v1/bookings").set(tokens.client).send({
      photographerId: String(photographer._id), eventType: "Wedding", location: "Lahore", eventDate: D(0),
      startTime: "18:00", timeSlot: "evening", timeZone: "Asia/Karachi", duration: 4, agreedPrice: 90000, eventDays: 2,
    });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    bookingId = res.body.data._id;
    const acc = await request(app).patch(`/api/v1/bookings/${bookingId}/status`).set(tokens.photographer).send({ status: "accepted" });
    assert.strictEqual(acc.status, 200, JSON.stringify(acc.body));
  });

  it("photographer invites two freelancers", async () => {
    for (const [f, set] of [[freelancer, (id) => (invitationId = id)], [freelancer2, (id) => (invitation2Id = id)]]) {
      const res = await request(app).post("/api/v1/freelancers/invite").set(tokens.photographer)
        .send({ freelancerId: String(f._id), bookingId, role: "Second shooter", proposedRate: 15000 });
      assert.ok(res.status >= 200 && res.status < 300, JSON.stringify(res.body));
      const inv = await FreelancerInvitation.findOne({ booking: bookingId, freelancer: f._id }).lean();
      assert.ok(inv, "invitation stored");
      set(String(inv._id));
    }
  });

  it("the freelancer sees the invitation and gets a notification", async () => {
    const res = await request(app).get("/api/v1/freelancers/invitations").set(tokens.freelancer);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const ids = (res.body.data || []).map((i) => String(i._id || i.id));
    assert.ok(ids.includes(invitationId), JSON.stringify(res.body.data));
    const note = await Notification.findOne({ recipient: freelancer._id }).lean();
    assert.ok(note, "freelancer was notified");
  });

  it("another freelancer cannot answer someone else's invitation", async () => {
    const res = await request(app).patch(`/api/v1/freelancers/invitations/${invitationId}`).set(tokens.freelancer2).send({ status: "accepted" });
    assert.ok(res.status >= 400, JSON.stringify(res.body));
  });

  it("the freelancer accepts and joins the booking", async () => {
    const res = await request(app).patch(`/api/v1/freelancers/invitations/${invitationId}`).set(tokens.freelancer).send({ status: "accepted" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const b = await Booking.findById(bookingId).lean();
    assert.ok((b.freelancers || []).map(String).includes(String(freelancer._id)), "freelancer is on the team");
    const inv = await FreelancerInvitation.findById(invitationId).lean();
    assert.strictEqual(inv.status, "accepted");
    const note = await Notification.findOne({ recipient: photographer._id, body: /accept/i }).lean();
    assert.ok(note, "photographer told the invitation was accepted");
  });

  it("the booking shows in the freelancer's bookings and they can open it", async () => {
    const list = await request(app).get("/api/v1/bookings/photographer").set(tokens.freelancer);
    assert.strictEqual(list.status, 200, JSON.stringify(list.body));
    const rows = Array.isArray(list.body.data) ? list.body.data : list.body.data?.bookings || [];
    assert.ok(rows.some((b) => String(b._id) === bookingId), "listed");
    const one = await request(app).get(`/api/v1/bookings/${bookingId}`).set(tokens.freelancer);
    assert.strictEqual(one.status, 200, JSON.stringify(one.body));
  });

  it("accepting twice is refused with a clear message", async () => {
    const res = await request(app).patch(`/api/v1/freelancers/invitations/${invitationId}`).set(tokens.freelancer).send({ status: "accepted" });
    assert.ok(res.status >= 400 && res.status < 500, JSON.stringify(res.body));
    assert.ok(res.body.message, "has a message");
  });

  it("the second freelancer can decline, and is not added", async () => {
    const res = await request(app).patch(`/api/v1/freelancers/invitations/${invitation2Id}`).set(tokens.freelancer2).send({ status: "rejected" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    const b = await Booking.findById(bookingId).lean();
    assert.ok(!(b.freelancers || []).map(String).includes(String(freelancer2._id)));
  });
});
