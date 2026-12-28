const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Review = require("../models/Review");
const Complaint = require("../models/Complaint");
const AuditLog = require("../models/AuditLog");
const PhotographerProfile = require("../models/PhotographerProfile");
const Payment = require("../models/Payment");

describe("Phase 10: Complaints, Admin Moderation, Analytics, and Suspension Effects", () => {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "pixelmatch_jwt_super_secret_key_2026";

  let clientUser, targetPhotographerUser, adminUser, regularUser;
  let clientToken, targetPhotographerToken, adminToken, regularToken;
  let photoProfile;
  let bookingDoc;
  let reviewDoc;
  let complaintDoc;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "pixelmatch" });
    }

    const ts = Date.now();

    // 1. Create test accounts
    adminUser = await User.create({
      fullName: `P10 Admin ${ts}`,
      email: `p10_admin_${ts}@test.com`,
      password: "password123",
      role: "admin",
      isEmailVerified: true,
    });

    clientUser = await User.create({
      fullName: `P10 Client ${ts}`,
      email: `p10_client_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    targetPhotographerUser = await User.create({
      fullName: `P10 Target Shooter ${ts}`,
      email: `p10_shooter_${ts}@test.com`,
      password: "password123",
      role: "photographer",
      isEmailVerified: true,
    });

    regularUser = await User.create({
      fullName: `P10 Regular ${ts}`,
      email: `p10_regular_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    const contractorUser = await User.create({
      fullName: `P10 Contractor ${ts}`,
      email: `p10_contractor_${ts}@test.com`,
      password: "password123",
      role: "photographer",
      activeRole: "contractor",
      isEmailVerified: true,
    });

    // 2. Profile for photographer
    photoProfile = await PhotographerProfile.create({
      user: targetPhotographerUser._id,
      bio: "Top tier event shooter",
      verificationStatus: "VERIFIED",
      averageRating: 1.0,
      totalReviews: 1,
      categories: ["Wedding"],
      basePrice: 20000,
      location: { city: "Lahore", country: "Pakistan" },
      isProfileComplete: true,
    });

    // 3. Issue tokens
    const sign = (u) => jwt.sign({ userId: u._id, role: u.role, activeRole: u.activeRole }, secret, { expiresIn: "2h" });
    adminToken = sign(adminUser);
    clientToken = sign(clientUser);
    targetPhotographerToken = sign(targetPhotographerUser);
    regularToken = sign(regularUser);
    contractorToken = sign(contractorUser);

    // 4. Create booking & review
    bookingDoc = await Booking.create({
      client: clientUser._id,
      contractor: targetPhotographerUser._id,
      eventDate: new Date(Date.now() - 86400000),
      eventType: "Engagement",
      location: "Lahore",
      totalAmount: 30000,
      agreedPrice: 30000,
      status: "completed",
    });

    reviewDoc = await Review.create({
      booking: bookingDoc._id,
      reviewer: clientUser._id,
      target: targetPhotographerUser._id,
      targetType: "photographer",
      rating: 1,
      comment: "Arrived extremely late and refused to cooperate.",
    });

    await Payment.create({
      booking: bookingDoc._id,
      payer: clientUser._id,
      payee: targetPhotographerUser._id,
      userId: clientUser._id,
      amount: 30000,
      currency: "PKR",
      paymentType: "client_to_contractor",
      status: "released",
    });
  });

  after(async () => {
    if (bookingDoc) await Booking.deleteMany({ _id: bookingDoc._id });
    if (reviewDoc) await Review.deleteMany({ _id: reviewDoc._id });
    if (complaintDoc) await Complaint.deleteMany({ _id: complaintDoc._id });
    await User.deleteMany({ email: /p10_/ });
    await PhotographerProfile.deleteMany({ _id: photoProfile?._id });
    await Payment.deleteMany({ booking: bookingDoc?._id });
    await AuditLog.deleteMany({ actorId: adminUser?._id });
    await mongoose.disconnect();
  });

  // ============================================================
  // T10.1: Complaints Workflow & Evidence Handling
  // ============================================================
  describe("T10.1: Complaints Submission, Evidence & Admin Actions", () => {
    it("should allow a client to submit a complaint ticket with evidence attachments", async () => {
      const res = await request(app)
        .post("/api/v1/complaints")
        .set("Authorization", `Bearer ${clientToken}`)
        .send({
          targetUser: targetPhotographerUser._id,
          booking: bookingDoc._id,
          category: "MISCONDUCT",
          subject: "No-show and unprofessional conduct",
          description: "Photographer arrived 3 hours late and damaged equipment.",
          evidence: [
            {
              url: "https://res.cloudinary.com/pixelmatch/image/upload/v1/complaints/evidence_chat_1.jpg",
              fileName: "chat_screenshot.jpg",
              fileSize: 204800,
            },
          ],
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.evidence.length, 1);
      assert.strictEqual(res.body.data.category, "MISCONDUCT");
      complaintDoc = res.body.data;
    });

    it("should allow admin to filter complaints by status and category", async () => {
      const res = await request(app)
        .get("/api/v1/complaints/admin/all?category=MISCONDUCT")
        .set("Authorization", `Bearer ${adminToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      const found = res.body.data.some((c) => String(c._id) === String(complaintDoc._id));
      assert.strictEqual(found, true);
    });

    it("should allow admin to take ACCOUNT_WARNED action against the reported user", async () => {
      const res = await request(app)
        .patch(`/api/v1/complaints/admin/${complaintDoc._id}/resolve`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          status: "under_review",
          adminActionTaken: "ACCOUNT_WARNED",
          adminNotes: "First warning issued via in-app notification.",
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.adminActionTaken, "ACCOUNT_WARNED");
    });

    it("should allow admin to resolve complaint with REMOVE_REVIEW action and recalculate target ratings", async () => {
      const res = await request(app)
        .patch(`/api/v1/complaints/admin/${complaintDoc._id}/resolve`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          status: "resolved",
          adminActionTaken: "REMOVE_REVIEW",
          reviewId: reviewDoc._id,
          resolutionNotes: "Dispute settled; defamatory review removed after investigation.",
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.status, "resolved");

      // Verify review was deleted
      const checkRev = await Review.findById(reviewDoc._id);
      assert.strictEqual(checkRev, null);

      // Verify photographer rating recomputed
      const prof = await PhotographerProfile.findOne({ user: targetPhotographerUser._id });
      assert.strictEqual(prof.totalReviews, 0);
      assert.strictEqual(prof.averageRating, 0);
    });
  });

  // ============================================================
  // T10.2: Admin Console & Audit Logging
  // ============================================================
  describe("T10.2: Admin Console Protection & Audit Logging", () => {
    it("should reject non-admin access to admin endpoints with 403 Forbidden", async () => {
      const endpoints = [
        "/api/v1/admin/dashboard-stats",
        "/api/v1/admin/analytics",
        "/api/v1/admin/analytics/export",
        "/api/v1/admin/users",
      ];

      for (const ep of endpoints) {
        const res = await request(app)
          .get(ep)
          .set("Authorization", `Bearer ${regularToken}`);
        assert.strictEqual(res.status, 403, `Expected 403 on ${ep}`);
      }
    });

    it("should record AuditLog entries for administrative actions", async () => {
      // Toggle block on regular user
      const blockRes = await request(app)
        .patch(`/api/v1/admin/users/${regularUser._id}/block`)
        .set("Authorization", `Bearer ${adminToken}`);

      assert.strictEqual(blockRes.status, 200);

      // Verify AuditLog record was written
      const auditEntry = await AuditLog.findOne({
        entityId: regularUser._id,
        action: "ADMIN_BLOCK_USER",
      });
      assert.ok(auditEntry);
      assert.strictEqual(String(auditEntry.actorId), String(adminUser._id));
    });
  });

  // ============================================================
  // T10.3: Analytics (FR-16) & CSV Export
  // ============================================================
  describe("T10.3: Real Platform Analytics Aggregations and CSV Export", () => {
    it("should return accurate platform analytics matching real database counts", async () => {
      const res = await request(app)
        .get("/api/v1/admin/analytics")
        .set("Authorization", `Bearer ${adminToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);

      const dbUsersCount = await User.countDocuments();
      assert.strictEqual(res.body.data.users.totalUsers, dbUsersCount);

      const dbBookingsCount = await Booking.countDocuments();
      assert.strictEqual(res.body.data.bookings.totalBookings, dbBookingsCount);

      assert.ok(res.body.data.financials);
      assert.ok(res.body.data.photographers);
      assert.ok(Array.isArray(res.body.data.monthlyPayments));
    });

    it("should export analytics CSV report for summary, users, bookings, and revenue", async () => {
      const types = ["summary", "users", "bookings", "revenue"];

      for (const t of types) {
        const res = await request(app)
          .get(`/api/v1/admin/analytics/export?type=${t}`)
          .set("Authorization", `Bearer ${adminToken}`);

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.headers["content-type"], "text/csv; charset=utf-8");
        assert.ok(res.text.includes("\n"), "Expected non-empty CSV lines");
      }
    });
  });

  // ============================================================
  // T10.4: User Suspension Effects
  // ============================================================
  describe("T10.4: User Suspension and Search Visibility Effects", () => {
    it("should allow admin to suspend a photographer user account", async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/users/${targetPhotographerUser._id}/suspend`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          isSuspended: true,
          reason: "Repeated contract violations and customer complaints",
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.isSuspended, true);

      const checkUser = await User.findById(targetPhotographerUser._id);
      assert.strictEqual(checkUser.isSuspended, true);
    });

    it("should prevent suspended user from logging in with 403 Forbidden", async () => {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: targetPhotographerUser.email,
          password: "password123",
        });

      assert.strictEqual(res.status, 403);
      assert.match(res.body.message, /account is suspended/i);
    });

    it("should hide suspended photographer from marketplace search results", async () => {
      const res = await request(app).get("/api/v1/photographers");

      assert.strictEqual(res.status, 200);
      const found = (res.body.data || []).some(
        (p) => String(p.user?._id) === String(targetPhotographerUser._id)
      );
      assert.strictEqual(found, false, "Suspended photographer should be hidden from search results");
    });

    it("should hide suspended photographer from freelancer search", async () => {
      const res = await request(app)
        .get("/api/v1/freelancers/search")
        .set("Authorization", `Bearer ${contractorToken}`);

      assert.strictEqual(res.status, 200);
      const found = (res.body.data || []).some(
        (f) => String(f.user?._id) === String(targetPhotographerUser._id)
      );
      assert.strictEqual(found, false, "Suspended photographer should be hidden from freelancer search");
    });

    it("should allow admin to unsuspend the user account and restore login access", async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/users/${targetPhotographerUser._id}/suspend`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ isSuspended: false });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.isSuspended, false);

      // Verify login works again
      const loginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: targetPhotographerUser.email,
          password: "password123",
        });

      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginRes.body.success, true);
    });
  });
});
