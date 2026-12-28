const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Album = require("../models/Album");
const Payment = require("../models/Payment");
const Review = require("../models/Review");
const Testimonial = require("../models/Testimonial");
const Print = require("../models/Print");
const PhotographerProfile = require("../models/PhotographerProfile");

describe("Phase 9: Albums, Watermark Gating, Reviews, Testimonials, and Print Store", () => {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "pixelmatch_jwt_super_secret_key_2026";

  let clientUser, contractorUser, freelancerUser, outsiderUser, adminUser;
  let clientToken, contractorToken, freelancerToken, outsiderToken, adminToken;
  let contractorProfile, freelancerProfile;
  let bookingDoc;
  let testPhotoId;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "pixelmatch" });
    }

    const ts = Date.now();

    // 1. Create test users
    clientUser = await User.create({
      fullName: `P9 Client ${ts}`,
      email: `p9_client_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    contractorUser = await User.create({
      fullName: `P9 Contractor ${ts}`,
      email: `p9_contractor_${ts}@test.com`,
      password: "password123",
      role: "photographer",
      isEmailVerified: true,
    });

    freelancerUser = await User.create({
      fullName: `P9 Freelancer ${ts}`,
      email: `p9_freelancer_${ts}@test.com`,
      password: "password123",
      role: "photographer",
      activeRole: "freelancer",
      isEmailVerified: true,
    });

    outsiderUser = await User.create({
      fullName: `P9 Outsider ${ts}`,
      email: `p9_outsider_${ts}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });

    adminUser = await User.create({
      fullName: `P9 Admin ${ts}`,
      email: `p9_admin_${ts}@test.com`,
      password: "password123",
      role: "admin",
      isEmailVerified: true,
    });

    // 2. Create profiles
    contractorProfile = await PhotographerProfile.create({
      user: contractorUser._id,
      bio: "Contractor Studio",
      averageRating: 0,
      totalReviews: 0,
      isProfileComplete: true,
    });

    freelancerProfile = await PhotographerProfile.create({
      user: freelancerUser._id,
      bio: "Freelance Shooter",
      averageRating: 0,
      totalReviews: 0,
      isProfileComplete: true,
    });

    // 3. Issue JWT tokens
    const sign = (user) => jwt.sign({ userId: user._id, role: user.role, activeRole: user.activeRole }, secret, { expiresIn: "2h" });
    clientToken = sign(clientUser);
    contractorToken = sign(contractorUser);
    freelancerToken = sign(freelancerUser);
    outsiderToken = sign(outsiderUser);
    adminToken = sign(adminUser);

    // 4. Create confirmed booking with contractor & assigned freelancer
    bookingDoc = await Booking.create({
      client: clientUser._id,
      contractor: contractorUser._id,
      freelancers: [freelancerUser._id],
      eventDate: new Date(Date.now() + 86400000),
      eventType: "Wedding Reception",
      location: "Lahore Pearl Continental",
      duration: 4,
      startTime: "18:00",
      totalAmount: 50000,
      agreedPrice: 50000,
      status: "confirmed",
    });
  });

  after(async () => {
    if (bookingDoc) {
      await Booking.deleteMany({ _id: bookingDoc._id });
      await Album.deleteMany({ booking: bookingDoc._id });
      await Payment.deleteMany({ booking: bookingDoc._id });
      await Review.deleteMany({ booking: bookingDoc._id });
    }
    await User.deleteMany({ email: /p9_/ });
    await PhotographerProfile.deleteMany({ _id: { $in: [contractorProfile?._id, freelancerProfile?._id] } });
    await Testimonial.deleteMany({ content: /P9 Testimonial/ });
    await Print.deleteMany({ title: /P9 Print/ });
    await mongoose.disconnect();
  });

  // ============================================================
  // T9.1 & T9.2: Album Delivery & Watermark Gating
  // ============================================================
  describe("T9.1 & T9.2: Albums and Watermark Gating", () => {
    it("should reject photo uploads from an outsider client with 403", async () => {
      const res = await request(app)
        .post(`/api/v1/albums/${bookingDoc._id}/photos`)
        .set("Authorization", `Bearer ${outsiderToken}`)
        .send({
          photos: [
            { url: "https://res.cloudinary.com/pixelmatch/image/upload/v1/sample.jpg" }
          ]
        });

      assert.strictEqual(res.status, 403);
    });

    it("should allow contractor to upload photos into a draft album without delivering the booking yet", async () => {
      const res = await request(app)
        .post(`/api/v1/albums/${bookingDoc._id}/photos`)
        .set("Authorization", `Bearer ${contractorToken}`)
        .send({
          title: "Wedding Reception Final Cut",
          photos: [
            {
              url: "https://res.cloudinary.com/pixelmatch/image/upload/v1/raw_original_1.jpg",
              title: "Couple Portrait",
              fileSize: 10485760
            },
            {
              url: "https://res.cloudinary.com/pixelmatch/image/upload/v1/raw_original_2.jpg",
              title: "Stage Entrance",
              fileSize: 8388608
            },
            // Delivery requires at least 20 photos.
            ...Array.from({ length: 18 }, (_, i) => ({
              url: `https://res.cloudinary.com/pixelmatch/image/upload/v1/raw_extra_${i}.jpg`,
              title: `Extra ${i}`,
            }))
          ]
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.photos.length, 20);

      testPhotoId = res.body.data.photos[0]._id;

      // Uploading alone no longer delivers: the client sees nothing yet
      const updatedBooking = await Booking.findById(bookingDoc._id);
      assert.strictEqual(updatedBooking.status, "confirmed");
      const clientView = await request(app)
        .get(`/api/v1/albums/${bookingDoc._id}`)
        .set("Authorization", `Bearer ${clientToken}`);
      assert.strictEqual(clientView.status, 404);
    });

    it("should allow assigned team freelancer to contribute photos to the album", async () => {
      const res = await request(app)
        .post(`/api/v1/albums/${bookingDoc._id}/photos`)
        .set("Authorization", `Bearer ${freelancerToken}`)
        .send({
          photos: [
            {
              url: "https://res.cloudinary.com/pixelmatch/image/upload/v1/raw_freelancer_3.jpg",
              title: "Candid Guests",
              fileSize: 5242880
            }
          ]
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.data.photos.length, 21);
    });

    it("should let the contractor categorise and send the album, transitioning booking to delivered", async () => {
      const album = await request(app)
        .get(`/api/v1/albums/${bookingDoc._id}`)
        .set("Authorization", `Bearer ${contractorToken}`);
      const order = await request(app)
        .put(`/api/v1/albums/${bookingDoc._id}/order`)
        .set("Authorization", `Bearer ${contractorToken}`)
        .send({ photos: album.body.data.photos.map((p) => ({ photoId: p._id, category: "solo_half" })) });
      assert.strictEqual(order.status, 200);

      const res = await request(app)
        .post(`/api/v1/albums/${bookingDoc._id}/deliver`)
        .set("Authorization", `Bearer ${contractorToken}`);
      assert.strictEqual(res.status, 200);

      const updatedBooking = await Booking.findById(bookingDoc._id);
      assert.strictEqual(updatedBooking.status, "delivered");
    });

    it("should gate watermarks for unpaid client: returns watermarked preview URLs and locks download", async () => {
      const res = await request(app)
        .get(`/api/v1/albums/${bookingDoc._id}`)
        .set("Authorization", `Bearer ${clientToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.watermarkGated, true);
      assert.strictEqual(res.body.data.downloadUnlocked, false);

      // Verify that full-res original URLs were redacted to watermarked versions
      const firstPhoto = res.body.data.photos[0];
      assert.ok(
        firstPhoto.url.includes("watermark"),
        `Expected photo URL to contain watermark transformation, got: ${firstPhoto.url}`
      );
    });

    it("should deny full-resolution album download to unpaid client with 403", async () => {
      const res = await request(app)
        .get(`/api/v1/albums/${bookingDoc._id}/download`)
        .set("Authorization", `Bearer ${clientToken}`);

      assert.strictEqual(res.status, 403);
      assert.match(res.body.message, /locked until full payment/i);
    });

    it("should allow contractor to view album with full resolution and download unlocked", async () => {
      const res = await request(app)
        .get(`/api/v1/albums/${bookingDoc._id}`)
        .set("Authorization", `Bearer ${contractorToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.watermarkGated, false);
      assert.strictEqual(res.body.data.downloadUnlocked, true);
      assert.strictEqual(res.body.data.photos[0].url, "https://res.cloudinary.com/pixelmatch/image/upload/v1/raw_original_1.jpg");
    });

    it("should allow client to toggle favorite status on a photo", async () => {
      const res = await request(app)
        .patch(`/api/v1/albums/${bookingDoc._id}/photos/${testPhotoId}/favorite`)
        .set("Authorization", `Bearer ${clientToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.isFavorite, true);
    });

    it("should unlock full-resolution album and download bundle once payment is marked paid/released", async () => {
      // Create confirmed payment for the booking
      await Payment.create({
        booking: bookingDoc._id,
        payer: clientUser._id,
        payee: contractorUser._id,
        userId: clientUser._id,
        amount: 50000,
        currency: "PKR",
        paymentType: "client_to_contractor",
        status: "paid",
        notes: "Full payment confirmed",
      });

      // Client views album
      const viewRes = await request(app)
        .get(`/api/v1/albums/${bookingDoc._id}`)
        .set("Authorization", `Bearer ${clientToken}`);

      assert.strictEqual(viewRes.status, 200);
      assert.strictEqual(viewRes.body.data.watermarkGated, false);
      assert.strictEqual(viewRes.body.data.downloadUnlocked, true);
      assert.strictEqual(viewRes.body.data.photos[0].url, "https://res.cloudinary.com/pixelmatch/image/upload/v1/raw_original_1.jpg");

      // Client downloads album bundle
      const downloadRes = await request(app)
        .get(`/api/v1/albums/${bookingDoc._id}/download`)
        .set("Authorization", `Bearer ${clientToken}`);

      assert.strictEqual(downloadRes.status, 200);
      assert.strictEqual(downloadRes.body.success, true);
      assert.ok(downloadRes.body.data.downloadBundleUrl);
      assert.strictEqual(downloadRes.body.data.photoCount, 21);
    });

    it("should allow client to confirm delivery, transitioning booking and album to completed", async () => {
      const res = await request(app)
        .post(`/api/v1/albums/${bookingDoc._id}/confirm`)
        .set("Authorization", `Bearer ${clientToken}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.status, "completed");

      const checkBooking = await Booking.findById(bookingDoc._id);
      assert.strictEqual(checkBooking.status, "completed");
      assert.ok(checkBooking.completedAt);
    });
  });

  // ============================================================
  // T9.3: Reviews & Rating Aggregation
  // ============================================================
  describe("T9.3: Reviews and Rating Aggregations", () => {
    it("should reject review submission if rating is out of bounds (< 1 or > 5)", async () => {
      const res = await request(app)
        .post("/api/v1/reviews")
        .set("Authorization", `Bearer ${clientToken}`)
        .send({
          bookingId: bookingDoc._id,
          rating: 6,
          comment: "Too good to be 5!",
        });

      assert.strictEqual(res.status, 400);
    });

    it("should allow client to review contractor on the completed booking and update contractor's profile rating", async () => {
      const res = await request(app)
        .post("/api/v1/reviews")
        .set("Authorization", `Bearer ${clientToken}`)
        .send({
          bookingId: bookingDoc._id,
          targetId: contractorUser._id,
          rating: 5,
          comment: "Breathtaking photos, delivered ahead of schedule!",
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.rating, 5);

      // Verify atomic update on contractor's profile
      const prof = await PhotographerProfile.findOne({ user: contractorUser._id });
      assert.strictEqual(prof.averageRating, 5);
      assert.strictEqual(prof.totalReviews, 1);
    });

    it("should prevent duplicate client review for the same booking and target", async () => {
      const res = await request(app)
        .post("/api/v1/reviews")
        .set("Authorization", `Bearer ${clientToken}`)
        .send({
          bookingId: bookingDoc._id,
          targetId: contractorUser._id,
          rating: 4,
          comment: "Trying to submit second review",
        });

      assert.strictEqual(res.status, 400);
      assert.match(res.body.message, /already submitted a review/i);
    });

    it("should allow contractor to rate assigned team freelancer once for the completed booking", async () => {
      const res = await request(app)
        .post("/api/v1/reviews")
        .set("Authorization", `Bearer ${contractorToken}`)
        .send({
          bookingId: bookingDoc._id,
          targetId: freelancerUser._id,
          targetType: "freelancer",
          rating: 5,
          comment: "Exceptional assistance and punctuality during shoot.",
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);

      // Verify atomic rating update on freelancer profile
      const prof = await PhotographerProfile.findOne({ user: freelancerUser._id });
      assert.strictEqual(prof.averageRating, 5);
      assert.strictEqual(prof.totalReviews, 1);
    });
  });

  // ============================================================
  // T9.4: Testimonials Flow & Admin Moderation
  // ============================================================
  describe("T9.4: Testimonials Flow and Admin Approval Guard", () => {
    let testimonialId;

    it("should allow client to submit a testimonial", async () => {
      const res = await request(app)
        .post("/api/v1/testimonials")
        .set("Authorization", `Bearer ${clientToken}`)
        .send({
          photographerId: contractorUser._id,
          content: "P9 Testimonial: PixelMatch made our wedding unforgettable!",
          rating: 5,
          isApproved: false,
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.isApproved, false);
      testimonialId = res.body.data._id;
    });

    it("should reject non-admin approval attempt on testimonial with 403", async () => {
      const res = await request(app)
        .patch(`/api/v1/testimonials/${testimonialId}/approve`)
        .set("Authorization", `Bearer ${clientToken}`)
        .send({ isApproved: true });

      assert.strictEqual(res.status, 403);
    });

    it("should allow admin to approve the testimonial", async () => {
      const res = await request(app)
        .patch(`/api/v1/testimonials/${testimonialId}/approve`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ isApproved: true });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.isApproved, true);
    });

    it("should return the approved testimonial in public testimonials query", async () => {
      const res = await request(app).get("/api/v1/testimonials");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      const found = res.body.data.some((t) => String(t._id) === String(testimonialId));
      assert.strictEqual(found, true);
    });
  });

  // ============================================================
  // T9.5: Print Store
  // ============================================================
  describe("T9.5: Print Store Product Lifecycle and Order Inquiries", () => {
    let printId;

    it("should validate required fields when creating print product", async () => {
      const res = await request(app)
        .post("/api/v1/print-store")
        .set("Authorization", `Bearer ${contractorToken}`)
        .send({});

      assert.strictEqual(res.status, 400);
    });

    it("should prevent freelancer from creating print products", async () => {
      const res = await request(app)
        .post("/api/v1/print-store")
        .set("Authorization", `Bearer ${freelancerToken}`)
        .send({
          title: "P9 Print Freelancer Attempt",
          price: 2500,
        });

      assert.strictEqual(res.status, 403);
    });

    it("should create print product directly as contractor and publish it", async () => {
      const print = await Print.create({
        contractorId: contractorUser._id,
        title: "P9 Print: Sunset in Badshahi Mosque",
        description: "Fine art canvas print 24x36 inches",
        price: 7500,
        currency: "PKR",
        image: "prints/sample_sunset_1",
        previewImage: "https://res.cloudinary.com/pixelmatch/image/upload/v1/sunset.jpg",
        status: "PUBLISHED",
      });
      printId = print._id;

      assert.ok(printId);
    });

    it("should display published print in public store browse", async () => {
      const res = await request(app).get("/api/v1/print-store/browse");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      const found = res.body.data.some((p) => String(p._id) === String(printId));
      assert.strictEqual(found, true);
    });

    it("should allow client to submit an order inquiry for the print product", async () => {
      const res = await request(app)
        .post(`/api/v1/print-store/${printId}/order`)
        .set("Authorization", `Bearer ${clientToken}`)
        .send({
          quantity: 2,
          shippingAddress: "House 12, Street 4, Gulberg III, Lahore",
          contactPhone: "+923001234567",
          notes: "Please deliver carefully packed in bubble wrap",
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.quantity, 2);
      assert.strictEqual(res.body.data.totalAmount, 15000);
    });
  });
});
