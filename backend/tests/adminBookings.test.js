const test = require("node:test");
const assert = require("node:assert");
const express = require("express");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const jwt = require("jsonwebtoken");
const supertest = require("supertest");

const JWT_SECRET = process.env.JWT_SECRET || "test_admin_jwt_secret_998877_long_key";
process.env.JWT_SECRET = JWT_SECRET;
process.env.JWT_ACCESS_SECRET = JWT_SECRET;
process.env.NODE_ENV = "test";

const User = require("../models/User");
const Booking = require("../models/Booking");
const routes = require("../routes");

let mongoServer, app;
let adminUser, clientUser, contractorUser, freelancerUser;
let adminToken, clientToken;
let booking1, booking2;

function makeToken(user) {
  return jwt.sign(
    { id: user._id, _id: user._id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: "1h" }
  );
}

test("Admin Bookings Setup", async () => {
  try {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  } catch (err) {
    console.warn("MongoMemoryServer failed, falling back to local MongoDB:", err.message);
    await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_admin_booking_test");
  }

  app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use("/api/v1", routes);

  await User.deleteMany({});
  await Booking.deleteMany({});

  adminUser = await User.create({
    fullName: "Admin User",
    email: "admin_test@pixelmatch.com",
    password: "Password123!",
    role: "admin",
    isActive: true,
  });

  clientUser = await User.create({
    fullName: "Client User",
    email: "client_test@pixelmatch.com",
    password: "Password123!",
    role: "client",
    isActive: true,
  });

  contractorUser = await User.create({
    fullName: "Lead Photographer",
    email: "contractor_test@pixelmatch.com",
    password: "Password123!",
    role: "photographer",
    activeRole: "contractor",
    isActive: true,
  });

  freelancerUser = await User.create({
    fullName: "Assistant Shooter",
    email: "freelancer_test@pixelmatch.com",
    password: "Password123!",
    role: "photographer",
    activeRole: "freelancer",
    isActive: true,
  });

  adminToken = makeToken(adminUser);
  clientToken = makeToken(clientUser);

  booking1 = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    freelancers: [freelancerUser._id],
    eventDate: new Date(Date.now() + 86400000 * 5),
    eventType: "Wedding Reception",
    location: "Pearl Continental Lahore",
    duration: 6,
    agreedPrice: 75000,
    status: "accepted",
  });

  booking2 = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    freelancers: [],
    eventDate: new Date(Date.now() + 86400000 * 10),
    eventType: "Portrait Session",
    location: "Studio F-7 Islamabad",
    duration: 2,
    agreedPrice: 20000,
    status: "pending",
  });
});

test("D-01 Repro: GET /api/v1/admin/bookings succeeds with status 200", async () => {
  const res = await supertest(app)
    .get("/api/v1/admin/bookings")
    .set("Authorization", `Bearer ${adminToken}`);

  assert.strictEqual(
    res.status,
    200,
    `Expected 200 but got ${res.status}: ${JSON.stringify(res.body)}`
  );
  assert.strictEqual(res.body.success, true);
  assert.ok(Array.isArray(res.body.data));
  assert.strictEqual(res.body.data.length, 2);
});

test("D-01 Shape: assignedFreelancers array is mapped correctly for frontend consumption", async () => {
  const res = await supertest(app)
    .get("/api/v1/admin/bookings")
    .set("Authorization", `Bearer ${adminToken}`);

  assert.strictEqual(res.status, 200);
  const weddingBooking = res.body.data.find((b) => b._id.toString() === booking1._id.toString());
  assert.ok(weddingBooking, "Wedding booking should be returned");
  assert.ok(Array.isArray(weddingBooking.assignedFreelancers), "assignedFreelancers must be an array");
  assert.strictEqual(weddingBooking.assignedFreelancers.length, 1);

  const assigned = weddingBooking.assignedFreelancers[0];
  assert.strictEqual(assigned.role, "Freelancer");
  assert.strictEqual(assigned.status, "accepted");
  assert.ok(assigned.freelancer, "freelancer field must be populated");
  assert.strictEqual(assigned.freelancer._id.toString(), freelancerUser._id.toString());
  assert.strictEqual(assigned.freelancer.email, freelancerUser.email);
});

test("D-01 Filtering: GET /api/v1/admin/bookings?status=pending filters correctly", async () => {
  const res = await supertest(app)
    .get("/api/v1/admin/bookings?status=pending")
    .set("Authorization", `Bearer ${adminToken}`);

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.length, 1);
  assert.strictEqual(res.body.data[0]._id.toString(), booking2._id.toString());
  assert.strictEqual(res.body.data[0].status, "pending");
});

test("Admin Bookings Teardown", async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});
