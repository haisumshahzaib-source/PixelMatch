const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../server");
const User = require("../models/User");
const Testimonial = require("../models/Testimonial");

describe("Testimonial Approval Admin Authorization Guard", () => {
  let clientToken;
  let photographerToken;
  let adminToken;
  let testimonialId;

  before(async () => {
    // Generate valid tokens
    const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "your_minimum_32_characters_random_secret_key_here";
    
    // Create users in MongoDB
    const clientUser = await User.create({
      fullName: "Test Client Guard",
      email: `client_guard_${Date.now()}@test.com`,
      password: "password123",
      role: "client",
      isEmailVerified: true,
    });
    const photoUser = await User.create({
      fullName: "Test Photo Guard",
      email: `photo_guard_${Date.now()}@test.com`,
      password: "password123",
      role: "photographer",
      isEmailVerified: true,
    });
    const adminUser = await User.create({
      fullName: "Test Admin Guard",
      email: `admin_guard_${Date.now()}@test.com`,
      password: "password123",
      role: "admin",
      isEmailVerified: true,
    });

    clientToken = jwt.sign({ userId: clientUser._id, role: "client" }, secret, { expiresIn: "1h" });
    photographerToken = jwt.sign({ userId: photoUser._id, role: "photographer" }, secret, { expiresIn: "1h" });
    adminToken = jwt.sign({ userId: adminUser._id, role: "admin" }, secret, { expiresIn: "1h" });

    const testimonial = await Testimonial.create({
      client: clientUser._id,
      photographer: photoUser._id,
      content: "Excellent shooting experience!",
      rating: 5,
      isApproved: false,
    });
    testimonialId = testimonial._id.toString();
  });

  after(async () => {
    await User.deleteMany({ email: /_guard_/ });
    await Testimonial.deleteMany({ content: "Excellent shooting experience!" });
    await mongoose.disconnect();
  });

  it("FAILING TEST CHECK: Non-admin client token MUST receive 403 Forbidden on PATCH /testimonials/:id/approve", async () => {
    const res = await request(app)
      .patch(`/api/v1/testimonials/${testimonialId}/approve`)
      .set("Authorization", `Bearer ${clientToken}`)
      .send({ isApproved: true });

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for non-admin client token, but got ${res.status}`
    );
  });

  it("FAILING TEST CHECK: Non-admin photographer token MUST receive 403 Forbidden on PATCH /testimonials/:id/approve", async () => {
    const res = await request(app)
      .patch(`/api/v1/testimonials/${testimonialId}/approve`)
      .set("Authorization", `Bearer ${photographerToken}`)
      .send({ isApproved: true });

    assert.strictEqual(
      res.status,
      403,
      `Expected status 403 Forbidden for non-admin photographer token, but got ${res.status}`
    );
  });

  it("Admin token MUST successfully approve testimonial with 200 OK", async () => {
    const res = await request(app)
      .patch(`/api/v1/testimonials/${testimonialId}/approve`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isApproved: true });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.data.isApproved, true);
  });
});
