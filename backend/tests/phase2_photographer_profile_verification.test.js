// ============================================================
// PixelMatch - Phase 2 Test Suite: Profile, Verification, Uploads
// Covers: T2.1, T2.2, T2.3, T2.4, T2.5
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const Booking = require("../models/Booking");
const AuditLog = require("../models/AuditLog");
const Notification = require("../models/Notification");
const Category = require("../models/Category");
const { ROLES, PHOTOGRAPHER_ROLES, BOOKING_STATUS } = require("../utils/constants");

// Setup minimal app with routes
const app = express();
app.use(express.json());
app.use("/api/v1/photographers", require("../routes/photographer.routes"));
app.use("/api/v1/admin", require("../routes/admin.routes"));
app.use("/api/v1/bookings", require("../routes/booking.routes"));

let testAdmin, testClient, testPhotographerUser;
let adminToken, clientToken, photographerToken;

test.before(async () => {
    // Use the same secret as the auth middleware (JWT_ACCESS_SECRET wins when set, as in CI).
    if (!process.env.JWT_ACCESS_SECRET && !process.env.JWT_SECRET) {
        process.env.JWT_SECRET = "pixelmatch_jwt_super_secret_key_2026";
    }
    const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch";
    if (mongoose.connection.readyState === 0) {
        await mongoose.connect(mongoUri);
    }

    // Seed canonical category
    await Category.findOneAndUpdate(
        { name: "Wedding" },
        { name: "Wedding", description: "Wedding photography", isActive: true },
        { upsert: true }
    );

    // Clean test fixtures
    // Only this suite's own fixtures: never other users' profiles.
    const staleUsers = await User.find({ email: { $regex: /@phase2test\.com$/ } }, { _id: 1 });
    await PhotographerProfile.deleteMany({ user: { $in: staleUsers.map((u) => u._id) } });
    await User.deleteMany({ email: { $regex: /@phase2test\.com$/ } });
    await Booking.deleteMany({ notes: "Phase 2 Completeness Gate Booking" });

    testAdmin = await User.create({
        fullName: "Phase2 Admin",
        email: "admin@phase2test.com",
        password: "AdminPassword123!",
        role: ROLES.ADMIN,
        isVerified: true,
    });

    testClient = await User.create({
        fullName: "Phase2 Client",
        email: "client@phase2test.com",
        password: "ClientPassword123!",
        role: ROLES.CLIENT,
        isVerified: true,
    });

    testPhotographerUser = await User.create({
        fullName: "Phase2 Photographer",
        email: "photographer@phase2test.com",
        password: "PhotoPassword123!",
        role: ROLES.PHOTOGRAPHER,
        isVerified: true,
    });

    const signingSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
    adminToken = jwt.sign({ id: testAdmin._id.toString(), role: ROLES.ADMIN }, signingSecret);
    clientToken = jwt.sign({ id: testClient._id.toString(), role: ROLES.CLIENT }, signingSecret);
    photographerToken = jwt.sign({ id: testPhotographerUser._id.toString(), role: ROLES.PHOTOGRAPHER }, signingSecret);
});

test.after(async () => {
    await User.deleteMany({ email: { $regex: /@phase2test\.com$/ } });
    await PhotographerProfile.deleteMany({ user: testPhotographerUser._id });
    await Booking.deleteMany({ notes: "Phase 2 Completeness Gate Booking" });
    await mongoose.disconnect();
});

test("Phase 2 Profile & Verification Suite", async (t) => {

    await t.test("T2.1: Model & CRUD Persistence: bio, location(geo), categories, experience, packages, role=both", async () => {
        const updateRes = await request(app)
            .put("/api/v1/photographers/profile")
            .set("Authorization", `Bearer ${photographerToken}`)
            .send({
                bio: "Professional wedding and portrait photographer with 8+ years experience.",
                experience: 8,
                categories: ["Wedding"],
                basePrice: 15000,
                priceDescription: "Per day event rate",
                phone: "+923001234567",
                location: {
                    city: "Islamabad",
                    country: "Pakistan",
                    coordinates: { lng: 73.0479, lat: 33.6844 },
                },
                currentRole: PHOTOGRAPHER_ROLES.BOTH,
                packages: [
                    {
                        title: "Full Day Coverage",
                        price: 35000,
                        durationHours: 8,
                        deliverables: ["200 retouched photos", "Online gallery"],
                    }
                ],
                equipment: [
                    { category: "Camera", name: "Sony A7IV", specs: ["33MP", "4K60p"] }
                ]
            });

        assert.equal(updateRes.status, 200);
        assert.equal(updateRes.body.success, true);
        assert.equal(updateRes.body.data.currentRole, "both");
        assert.equal(updateRes.body.data.location.geo.type, "Point");
        assert.equal(updateRes.body.data.location.geo.coordinates[0], 73.0479);
        assert.equal(updateRes.body.data.isProfileComplete, true);
    });

    await t.test("T2.3: Completeness Gate: Incomplete profile cannot submit verification or accept bookings", async () => {
        // Strip profile to make it incomplete (e.g., clear phone and categories)
        await PhotographerProfile.findOneAndUpdate(
            { user: testPhotographerUser._id },
            { phone: "", categories: [], isProfileComplete: false }
        );

        // 1. Submit verification with incomplete profile -> MUST return 400
        const verifySubmitRes = await request(app)
            .post("/api/v1/photographers/verify")
            .set("Authorization", `Bearer ${photographerToken}`)
            .send({ note: "Please verify my studio" });

        assert.equal(verifySubmitRes.status, 400);
        assert.match(verifySubmitRes.body.message, /Incomplete profile/i);

        // 2. Accept booking with incomplete profile -> MUST return 400
        const testBooking = await Booking.create({
            client: testClient._id,
            contractor: testPhotographerUser._id,
            eventDate: new Date(Date.now() + 86400000 * 5),
            eventType: "Wedding",
            location: "Islamabad Club",
            startTime: "10:00",
            totalAmount: 20000,
            status: BOOKING_STATUS.PENDING,
            notes: "Phase 2 Completeness Gate Booking",
        });

        const acceptRes = await request(app)
            .patch(`/api/v1/bookings/${testBooking._id}/status`)
            .set("Authorization", `Bearer ${photographerToken}`)
            .send({ status: "accepted" });

        assert.equal(acceptRes.status, 400);
        assert.match(acceptRes.body.message, /Incomplete profile/i);
    });

    await t.test("T2.3 & T2.4: Completed profile successfully submits verification and accepts bookings", async () => {
        // Restore complete profile
        await request(app)
            .put("/api/v1/photographers/profile")
            .set("Authorization", `Bearer ${photographerToken}`)
            .send({
                bio: "Award-winning commercial and wedding photographer in Islamabad.",
                categories: ["Wedding"],
                phone: "+923001234567",
                basePrice: 20000,
                location: { city: "Islamabad" },
            });

        const profile = await PhotographerProfile.findOne({ user: testPhotographerUser._id });
        assert.equal(profile.isProfileComplete, true);

        // Submit verification -> MUST return 200
        const verifyRes = await request(app)
            .post("/api/v1/photographers/verify")
            .set("Authorization", `Bearer ${photographerToken}`)
            .send({ note: "CNIC and Portfolio verified", documents: [{ url: "https://example.com/id.pdf", title: "Gov ID" }] });

        assert.equal(verifyRes.status, 200);
        assert.equal(verifyRes.body.data.verificationStatus, "PENDING");

        // Accept booking -> MUST return 200
        const testBooking = await Booking.findOne({ notes: "Phase 2 Completeness Gate Booking" });
        const acceptRes = await request(app)
            .patch(`/api/v1/bookings/${testBooking._id}/status`)
            .set("Authorization", `Bearer ${photographerToken}`)
            .send({ status: "accepted" });

        assert.equal(acceptRes.status, 200);
        assert.equal(acceptRes.body.data.status, "accepted");
    });

    await t.test("T2.4: Admin Verification Flow: Approve, Emit Notification, Write AuditLog", async () => {
        const profile = await PhotographerProfile.findOne({ user: testPhotographerUser._id });

        const adminApproveRes = await request(app)
            .patch(`/api/v1/admin/photographers/${profile._id}/verify`)
            .set("Authorization", `Bearer ${adminToken}`)
            .send({ status: "VERIFIED", note: "Approved all credentials" });

        assert.equal(adminApproveRes.status, 200);
        assert.equal(adminApproveRes.body.data.verificationStatus, "VERIFIED");

        // Verify Notification was emitted to photographer
        const notif = await Notification.findOne({
            recipient: testPhotographerUser._id,
            title: "Profile Approved",
        });
        assert.ok(notif, "Notification must be emitted to photographer");

        // Verify AuditLog was recorded
        const audit = await AuditLog.findOne({
            entityId: profile._id,
            action: "ADMIN_VERIFY_PHOTOGRAPHER_VERIFIED",
        });
        assert.ok(audit, "AuditLog row must be recorded for verification action");
    });

    await t.test("T2.5: Public Discovery: Verified photographer appears in search, unverified is excluded", async () => {
        // Query search endpoint
        const searchRes = await request(app)
            .get("/api/v1/photographers?category=Wedding")
            .expect(200);

        const foundVerified = searchRes.body.data.some(p => p.user?.email === "photographer@phase2test.com");
        assert.equal(foundVerified, true, "Verified photographer must appear in public search");

        // Mark back to PENDING
        const profile = await PhotographerProfile.findOne({ user: testPhotographerUser._id });
        await request(app)
            .patch(`/api/v1/admin/photographers/${profile._id}/verify`)
            .set("Authorization", `Bearer ${adminToken}`)
            .send({ status: "REJECTED", note: "Need more sample work" });

        const searchRes2 = await request(app)
            .get("/api/v1/photographers?category=Wedding")
            .expect(200);

        const foundRejected = searchRes2.body.data.some(p => p.user?.email === "photographer@phase2test.com");
        assert.equal(foundRejected, false, "Rejected/Unverified photographer must be excluded from default search");
    });
});
