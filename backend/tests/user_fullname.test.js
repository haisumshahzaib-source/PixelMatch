// ============================================================
// PixelMatch - Accounts always have a display name
// Regression: sign-up stored only firstName/lastName, but lists, invites and
// notifications read the stored fullName, so app sign-ups showed no name.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../server");
const User = require("../models/User");
const OTP = require("../models/OTP");
const PhotographerProfile = require("../models/PhotographerProfile");

describe("User fullName is always filled", () => {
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

  it("sign-up stores the full name", async () => {
    const email = `fullname_signup_${ts}@test.com`;
    emails.push(email);
    const sent = await request(app).post("/api/v1/auth/send-otp").send({ email });
    const res = await request(app).post("/api/v1/auth/signup").send({
      fullName: "Ayesha Khan Niazi", email, password: "StrongPass#2026", confirmPassword: "StrongPass#2026", role: "photographer", otp: sent.body.devOtp,
    });
    assert.strictEqual(res.status, 201, JSON.stringify(res.body));
    const stored = await User.findOne({ email }).lean();
    assert.strictEqual(stored.fullName, "Ayesha Khan Niazi");
  });

  it("fills a missing name on save, follows name changes, keeps an explicit one", async () => {
    const email = `fullname_model_${ts}@test.com`;
    emails.push(email);
    const user = await User.create({ firstName: "Kamran", lastName: "Khan", email, password: "StrongPass#2026", role: "client" });
    assert.strictEqual(user.fullName, "Kamran Khan");

    user.lastName = "Yousaf";
    await user.save();
    assert.strictEqual(user.fullName, "Kamran Yousaf");

    user.fullName = "K. Yousaf (Studio)";
    await user.save();
    assert.strictEqual(user.fullName, "K. Yousaf (Studio)");

    // an older account saved without fullName gets it on its next save (e.g. login)
    await User.collection.updateOne({ _id: user._id }, { $unset: { fullName: "" } });
    const reloaded = await User.findById(user._id);
    await reloaded.save();
    assert.strictEqual(reloaded.fullName, "Kamran Yousaf");
  });
});
