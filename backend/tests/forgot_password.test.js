// ============================================================
// PixelMatch - Forgot & Reset Password Regression Suite
// ============================================================

const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
process.env.JWT_SECRET = process.env.JWT_SECRET || "test_forgot_password_jwt_secret_32_chars";
const User = require("../models/User");
const OTP = require("../models/OTP");
const authController = require("../controllers/auth.controller");

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_forgot_pw_test";

const mockRes = () => {
  let statusCode = 200;
  let body = null;
  const res = {
    status(code) { statusCode = code; return this; },
    json(data) { body = data; return this; },
    cookie() { return this; },
    getStatus() { return statusCode; },
    getBody() { return body; }
  };
  return res;
};

test("Setup: Connect DB and create test user", async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(MONGODB_URI);
  }
  await User.deleteMany({ email: "forgot_pw_test@example.com" });
  await OTP.deleteMany({ email: "forgot_pw_test@example.com" });

  await User.create({
    firstName: "Forgot",
    lastName: "User",
    email: "forgot_pw_test@example.com",
    password: "OldPassword123!",
    role: "client",
    isEmailVerified: true
  });
});

test("Forgot Password: Unknown email uses anti-enumeration response", async () => {
  const req = { body: { email: "nonexistent_email_12345@example.com" } };
  const res = mockRes();
  await authController.forgotPasswordToken(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);
  assert.match(res.getBody().message, /If an account with that email exists/i);
});

test("Forgot Password: Valid email generates 6-digit OTP in database", async () => {
  crypto.randomInt = () => 123456;
  const req = { body: { email: "forgot_pw_test@example.com" } };
  const res = mockRes();
  await authController.forgotPasswordToken(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);

  const otpDoc = await OTP.findOne({ email: "forgot_pw_test@example.com", purpose: "password_reset" }).sort({ _id: -1 });
  assert.ok(otpDoc, "OTP document must exist in database");
  assert.ok(otpDoc.otpHash, "OTP must be stored as a hash");
  assert.strictEqual(await bcrypt.compare("123456", otpDoc.otpHash), true, "OTP hash must verify");
});

test("Reset Password: Rejects invalid or wrong OTP with 400", async () => {
  const req = {
    body: {
      email: "forgot_pw_test@example.com",
      otp: "999999",
      password: "BrandNewPassword123!",
      confirmPassword: "BrandNewPassword123!"
    }
  };
  const res = mockRes();
  await authController.resetPassword(req, res);
  assert.strictEqual(res.getStatus(), 400);
  assert.match(res.getBody().message, /Invalid verification code|expired|does not exist/i);
});

test("Reset Password: Rejects password under 8 characters with 400", async () => {
  const req = {
    body: {
      email: "forgot_pw_test@example.com",
      otp: "123456",
      password: "Short1!",
      confirmPassword: "Short1!"
    }
  };
  const res = mockRes();
  await authController.resetPassword(req, res);
  assert.strictEqual(res.getStatus(), 400);
  assert.match(res.getBody().message, /8 characters/i);
});

test("Reset Password: Rejects mismatched confirmPassword with 400", async () => {
  const req = {
    body: {
      email: "forgot_pw_test@example.com",
      otp: "123456",
      password: "BrandNewPassword123!",
      confirmPassword: "DifferentPassword123!"
    }
  };
  const res = mockRes();
  await authController.resetPassword(req, res);
  assert.strictEqual(res.getStatus(), 400);
  assert.match(res.getBody().message, /do not match/i);
});

test("Reset Password: Valid OTP updates user password and marks OTP used", async () => {
  const otpDoc = await OTP.findOne({ email: "forgot_pw_test@example.com", purpose: "password_reset" }).sort({ _id: -1 });
  const req = {
    body: {
      email: "forgot_pw_test@example.com",
      otp: "123456",
      password: "BrandNewPassword123!",
      confirmPassword: "BrandNewPassword123!"
    }
  };
  const res = mockRes();
  await authController.resetPassword(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);

  // Verify user password was hashed and updated
  const updatedUser = await User.findOne({ email: "forgot_pw_test@example.com" }).select("+password");
  const isOldMatch = await bcrypt.compare("OldPassword123!", updatedUser.password);
  const isNewMatch = await bcrypt.compare("BrandNewPassword123!", updatedUser.password);
  assert.strictEqual(isOldMatch, false, "Old password must no longer work");
  assert.strictEqual(isNewMatch, true, "New password must match the hashed password");

  // OTPs are single-use and deleted after successful verification.
  const remainingOtp = await OTP.findById(otpDoc._id);
  assert.strictEqual(remainingOtp, null, "OTP must be deleted after use");
});

test("Reset Password: Used OTP cannot be re-used", async () => {
  const req = {
    body: {
      email: "forgot_pw_test@example.com",
      otp: "123456",
      password: "AnotherNewPassword123!",
      confirmPassword: "AnotherNewPassword123!"
    }
  };
  const res = mockRes();
  await authController.resetPassword(req, res);
  assert.strictEqual(res.getStatus(), 400, "Used OTP must be rejected with 400");
  assert.match(res.getBody().message, /Invalid verification code|expired|does not exist/i);
});

test("Login: User can successfully log in with the new reset password", async () => {
  const req = {
    body: {
      email: "forgot_pw_test@example.com",
      password: "BrandNewPassword123!"
    }
  };
  const res = mockRes();
  await authController.login(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);
  assert.ok(res.getBody().tokens?.accessToken || res.getBody().token);
});

test("Teardown: Clean up test data and disconnect", async () => {
  await User.deleteMany({ email: "forgot_pw_test@example.com" });
  await OTP.deleteMany({ email: "forgot_pw_test@example.com" });
  await mongoose.disconnect();
});
