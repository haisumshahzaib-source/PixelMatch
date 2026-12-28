// ============================================================
// PixelMatch - Seed users, seeded-account email guard, demo cleanup plan
// Runs against MONGODB_URI (use a throwaway test database).
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const Booking = require("../models/Booking");
const seed = require("../scripts/seed-users");
const { buildPlan } = require("../scripts/remove-demo-data");
const { sendEmail } = require("../services/emailService");

const allSeedEmails = () => [
  ...seed.CLIENTS.map((r, i) => seed.emailFor(r[0], r[1], r[2], i)),
  ...seed.PHOTOGRAPHERS.map((r, j) => seed.emailFor(r[0], r[1], r[2], seed.CLIENTS.length + j)),
];

const runSeed = async () => {
  process.argv.push("--apply");
  try {
    await seed.run();
  } finally {
    process.argv.splice(process.argv.indexOf("--apply"), 1);
  }
};

describe("Seed users", () => {
  const emails = allSeedEmails();
  const realEmail = `seedtest_real_${Date.now()}@test.com`;

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const ids = (await User.find({ email: { $in: emails } }, { _id: 1 })).map((u) => u._id);
    await PhotographerProfile.deleteMany({ user: { $in: ids } });
    await AvailabilityCalendar.deleteMany({ photographer: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
  });

  after(async () => {
    const ids = (await User.find({ email: { $in: [...emails, realEmail] } }, { _id: 1 })).map((u) => u._id);
    await PhotographerProfile.deleteMany({ user: { $in: ids } });
    await AvailabilityCalendar.deleteMany({ photographer: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
  });

  it("generates 50 unique, valid @gmail.com addresses", () => {
    assert.strictEqual(emails.length, 50);
    assert.strictEqual(new Set(emails).size, 50);
    assert.ok(emails.every((e) => /^[a-z]+\.[a-z]{3}\d{2}@gmail\.com$/.test(e)));
  });

  it("writes nothing when any address belongs to a real (non-seeded) account", async () => {
    const clash = await User.create({ fullName: "Real Person", email: emails[7], password: "password123", role: "client" });
    await assert.rejects(runSeed(), /already belong to real/);
    assert.strictEqual(await User.countDocuments({ email: { $in: emails }, isSeedAccount: true }), 0);
    const untouched = await User.findById(clash._id).select("+isSeedAccount");
    assert.strictEqual(untouched.fullName, "Real Person");
    assert.strictEqual(untouched.isSeedAccount, false);
    await User.deleteOne({ _id: clash._id });
  });

  it("creates 26 clients and 24 photographers with every field filled", async () => {
    await runSeed();
    const users = await User.find({ email: { $in: emails } }).select("+isSeedAccount").lean();
    assert.strictEqual(users.length, 50);
    assert.strictEqual(users.filter((u) => u.role === "client").length, 26);
    const photographers = users.filter((u) => u.role === "photographer");
    assert.strictEqual(photographers.length, 24);
    assert.strictEqual(photographers.filter((u) => u.activeRole === "contractor").length, 12);
    for (const u of users) {
      assert.strictEqual(u.isSeedAccount, true);
      for (const field of ["firstName", "lastName", "fullName", "phone", "avatar", "lastLogin", "activeMode"]) {
        assert.ok(u[field], `${u.email} missing ${field}`);
      }
      assert.match(u.phone, /^\+92 3\d{2} \d{7}$/);
      assert.ok(u.isEmailVerified && u.isActive && !u.isSuspended);
      assert.ok(u.following.length > 0, `${u.email} follows nobody`);
    }
    const profiles = await PhotographerProfile.find({ user: { $in: photographers.map((p) => p._id) } }).lean();
    assert.strictEqual(profiles.length, 24);
    for (const p of profiles) {
      assert.ok(p.bio && p.categories.length && p.experience > 0 && p.basePrice > 0 && p.priceDescription);
      assert.ok(p.location.city && p.location.coordinates.lat && p.location.geo.coordinates.length === 2);
      assert.ok(p.portfolio.length >= 2 && p.packages.length >= 2 && p.equipment.length >= 2);
      assert.strictEqual(p.verificationStatus, "VERIFIED");
      assert.strictEqual(p.isProfileComplete, true);
      assert.strictEqual(p.averageRating, 0, "no made-up ratings");
    }
    assert.strictEqual(await AvailabilityCalendar.countDocuments({ photographer: { $in: photographers.map((p) => p._id) } }), 24);
  });

  it("re-running keeps admin suspensions, push tokens, and follows made by real users", async () => {
    const target = await User.findOne({ email: emails[30] });
    const real = await User.create({ fullName: "Real Follower", email: realEmail, password: "password123", role: "client" });
    await User.updateOne({ _id: target._id }, { $set: { isSuspended: true, suspensionReason: "admin action", fcmTokens: ["device-token"] }, $addToSet: { followers: real._id } });

    await runSeed();
    const after = await User.findById(target._id).lean();
    assert.strictEqual(after.isSuspended, true);
    assert.strictEqual(after.suspensionReason, "admin action");
    assert.deepStrictEqual(after.fcmTokens, ["device-token"]);
    assert.ok(after.followers.some((f) => f.equals(real._id)), "real follower kept");
    assert.strictEqual(await User.countDocuments({ email: { $in: emails } }), 50, "no duplicates");
  });

  it("never emails seeded accounts, including 'Name <address>' recipients", async () => {
    const res1 = await sendEmail({ to: emails[0], subject: "t", text: "t" });
    assert.strictEqual(res1.skipped, true);
    const res2 = await sendEmail({ to: `Ayesha Khan <${emails[0]}>`, subject: "t", text: "t" });
    assert.strictEqual(res2.skipped, true);
  });
});

describe("Demo data cleanup plan", () => {
  const ts = Date.now();
  let demoA, demoB, real, demoOnly, shared;

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    await User.deleteMany({ email: /@demo\.com$/ });
    demoA = await User.create({ fullName: "Demo A", email: `a${ts}@demo.com`, password: "password123", role: "client" });
    demoB = await User.create({ fullName: "Demo B", email: `b${ts}@demo.com`, password: "password123", role: "photographer" });
    real = await User.create({ fullName: "Real C", email: `cleanup_real_${ts}@test.com`, password: "password123", role: "client" });
    const base = { eventDate: new Date(Date.now() + 86400000 * 40), eventType: "Cleanup", location: "Lahore", totalAmount: 1, agreedPrice: 1 };
    demoOnly = await Booking.create({ ...base, client: demoA._id, contractor: demoB._id });
    shared = await Booking.create({ ...base, client: real._id, contractor: demoB._id, eventDate: new Date(Date.now() + 86400000 * 41) });
  });

  after(async () => {
    await Booking.deleteMany({ _id: { $in: [demoOnly._id, shared._id] } });
    await User.deleteMany({ _id: { $in: [demoA._id, demoB._id, real._id] } });
    await mongoose.disconnect();
  });

  it("deletes demo-only bookings but keeps bookings shared with a real user", async () => {
    const { users, plan, sharedBookings } = await buildPlan(mongoose.connection.db);
    assert.strictEqual(users.length, 2);
    const planned = plan.bookings._id.$in.map(String);
    assert.ok(planned.includes(String(demoOnly._id)));
    assert.ok(!planned.includes(String(shared._id)));
    assert.strictEqual(sharedBookings, 1);
    assert.ok(!plan.users._id.$in.some((id) => id.equals(real._id)), "real users are never in the plan");
  });
});
