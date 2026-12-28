// ============================================================
// PixelMatch - Accounts in photographer mode always get a profile
// Regression: some older accounts were in photographer mode with no
// PhotographerProfile (or a reference to a deleted one), so photographer
// screens had nothing to load. The server now repairs this on login,
// GET /auth/me and GET /photographers/me.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");

const SECRET = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
const tokenFor = (u) => jwt.sign({ id: u._id, _id: u._id, role: u.role, email: u.email }, SECRET, { expiresIn: "1h" });

describe("Photographer profile self-repair", () => {
  const ts = Date.now();
  const emails = [];
  const make = async (suffix, fields) => {
    const email = `profile_repair_${suffix}_${ts}@test.com`;
    emails.push(email);
    return User.create({ firstName: "Repair", lastName: suffix, email, password: "StrongPass#2026", isEmailVerified: true, ...fields });
  };

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
  });

  after(async () => {
    const users = await User.find({ email: { $in: emails } }).select("_id");
    await PhotographerProfile.deleteMany({ user: { $in: users.map((u) => u._id) } });
    await User.deleteMany({ email: { $in: emails } });
    await mongoose.disconnect();
  });

  it("photographer with no profile gets an empty, pending one on GET /auth/me", async () => {
    const u = await make("noprofile", { role: "photographer" });
    const res = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${tokenFor(u)}`);
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.photographerProfile?._id, "profile returned");
    const profile = await PhotographerProfile.findOne({ user: u._id }).lean();
    assert.strictEqual(profile.verificationStatus, "PENDING");
    assert.strictEqual(profile.currentRole, "both");
    const again = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${tokenFor(u)}`);
    assert.strictEqual(String(again.body.data.photographerProfile._id), String(profile._id), "no second profile");
    assert.strictEqual(await PhotographerProfile.countDocuments({ user: u._id }), 1);
  });

  it("client in photographer mode with a deleted profile is repaired", async () => {
    const u = await make("dangling", { role: "client", activeMode: "photographer", photographerProfile: new mongoose.Types.ObjectId() });
    const res = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${tokenFor(u)}`);
    assert.strictEqual(res.status, 200);
    const fresh = await User.findById(u._id).lean();
    const profile = await PhotographerProfile.findOne({ user: u._id }).lean();
    assert.ok(profile, "profile created");
    assert.strictEqual(String(fresh.photographerProfile), String(profile._id), "reference fixed");
  });

  it("GET /photographers/me and password login also repair", async () => {
    const a = await make("me", { role: "photographer" });
    const me = await request(app).get("/api/v1/photographers/me").set("Authorization", `Bearer ${tokenFor(a)}`);
    assert.strictEqual(me.status, 200, JSON.stringify(me.body));
    assert.strictEqual(String(me.body.data.user._id || me.body.data.user), String(a._id));

    const b = await make("login", { role: "photographer" });
    const login = await request(app).post("/api/v1/auth/login").send({ email: b.email, password: "StrongPass#2026" });
    assert.strictEqual(login.status, 200, JSON.stringify(login.body));
    assert.ok(await PhotographerProfile.exists({ user: b._id }), "profile created at login");
  });

  it("leaves healthy accounts and plain clients alone", async () => {
    const p = await make("healthy", { role: "photographer" });
    const existing = await PhotographerProfile.create({ user: p._id, currentRole: "contractor", verificationStatus: "VERIFIED" });
    await User.updateOne({ _id: p._id }, { photographerProfile: existing._id });
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${tokenFor(p)}`);
    const after = await PhotographerProfile.find({ user: p._id }).lean();
    assert.strictEqual(after.length, 1);
    assert.strictEqual(after[0].verificationStatus, "VERIFIED", "untouched");
    assert.strictEqual(after[0].currentRole, "contractor", "untouched");

    const c = await make("client", { role: "client" });
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${tokenFor(c)}`);
    assert.strictEqual(await PhotographerProfile.countDocuments({ user: c._id }), 0, "clients get no profile");
  });
});
