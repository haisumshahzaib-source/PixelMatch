// ============================================================
// PixelMatch - Standing demo accounts: the freelancer photographer
// scripts/ensure-accounts.js creates DEMO_FREELANCER_EMAIL as a verified
// photographer acting as a freelancer, so contractors can find and invite it.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const ts = Date.now();
const KEYS = [
  "DEMO_CLIENT_EMAIL", "DEMO_CLIENT_NAME", "DEMO_PHOTOGRAPHER_EMAIL", "DEMO_PHOTOGRAPHER_NAME",
  "DEMO_FREELANCER_EMAIL", "DEMO_FREELANCER_NAME", "DEMO_ACCOUNTS_PASSWORD",
];
const saved = {};
for (const k of KEYS) saved[k] = process.env[k];
// Set before anything loads backend/.env, so the real team accounts are never touched.
Object.assign(process.env, {
  DEMO_CLIENT_EMAIL: `ea_client_${ts}@test.com`,
  DEMO_CLIENT_NAME: "EA Client",
  DEMO_PHOTOGRAPHER_EMAIL: `ea_photo_${ts}@test.com`,
  DEMO_PHOTOGRAPHER_NAME: "EA Photographer",
  DEMO_FREELANCER_EMAIL: `ea_free_${ts}@test.com`,
  DEMO_FREELANCER_NAME: "EA Freelancer",
  DEMO_ACCOUNTS_PASSWORD: "ensure-accounts-test-pw",
});

const app = require("../server");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const { ensureAccounts } = require("../scripts/ensure-accounts");

const emails = () => [process.env.DEMO_CLIENT_EMAIL, process.env.DEMO_PHOTOGRAPHER_EMAIL, process.env.DEMO_FREELANCER_EMAIL];

describe("ensure-accounts: demo freelancer", () => {
  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
  });

  after(async () => {
    const users = await User.find({ email: { $in: emails() } }).select("_id");
    const ids = users.map((u) => u._id);
    await PhotographerProfile.deleteMany({ user: { $in: ids } });
    await AvailabilityCalendar.deleteMany({ photographer: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    await mongoose.disconnect();
  });

  it("creates the freelancer as a verified photographer acting as a freelancer", async () => {
    const summary = await ensureAccounts({ log: () => {} });
    const row = summary.find((s) => s.email === process.env.DEMO_FREELANCER_EMAIL);
    assert.ok(row, JSON.stringify(summary));
    assert.strictEqual(row.role, "freelancer");
    assert.ok(!row.action.startsWith("error"), row.action);

    const user = await User.findOne({ email: process.env.DEMO_FREELANCER_EMAIL }).select("+password");
    assert.strictEqual(user.role, "photographer");
    assert.strictEqual(user.activeRole, "freelancer");
    assert.strictEqual(await user.comparePassword(process.env.DEMO_ACCOUNTS_PASSWORD), true);

    const profile = await PhotographerProfile.findOne({ user: user._id });
    assert.strictEqual(profile.currentRole, "freelancer");
    assert.strictEqual(profile.verificationStatus, "VERIFIED");
  });

  it("keeps the contractor photographer a contractor-capable account", async () => {
    const user = await User.findOne({ email: process.env.DEMO_PHOTOGRAPHER_EMAIL });
    const profile = await PhotographerProfile.findOne({ user: user._id });
    assert.notStrictEqual(profile.currentRole, "freelancer");
    assert.notStrictEqual(user.activeRole, "freelancer");
  });

  it("puts the freelancer back if someone switched it to contractor, and is idempotent", async () => {
    const user = await User.findOne({ email: process.env.DEMO_FREELANCER_EMAIL });
    await PhotographerProfile.updateOne({ user: user._id }, { currentRole: "contractor" });
    await User.updateOne({ _id: user._id }, { activeRole: "contractor" });

    await ensureAccounts({ log: () => {} });
    const profile = await PhotographerProfile.findOne({ user: user._id });
    const again = await User.findById(user._id);
    assert.strictEqual(profile.currentRole, "freelancer");
    assert.strictEqual(again.activeRole, "freelancer");

    const second = await ensureAccounts({ log: () => {} });
    const row = second.find((s) => s.email === process.env.DEMO_FREELANCER_EMAIL);
    assert.ok(!/role → freelancer|acting as freelancer/.test(row.action), `nothing left to fix: ${row.action}`);
  });

  it("shows up when the demo photographer searches for freelancers, also for a Sunday event", async () => {
    const photographer = await User.findOne({ email: process.env.DEMO_PHOTOGRAPHER_EMAIL });
    const freelancer = await User.findOne({ email: process.env.DEMO_FREELANCER_EMAIL });
    const token = jwt.sign(
      { id: photographer._id, userId: photographer._id, role: "photographer" },
      process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET,
      { expiresIn: "10m" }
    );
    // 2026-12-20 is a Sunday: outside the default Monday-Friday week.
    for (const query of ["", "?eventDate=2026-12-20"]) {
      const res = await request(app).get(`/api/v1/freelancers/search${query}`).set("Authorization", `Bearer ${token}`);
      assert.strictEqual(res.status, 200, JSON.stringify(res.body));
      const ids = res.body.data.map((p) => String(p.user?._id || p.user));
      assert.ok(ids.includes(String(freelancer._id)), `demo freelancer is listed (${query || "no date"})`);
    }
  });
});
