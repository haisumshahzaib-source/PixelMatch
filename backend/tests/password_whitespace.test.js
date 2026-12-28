// ============================================================
// PixelMatch - Spaces around a password never lock anyone out
// Regression: login and reset trimmed the password but sign-up stored it
// as typed, so a password typed or pasted with a leading/trailing space
// at sign-up could never log in ("Invalid email or password").
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../server");
const User = require("../models/User");
const OTP = require("../models/OTP");

describe("Passwords with surrounding spaces", () => {
  const ts = Date.now();
  const emails = [];

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
  });

  after(async () => {
    await User.deleteMany({ email: { $in: emails } });
    await OTP.deleteMany({ email: { $in: emails } });
    await mongoose.disconnect();
  });

  it("sign-up with a trailing space, then log in with or without it", async () => {
    const email = `pw_space_${ts}@test.com`;
    emails.push(email);
    const sent = await request(app).post("/api/v1/auth/send-otp").send({ email });
    assert.strictEqual(sent.status, 200);
    const signup = await request(app).post("/api/v1/auth/signup").send({
      fullName: "Space Case", email, password: "StrongPass#2026 ", confirmPassword: "StrongPass#2026 ", role: "client", otp: sent.body.devOtp,
    });
    assert.strictEqual(signup.status, 201, JSON.stringify(signup.body));

    for (const password of ["StrongPass#2026", "StrongPass#2026 ", " StrongPass#2026"]) {
      const login = await request(app).post("/api/v1/auth/login").send({ email, password });
      assert.strictEqual(login.status, 200, `login with ${JSON.stringify(password)}: ${JSON.stringify(login.body)}`);
    }
  });

  it("an older account whose stored password has a trailing space can still log in", async () => {
    const email = `pw_space_legacy_${ts}@test.com`;
    emails.push(email);
    // Created the way sign-up used to store it: the space is part of the hash.
    await User.create({ firstName: "Legacy", lastName: "Space", email, password: "LegacyPass#2026 ", role: "client", isVerified: true });

    const login = await request(app).post("/api/v1/auth/login").send({ email, password: "LegacyPass#2026 " });
    assert.strictEqual(login.status, 200, JSON.stringify(login.body));

    const wrong = await request(app).post("/api/v1/auth/login").send({ email, password: "WrongPass#2026" });
    assert.strictEqual(wrong.status, 401, "a wrong password is still rejected");
  });
});
