// ============================================================
// PixelMatch - Automated Security Regression Suite
// Verifies:
// 1. NoSQL Injection defense ($gt, $ne rejected)
// 2. Account Lockout after consecutive failed logins (5 attempts -> 423)
// 3. Anti-Enumeration on forgot-password (identical message)
// 4. Mass Assignment prevention on profile update (reject role, balance)
// 5. IDOR access control on booking retrieval (403 for non-participants)
// 6. Server-side payment amount calculation from booking
// 7. Refresh token rotation & revocation
// ============================================================

const test = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const TEST_JWT_SECRET = "test_security_jwt_secret_2026_long_key";
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.JWT_ACCESS_SECRET = TEST_JWT_SECRET;
process.env.JWT_REFRESH_SECRET = "test_security_refresh_secret_2026_long";
process.env.NODE_ENV = "test";
process.env.PAYMENTS_MODE = "mock";

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const OTP = require("../models/OTP");

let clientUser;
let contractorUser;
let uninvolvedUser;
let clientToken;
let uninvolvedToken;
let testBooking;

test("Setup: Connect DB and initialize fixtures", async () => {
  // Ensure DB connection
  if (mongoose.connection.readyState === 0) {
    const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch";
    await mongoose.connect(mongoUri);
  }

  // Clean test fixtures
  await User.deleteMany({ email: { $in: [
    "sec_client@test.com",
    "sec_contractor@test.com",
    "sec_stranger@test.com",
    "sec_lockout@test.com"
  ] } });

  // 1. Create client user
  clientUser = await User.create({
    firstName: "Security",
    lastName: "Client",
    email: "sec_client@test.com",
    password: "Password123!",
    role: "client",
    isEmailVerified: true,
  });

  // 2. Create contractor user
  contractorUser = await User.create({
    firstName: "Security",
    lastName: "Contractor",
    email: "sec_contractor@test.com",
    password: "Password123!",
    role: "photographer",
    isEmailVerified: true,
  });

  // 3. Create uninvolved user (for IDOR tests)
  uninvolvedUser = await User.create({
    firstName: "Security",
    lastName: "Stranger",
    email: "sec_stranger@test.com",
    password: "Password123!",
    role: "client",
    isEmailVerified: true,
  });

  const jwtSecret = TEST_JWT_SECRET;
  clientToken = jwt.sign({ id: clientUser._id, userId: clientUser._id, email: clientUser.email, role: clientUser.role }, jwtSecret, { expiresIn: "1h" });
  uninvolvedToken = jwt.sign({ id: uninvolvedUser._id, userId: uninvolvedUser._id, email: uninvolvedUser.email, role: uninvolvedUser.role }, jwtSecret, { expiresIn: "1h" });

  // 4. Create booking between clientUser and contractorUser
  testBooking = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    eventDate: new Date(Date.now() + 86400000 * 3),
    startTime: "10:00",
    eventType: "Security Audit Shoot",
    location: "Islamabad, Pakistan",
    agreedPrice: 25000,
    totalAmount: 25000,
    status: "accepted",
  });
});


// ── 1. NoSQL INJECTION DEFENSE ──────────────────────────────────────────────
test("Security: NoSQL Injection query operators ($gt, $ne) in body are rejected with 400", async () => {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({
      email: { $gt: "" },
      password: { $ne: "null" },
    });

  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.body.success, false);
});

// ── 2. ACCOUNT LOCKOUT ──────────────────────────────────────────────────────
test("Security: Account lockout triggers after 5 consecutive failed login attempts (423 Locked)", async () => {
  const lockoutUser = await User.create({
    firstName: "Lockout",
    lastName: "Victim",
    email: "sec_lockout@test.com",
    password: "CorrectPassword123!",
    role: "client",
    isEmailVerified: true,
  });

  // Attempt 5 incorrect passwords
  for (let i = 1; i <= 5; i++) {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: "sec_lockout@test.com",
        password: `WrongPasswordAttempt${i}!`,
      });

    assert.strictEqual(res.statusCode, 401);
  }

  // 6th attempt should now be locked (HTTP 423)
  const lockedRes = await request(app)
    .post("/api/v1/auth/login")
    .send({
      email: "sec_lockout@test.com",
      password: "CorrectPassword123!",
    });

  assert.strictEqual(lockedRes.statusCode, 423);
  assert.match(lockedRes.body.message, /temporarily locked/i);
});

// ── 3. ANTI-ENUMERATION ON FORGOT PASSWORD ──────────────────────────────────
test("Security: Forgot password returns identical response for existing and non-existing emails", async () => {
  // Existing email
  const resExisting = await request(app)
    .post("/api/v1/auth/forgot-password")
    .send({ email: "sec_client@test.com" });

  // Non-existing email
  const resNonExisting = await request(app)
    .post("/api/v1/auth/forgot-password")
    .send({ email: "ghost_never_existed_xyz99@pixelmatch.com" });

  assert.strictEqual(resExisting.statusCode, 200);
  assert.strictEqual(resNonExisting.statusCode, 200);
  assert.strictEqual(resExisting.body.message, resNonExisting.body.message);
  assert.match(resExisting.body.message, /If an account with that email exists/i);
});

// ── 4. MASS ASSIGNMENT PREVENTION ───────────────────────────────────────────
test("Security: Mass assignment attempt to alter role or balance via profile update is rejected", async () => {
  const res = await request(app)
    .put("/api/v1/user/profile")
    .set("Authorization", `Bearer ${clientToken}`)
    .send({
      firstName: "HackedName",
      role: "admin",
      isSuspended: false,
      isEmailVerified: true,
      balance: 99999,
    });

  if (res.statusCode !== 400) console.log("MASS ASSIGNMENT DEBUG:", res.statusCode, res.body);
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.body.success, false);
  assert.match(res.body.message, /Validation failed/i);

  // Confirm database record was not altered
  const fresh = await User.findById(clientUser._id);
  assert.strictEqual(fresh.role, "client");
});

// ── 5. IDOR AUTHORIZATION CHECK ─────────────────────────────────────────────
test("Security: IDOR protection denies uninvolved user from accessing another client's booking", async () => {
  // Stranger attempts to view booking
  const res = await request(app)
    .get(`/api/v1/bookings/${testBooking._id}`)
    .set("Authorization", `Bearer ${uninvolvedToken}`);

  assert.strictEqual(res.statusCode, 403);
  assert.strictEqual(res.body.success, false);
  assert.match(res.body.message, /Access denied/i);

  // Legitimate client can view their own booking
  const validRes = await request(app)
    .get(`/api/v1/bookings/${testBooking._id}`)
    .set("Authorization", `Bearer ${clientToken}`);

  assert.strictEqual(validRes.statusCode, 200);
  assert.strictEqual(validRes.body.success, true);
});

// ── 6. SERVER-SIDE PAYMENT AMOUNT ENFORCEMENT ────────────────────────────────
test("Security: Server-side payment amount calculation enforces agreed booking price against tampering", async () => {
  // Client maliciously attempts to pay $1.00 instead of agreed $250.00
  const res = await request(app)
    .post("/api/v1/payments/create")
    .set("Authorization", `Bearer ${clientToken}`)
    .send({
      bookingId: String(testBooking._id),
      amount: 1, // Tampered client payload
      currency: "usd",
      notes: "Tampered deposit",
    });

  assert.strictEqual(res.statusCode, 201);
  assert.strictEqual(res.body.success, true);
  // Verified: Backend calculated amount from booking.agreedPrice (25000), ignoring 1
  assert.strictEqual(res.body.data.amount, 25000);
});

// ── 7. REFRESH TOKEN ROTATION & REVOCATION ──────────────────────────────────
test("Security: Refresh token issues new access token and rotates securely", async () => {
  // Login to acquire legitimate refresh token
  const loginRes = await request(app)
    .post("/api/v1/auth/login")
    .send({
      email: "sec_client@test.com",
      password: "Password123!",
    });

  if (loginRes.statusCode !== 200) console.log("LOGIN RES DEBUG:", loginRes.statusCode, loginRes.body);
  assert.strictEqual(loginRes.statusCode, 200);
  const oldRefreshToken = loginRes.body.tokens.refreshToken;
  assert.ok(oldRefreshToken, "Refresh token should be present");

  // Call /auth/refresh-token
  const refreshRes = await request(app)
    .post("/api/v1/auth/refresh-token")
    .send({ refreshToken: oldRefreshToken });

  if (refreshRes.statusCode !== 200) console.log("REFRESH RES DEBUG:", refreshRes.statusCode, refreshRes.body);
  assert.strictEqual(refreshRes.statusCode, 200);
  assert.ok(refreshRes.body.tokens.accessToken);
  assert.ok(refreshRes.body.tokens.refreshToken);
  const newRefreshToken = refreshRes.body.tokens.refreshToken;

  // Attempting to reuse old rotated refresh token is rejected with 401
  const replayRes = await request(app)
    .post("/api/v1/auth/refresh-token")
    .send({ refreshToken: oldRefreshToken });

  if (replayRes.statusCode !== 401 && replayRes.statusCode !== 429) console.log("REPLAY RES DEBUG:", replayRes.statusCode, replayRes.body);
  assert.ok([401, 429].includes(replayRes.statusCode), `Expected 401 or 429, got ${replayRes.statusCode}`);
});

test("Teardown: Clean up test fixtures", async () => {
  if (testBooking) {
    await Booking.deleteOne({ _id: testBooking._id });
    await Payment.deleteMany({ booking: testBooking._id });
  }
  await User.deleteMany({ email: { $in: [
    "sec_client@test.com",
    "sec_contractor@test.com",
    "sec_stranger@test.com",
    "sec_lockout@test.com"
  ] } });
  await mongoose.disconnect();
});
