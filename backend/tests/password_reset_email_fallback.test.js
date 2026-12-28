// ============================================================
// PixelMatch - Password reset when email can't be sent
// Regression: a developer without SMTP got "code sent" and the code went
// nowhere. In development the code must be printed in the backend terminal
// and the app told so; it must never appear in the API response, and
// production keeps the anti-enumeration reply.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../server");
const User = require("../models/User");
const OTP = require("../models/OTP");
const { sendEmail } = require("../services/emailService");

describe("Password reset without working email", () => {
  const email = `reset_fallback_${Date.now()}@test.com`;
  const KEYS = ["NODE_ENV", "SMTP_USER", "SMTP_PASS", "EMAIL_USER", "EMAIL_PASS"];
  const saved = {};
  let logs = [];
  const realLog = console.log;

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    for (const k of KEYS) saved[k] = process.env[k];
    for (const k of KEYS.slice(1)) process.env[k] = "";
    await User.create({ fullName: "Reset Fallback", email, password: "OldPassword#123", role: "client", isEmailVerified: true });
    console.log = (...a) => { logs.push(a.join(" ")); };
  });

  after(async () => {
    console.log = realLog;
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    await OTP.deleteMany({ email });
    await User.deleteMany({ email });
    await mongoose.disconnect();
  });

  it("sendEmail fails fast with a clear reason when SMTP is not configured", async () => {
    await assert.rejects(
      sendEmail({ to: "x@test.com", subject: "s", html: "<p>h</p>" }),
      (err) => err.code === "EMAIL_NOT_CONFIGURED" && /SMTP_USER/.test(err.message)
    );
  });

  it("development: prints the code in the terminal, tells the app, never returns the code", async () => {
    process.env.NODE_ENV = "development";
    logs = [];
    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email });
    process.env.NODE_ENV = "test";
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.emailDelivered, false);
    assert.match(res.body.message, /backend terminal/);
    assert.ok(!/\b\d{6}\b/.test(JSON.stringify(res.body)), "code must not be in the response");

    const line = logs.find((l) => l.includes("[AUTH RESET CODE] Code:"));
    assert.ok(line, "code printed in the terminal");
    const code = /(\d{6})/.exec(line)[1];

    const reset = await request(app).post("/api/v1/auth/reset-password")
      .send({ email, otp: code, password: "NewPassword#456", confirmPassword: "NewPassword#456" });
    assert.strictEqual(reset.status, 200, JSON.stringify(reset.body));
    const login = await request(app).post("/api/v1/auth/login").send({ email, password: "NewPassword#456" });
    assert.strictEqual(login.status, 200);
  });

  // Regression: a developer whose backend used its own empty database (docker compose)
  // asked for a reset code for an account that only exists in the shared database, was
  // told "code sent" and then "Verification code has expired or does not exist" forever.
  it("development: an email with no account in this database is told so, and no code is stored", async () => {
    const ghost = `no_account_${Date.now()}@test.com`;
    process.env.NODE_ENV = "development";
    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: ghost });
    process.env.NODE_ENV = "test";
    assert.strictEqual(res.status, 404, JSON.stringify(res.body));
    assert.strictEqual(res.body.success, false);
    assert.strictEqual(res.body.accountFound, false);
    assert.match(res.body.message, /No account with this email/);
    assert.strictEqual(await OTP.countDocuments({ email: ghost }), 0);
  });

  it("outside development: an unknown email still gets the generic reply", async () => {
    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: `no_account_prod_${Date.now()}@test.com` });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.accountFound, undefined);
    assert.match(res.body.message, /If an account with that email exists/);
  });

  it("a code past its 10 minutes is refused even before the database removes it", async () => {
    await OTP.deleteMany({ email });
    await OTP.create({
      email,
      otpHash: await require("bcryptjs").hash("246810", 4),
      purpose: "password_reset",
      expiresAt: new Date(Date.now() + 60 * 1000),
    });
    const fresh = await request(app).post("/api/v1/auth/verify-otp").send({ email, otp: "246810" });
    assert.strictEqual(fresh.status, 200, JSON.stringify(fresh.body));

    await OTP.collection.updateMany({ email }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const stale = await request(app).post("/api/v1/auth/verify-otp").send({ email, otp: "246810" });
    assert.strictEqual(stale.status, 400);
    assert.match(stale.body.message, /expired or does not exist/);
    const reset = await request(app).post("/api/v1/auth/reset-password")
      .send({ email, otp: "246810", password: "AnotherPass#789", confirmPassword: "AnotherPass#789" });
    assert.strictEqual(reset.status, 400);
    assert.match(reset.body.message, /expired or does not exist/);
  });

  it("outside development: same generic reply, nothing printed", async () => {
    logs = [];
    const res = await request(app).post("/api/v1/auth/forgot-password").send({ email });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.emailDelivered, undefined);
    assert.match(res.body.message, /If an account with that email exists/);
    assert.ok(!logs.some((l) => l.includes("[AUTH RESET CODE]")));
  });
});
