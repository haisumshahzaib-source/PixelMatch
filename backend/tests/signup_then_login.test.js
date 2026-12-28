// ============================================================
// PixelMatch - Email sign-up keeps the password
// Regression: signup cleared user.password and then saved the user again
// (to store the refresh token), wiping the password from the database, so
// every email sign-up could never log in with its password afterwards.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../server");
const User = require("../models/User");
const OTP = require("../models/OTP");
const PhotographerProfile = require("../models/PhotographerProfile");

describe("Sign up, then log in with the same password", () => {
  const ts = Date.now();
  const emails = [];

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
  });

  after(async () => {
    const users = await User.find({ email: { $in: emails } }).select("_id");
    await PhotographerProfile.deleteMany({ user: { $in: users.map((u) => u._id) } });
    await User.deleteMany({ email: { $in: emails } });
    await OTP.deleteMany({ email: { $in: emails } });
    await mongoose.disconnect();
  });

  for (const role of ["client", "photographer"]) {
    it(`${role}: password survives sign-up`, async () => {
      const email = `signup_login_${role}_${ts}@test.com`;
      emails.push(email);
      const sent = await request(app).post("/api/v1/auth/send-otp").send({ email });
      assert.strictEqual(sent.status, 200);
      assert.ok(sent.body.devOtp, "test env returns the sign-up code");

      const signup = await request(app).post("/api/v1/auth/signup").send({
        fullName: "Signup Login", email, password: "StrongPass#2026", confirmPassword: "StrongPass#2026", role, otp: sent.body.devOtp,
      });
      assert.strictEqual(signup.status, 201, JSON.stringify(signup.body));
      assert.strictEqual(signup.body.data.password, undefined, "password never in the response");

      const stored = await User.findOne({ email }).select("+password");
      assert.ok(stored.password && stored.password.startsWith("$2"), "hashed password stored");

      const login = await request(app).post("/api/v1/auth/login").send({ email, password: "StrongPass#2026" });
      assert.strictEqual(login.status, 200, JSON.stringify(login.body));
    });
  }
});
