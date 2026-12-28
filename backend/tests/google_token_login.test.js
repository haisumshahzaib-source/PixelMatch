// ============================================================
// PixelMatch - POST /auth/google must verify the Google ID token
// Regression test: the endpoint used to trust email/googleId from the
// request body, so anyone could get a session for any email address.
// ============================================================

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../server");
const User = require("../models/User");
const authController = require("../controllers/auth.controller");

describe("POST /auth/google", () => {
  const ts = Date.now();
  const victimEmail = `gtl_victim_${ts}@test.com`;
  let victim;
  let tokens; // idToken -> claims, or Error
  let lastAudience;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "pixelmatch" });
    }
    victim = await User.create({ fullName: "GTL Victim", email: victimEmail, password: "password123", role: "admin", isEmailVerified: true });
    authController._setGoogleVerifierForTests({
      verifyIdToken: async ({ idToken, audience }) => {
        lastAudience = audience;
        const claims = tokens[idToken];
        if (!claims || claims instanceof Error) throw claims || new Error("Invalid token signature");
        return { getPayload: () => claims };
      },
    });
  });

  beforeEach(() => {
    tokens = {};
    lastAudience = null;
  });

  after(async () => {
    authController._setGoogleVerifierForTests(null);
    await User.deleteMany({ email: new RegExp(`^gtl_.*_${ts}@test\\.com$`) });
    await mongoose.disconnect();
  });

  const login = (body) => request(app).post("/api/v1/auth/google").send(body);

  it("rejects the old body-only request: email and googleId alone give no session", async () => {
    const res = await login({ email: victimEmail, googleId: "attacker", name: "x" });
    assert.strictEqual(res.status, 400);
    assert.ok(!res.body.tokens);
    assert.ok(!res.body.token);
  });

  it("rejects a token that fails verification", async () => {
    const res = await login({ idToken: "forged" });
    assert.strictEqual(res.status, 401);
    assert.ok(!res.body.tokens);
  });

  it("rejects a token whose email is not verified by Google", async () => {
    tokens.t = { sub: "g-unverified", email: `gtl_new_${ts}@test.com`, email_verified: false };
    const res = await login({ idToken: "t" });
    assert.strictEqual(res.status, 401);
  });

  it("takes the identity from the token, not the body", async () => {
    const email = `gtl_real_${ts}@test.com`;
    tokens.t = { sub: "g-real", email, email_verified: true, name: "Real User" };
    const res = await login({ idToken: "t", email: victimEmail, googleId: "spoofed" });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.user.email, email);
    assert.strictEqual(res.body.user.role, "client");
    const created = await User.findOne({ email });
    assert.strictEqual(created.googleId, "g-real");
  });

  it("checks the audience against the server and mobile client IDs", async () => {
    tokens.t = { sub: "g-aud", email: `gtl_aud_${ts}@test.com`, email_verified: true };
    await login({ idToken: "t" });
    assert.ok(Array.isArray(lastAudience) && lastAudience.length >= 1);
    assert.ok(lastAudience.some((a) => a.startsWith("998228974237-")), "mobile serverClientId accepted");
  });

  it("links a verified Google account to an existing account with the same email", async () => {
    const email = `gtl_existing_${ts}@test.com`;
    await User.create({ fullName: "GTL Existing", email, password: "password123", role: "client", isEmailVerified: true });
    tokens.t = { sub: "g-existing", email, email_verified: true };
    const res = await login({ idToken: "t" });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await User.findOne({ email })).googleId, "g-existing");
  });

  it("refuses a different Google account for an email already linked to another one", async () => {
    await User.updateOne({ _id: victim._id }, { $set: { googleId: "g-victim" } });
    tokens.t = { sub: "g-other", email: victimEmail, email_verified: true };
    const res = await login({ idToken: "t" });
    assert.strictEqual(res.status, 401);
    assert.ok(!res.body.tokens);
  });

  it("refuses suspended accounts", async () => {
    const email = `gtl_suspended_${ts}@test.com`;
    await User.create({ fullName: "GTL Suspended", email, password: "password123", role: "client", isSuspended: true });
    tokens.t = { sub: "g-suspended", email, email_verified: true };
    const res = await login({ idToken: "t" });
    assert.strictEqual(res.status, 403);
  });
});
