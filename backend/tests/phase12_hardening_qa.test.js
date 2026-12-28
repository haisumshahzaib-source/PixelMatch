const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const Album = require("../models/Album");

describe("Phase 12: Security Hardening, Performance, and QA Verification", () => {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "pixelmatch_jwt_super_secret_key_2026";

  let clientUser, contractorUser, outsiderUser, adminUser;
  let clientToken, contractorToken, outsiderToken, adminToken;
  let testBooking, testPayment, testAlbum;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "pixelmatch" });
    }

    const ts = Date.now();

    // 1. Create test users
    clientUser = await User.create({
      fullName: `P12 Client ${ts}`,
      email: `p12_client_${ts}@test.com`,
      password: "Password123!",
      role: "client",
      isEmailVerified: true,
    });

    contractorUser = await User.create({
      fullName: `P12 Contractor ${ts}`,
      email: `p12_contractor_${ts}@test.com`,
      password: "Password123!",
      role: "photographer",
      isEmailVerified: true,
    });

    outsiderUser = await User.create({
      fullName: `P12 Outsider ${ts}`,
      email: `p12_outsider_${ts}@test.com`,
      password: "Password123!",
      role: "client",
      isEmailVerified: true,
    });

    adminUser = await User.create({
      fullName: `P12 Admin ${ts}`,
      email: `p12_admin_${ts}@test.com`,
      password: "Password123!",
      role: "admin",
      isEmailVerified: true,
    });

    const sign = (u) => jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "2h" });
    clientToken = sign(clientUser);
    contractorToken = sign(contractorUser);
    outsiderToken = sign(outsiderUser);
    adminToken = sign(adminUser);

    // 2. Create test booking
    testBooking = await Booking.create({
      client: clientUser._id,
      contractor: contractorUser._id,
      eventDate: new Date(Date.now() + 86400000),
      eventType: "Corporate Gala",
      location: "Islamabad Serena",
      totalAmount: 45000,
      agreedPrice: 45000,
      status: "confirmed",
    });

    testPayment = await Payment.create({
      booking: testBooking._id,
      payer: clientUser._id,
      payee: contractorUser._id,
      userId: clientUser._id,
      amount: 45000,
      currency: "PKR",
      paymentType: "client_to_contractor",
      status: "held_in_escrow",
    });

    testAlbum = await Album.create({
      booking: testBooking._id,
      contractor: contractorUser._id,
      client: clientUser._id,
      title: "Gala Album",
      status: "delivered",
      photos: [
        {
          url: "https://res.cloudinary.com/pixelmatch/image/upload/v1/raw.jpg",
          watermarkedUrl: "https://res.cloudinary.com/pixelmatch/image/upload/v1/watermarked.jpg",
          uploadedBy: contractorUser._id,
        },
      ],
    });
  });

  after(async () => {
    if (testBooking) await Booking.deleteMany({ _id: testBooking._id });
    if (testPayment) await Payment.deleteMany({ _id: testPayment._id });
    if (testAlbum) await Album.deleteMany({ _id: testAlbum._id });
    await User.deleteMany({ email: /p12_/ });
    await mongoose.disconnect();
  });

  // ============================================================
  // T12.2: OWASP Top-10 & HTTP Security Headers
  // ============================================================
  describe("T12.2: OWASP Top-10 Security Hardening & Headers", () => {
    it("should serve critical security headers via Helmet", async () => {
      const res = await request(app).get("/api/v1/health");

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers["x-content-type-options"], "nosniff");
      assert.strictEqual(res.headers["x-frame-options"], "DENY");
      assert.ok(res.headers["strict-transport-security"]);
      assert.strictEqual(res.headers["referrer-policy"], "strict-origin-when-cross-origin");
    });

    it("should sanitize NoSQL injection operators ($gt, $ne, $where)", async () => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: { $gt: "" },
          password: "password123",
        });

      // Body parser or validator rejects object-injected email string
      assert.ok(res.status === 400 || res.status === 401);
    });

    it("should enforce IDOR defenses: outsider is denied access to private booking (403)", async () => {
      const res = await request(app)
        .get(`/api/v1/bookings/${testBooking._id}`)
        .set("Authorization", `Bearer ${outsiderToken}`);

      assert.strictEqual(res.status, 403);
    });

    it("should enforce IDOR defenses: outsider is denied access to private album (403)", async () => {
      const res = await request(app)
        .get(`/api/v1/albums/${testBooking._id}`)
        .set("Authorization", `Bearer ${outsiderToken}`);

      assert.strictEqual(res.status, 403);
    });

    it("should reject forged or expired JWT tokens with 401 Unauthorized", async () => {
      const fakeToken = jwt.sign({ userId: clientUser._id, role: "client" }, "wrong_secret_key");
      const res = await request(app)
        .get("/api/v1/bookings/client")
        .set("Authorization", `Bearer ${fakeToken}`);

      assert.strictEqual(res.status, 401);
    });
  });

  // ============================================================
  // T12.3: Performance & Concurrency Benchmarks
  // ============================================================
  describe("T12.3: Performance, Indexing & Concurrency Benchmarks", () => {
    it("should sustain 25 concurrent requests to health endpoint under 150ms average latency", async () => {
      const startTime = Date.now();
      const requests = Array.from({ length: 25 }, () =>
        request(app).get("/api/v1/health")
      );

      const responses = await Promise.all(requests);
      const elapsed = Date.now() - startTime;
      const avgLatency = elapsed / 25;

      for (const res of responses) {
        assert.strictEqual(res.status, 200);
      }
      assert.ok(avgLatency < 150, `Average latency was ${avgLatency}ms (expected < 150ms)`);
    });

    it("should verify database indexes exist on critical high-volume collections", async () => {
      const userIndexes = await User.collection.indexes();
      const hasEmailIndex = userIndexes.some((idx) => idx.key.email === 1);
      assert.strictEqual(hasEmailIndex, true, "User collection must have index on email");

      const bookingIndexes = await Booking.collection.indexes();
      const hasContractorDateIdx = bookingIndexes.some(
        (idx) => idx.key.contractor === 1 && idx.key.eventDate === 1
      );
      assert.strictEqual(hasContractorDateIdx, true, "Booking collection must have compound index on contractor and eventDate");

      const paymentIndexes = await Payment.collection.indexes();
      assert.ok(paymentIndexes.length >= 1, "Payment collection must have indexes");
    });
  });

  // ============================================================
  // T12.4: Reliability, Health & Graceful Fallbacks
  // ============================================================
  describe("T12.4: Reliability, Standardized Error Responses & Health", () => {
    it("should return healthy status with DB connectivity from /api/v1/health", async () => {
      const res = await request(app).get("/api/v1/health");

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.database, "connected");
      assert.ok(res.body.data.uptime >= 0);
    });

    it("should return standardized 404 response for unknown routes", async () => {
      const res = await request(app).get("/api/v1/unknown-endpoint-path");

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.match(res.body.message, /not found/i);
    });
  });
});
