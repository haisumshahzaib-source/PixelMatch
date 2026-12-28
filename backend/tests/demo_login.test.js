// ============================================================
// PixelMatch - One-tap demo login (development only)
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../server");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");

describe("Demo login", () => {
  const ts = Date.now();
  const saved = {};
  const KEYS = ["NODE_ENV", "DEMO_LOGIN_ENABLED", "DEMO_CLIENT_EMAIL", "DEMO_CLIENT_NAME", "DEMO_PHOTOGRAPHER_EMAIL", "DEMO_PHOTOGRAPHER_NAME", "DEMO_FREELANCER_EMAIL", "DEMO_FREELANCER_NAME"];
  let client, photographer, freelancer;

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    for (const k of KEYS) saved[k] = process.env[k];
    client = await User.create({ fullName: "Demo Client", email: `demo_c_${ts}@test.com`, password: "password123", role: "client", isEmailVerified: true });
    photographer = await User.create({ fullName: "Demo Photographer", email: `demo_p_${ts}@test.com`, password: "password123", role: "photographer", isEmailVerified: true, activeMode: "client" });
    process.env.DEMO_CLIENT_EMAIL = client.email;
    process.env.DEMO_CLIENT_NAME = "Demo Client";
    process.env.DEMO_PHOTOGRAPHER_EMAIL = photographer.email;
    process.env.DEMO_PHOTOGRAPHER_NAME = "Demo Photographer";
    freelancer = await User.create({ fullName: "Demo Freelancer", email: `demo_f_${ts}@test.com`, password: "password123", role: "photographer", isEmailVerified: true, activeMode: "client" });
    process.env.DEMO_FREELANCER_EMAIL = freelancer.email;
    process.env.DEMO_FREELANCER_NAME = "Demo Freelancer";
  });

  after(async () => {
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    const ids = [client._id, photographer._id, freelancer._id];
    const users = await User.find({ _id: { $in: ids } }).select("photographerProfile");
    await PhotographerProfile.deleteMany({ $or: [{ user: { $in: ids } }, { _id: { $in: users.map((u) => u.photographerProfile).filter(Boolean) } }] });
    await User.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  });

  it("is off in production even if the flag says true", async () => {
    process.env.NODE_ENV = "production";
    process.env.DEMO_LOGIN_ENABLED = "true";
    const list = await request(app).get("/api/v1/auth/demo-login");
    assert.deepStrictEqual({ enabled: list.body.enabled, data: list.body.data }, { enabled: false, data: [] });
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "client" });
    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.body.token, undefined);
  });

  it("is off when DEMO_LOGIN_ENABLED=false", async () => {
    process.env.NODE_ENV = "development";
    process.env.DEMO_LOGIN_ENABLED = "false";
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "client" });
    assert.strictEqual(res.status, 404);
  });

  it("lists the accounts by role and name only (no emails) when on", async () => {
    process.env.NODE_ENV = "development";
    delete process.env.DEMO_LOGIN_ENABLED;
    const res = await request(app).get("/api/v1/auth/demo-login");
    assert.strictEqual(res.body.enabled, true);
    assert.deepStrictEqual(res.body.data, [
      { role: "client", name: "Demo Client" },
      { role: "photographer", name: "Demo Photographer" },
      { role: "freelancer", name: "Demo Freelancer" },
    ]);
    assert.ok(!JSON.stringify(res.body).includes("@"), "no email addresses exposed");
  });

  it("signs in as the photographer, in photographer mode, with a working token", async () => {
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "photographer" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.body.user.email, photographer.email);
    assert.strictEqual(res.body.user.activeMode, "photographer");
    assert.ok(res.body.tokens.refreshToken);
    assert.strictEqual(res.body.user.password, undefined);
    const me = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${res.body.tokens.accessToken}`);
    assert.strictEqual(me.status, 200);
  });

  it("signs in as the freelancer: photographer mode, acting as freelancer", async () => {
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "freelancer" });
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.body.user.email, freelancer.email);
    assert.strictEqual(res.body.user.activeMode, "photographer");
    assert.strictEqual(res.body.user.activeRole, "freelancer");
    const saved = await User.findById(freelancer._id);
    assert.strictEqual(saved.activeRole, "freelancer", "the freelancer role is stored, not just returned");
  });

  it("leaves out the freelancer button when DEMO_FREELANCER_EMAIL is not set", async () => {
    delete process.env.DEMO_FREELANCER_EMAIL;
    const list = await request(app).get("/api/v1/auth/demo-login");
    assert.deepStrictEqual(list.body.data.map((a) => a.role), ["client", "photographer"]);
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "freelancer" });
    assert.strictEqual(res.status, 400);
    process.env.DEMO_FREELANCER_EMAIL = freelancer.email;
  });

  it("signs in as the client", async () => {
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "client" });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.user.email, client.email);
  });

  it("rejects unknown roles (no admin backdoor)", async () => {
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "admin" });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.token, undefined);
  });

  it("refuses a suspended demo account", async () => {
    await User.updateOne({ _id: client._id }, { isSuspended: true });
    const res = await request(app).post("/api/v1/auth/demo-login").send({ role: "client" });
    assert.strictEqual(res.status, 403);
    await User.updateOne({ _id: client._id }, { isSuspended: false });
  });
});
