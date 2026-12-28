// Verification test for D-04 against real local MongoDB
const assert = require("assert");
const mongoose = require("mongoose");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const Review = require("../models/Review");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const photographerController = require("../controllers/photographer.controller");
const adminController = require("../controllers/admin.controller");
const userController = require("../controllers/user.controller");

const MONGODB_URI = "mongodb://127.0.0.1:27017/pixelmatch_d04_verify";

const mockRes = () => {
  let statusCode = 200;
  let body = null;
  return {
    status(code) { statusCode = code; return this; },
    json(data) { body = data; return this; },
    getStatus() { return statusCode; },
    getBody() { return body; }
  };
};

(async () => {
  console.log("Connecting to real local MongoDB at:", MONGODB_URI);
  await mongoose.connect(MONGODB_URI);
  await mongoose.connection.dropDatabase();

  try {
    // 1. Verify PUT /users/profile: findByIdAndUpdate with projection and populate
    console.log("--- 1. Testing PUT /users/profile (findByIdAndUpdate with projection & populate) ---");
    const u1 = await User.create({
      firstName: "D04",
      lastName: "Tester",
      fullName: "D04 Tester",
      email: "d04_user@test.com",
      password: "Password123!",
      role: "client"
    });
    const req1 = {
      user: { id: u1._id.toString() },
      body: { phone: "+923001112233", address: "123 Blue Area, Islamabad" }
    };
    const res1 = mockRes();
    await userController.updateProfile(req1, res1);
    assert.strictEqual(res1.getStatus(), 200, "Profile update should succeed");
    const updatedUser = res1.getBody().data;
    assert.strictEqual(updatedUser.phone, "+923001112233");
    assert.strictEqual(updatedUser.password, undefined, "Password must not be in projection");
    console.log("✔ Case 1: PUT /users/profile passed cleanly on real MongoDB");

    // 2. Verify POST /admin/users/:userId/force-logout: findByIdAndUpdate with $unset
    console.log("--- 2. Testing POST /admin/users/:id/force-logout ---");
    await User.findByIdAndUpdate(u1._id, { refreshToken: "active_token_123" });
    const req2 = {
      params: { userId: u1._id.toString() },
      user: { _id: new mongoose.Types.ObjectId(), role: "admin" }
    };
    const res2 = mockRes();
    await adminController.forceLogoutUser(req2, res2);
    assert.strictEqual(res2.getStatus(), 200, "Force logout should succeed");
    const userAfterLogout = await User.findById(u1._id);
    assert.strictEqual(userAfterLogout.refreshToken, undefined, "refreshToken should be unset");
    console.log("✔ Case 2: POST /admin/users/:id/force-logout passed cleanly on real MongoDB");

    // 3. Verify GET /admin/analytics: $avg rating accumulator
    console.log("--- 3. Testing GET /admin/analytics ($avg accumulator) ---");
    const photoUser = await User.create({
      firstName: "Photo",
      lastName: "Grapher",
      fullName: "Photo Grapher",
      email: "photographer_d04@test.com",
      password: "Password123!",
      role: "photographer"
    });
    const profile = await PhotographerProfile.create({
      user: photoUser._id,
      verificationStatus: "VERIFIED",
      categories: ["Wedding"],
      basePrice: 15000,
      location: { city: "Islamabad" },
      rating: 4.5
    });
    const mockBookingId = new mongoose.Types.ObjectId();
    await Review.create([
      { booking: mockBookingId, reviewer: u1._id, target: photoUser._id, targetType: "photographer", rating: 4, comment: "Good", createdAt: new Date() },
      { booking: new mongoose.Types.ObjectId(), reviewer: u1._id, target: photoUser._id, targetType: "photographer", rating: 5, comment: "Great", createdAt: new Date() }
    ]);
    const req3 = { query: {} };
    const res3 = mockRes();
    await adminController.getAnalyticsReport(req3, res3);
    assert.strictEqual(res3.getStatus(), 200, "Analytics should succeed");
    const analyticsData = res3.getBody().data;
    assert.strictEqual(analyticsData.photographers.averageRating, 4.5, "Average rating should be 4.5 from (4 + 5)/2");
    assert.strictEqual(analyticsData.photographers.totalReviews, 2, "Total reviews should be 2");
    console.log("✔ Case 3: GET /admin/analytics passed cleanly on real MongoDB");

    // 4. Verify search availability date filter: $elemMatch with date + status
    console.log("--- 4. Testing search Availability Date Filter ($elemMatch) ---");
    await AvailabilityCalendar.create({
      photographer: photoUser._id,
      dates: [
        { date: new Date("2026-10-15"), status: "blocked" }
      ]
    });
    const req4 = { query: { date: "2026-10-15" } };
    const res4 = mockRes();
    await photographerController.getAllPhotographers(req4, res4);
    assert.strictEqual(res4.getStatus(), 200, "Photographers search should succeed");
    const photographersOnDate = res4.getBody().data;
    const found = photographersOnDate.some(p => p._id.toString() === profile._id.toString());
    assert.strictEqual(found, false, "Photographer blocked on 2026-10-15 must be excluded");
    console.log("✔ Case 4: Search Availability Date Filter passed cleanly on real MongoDB");

    console.log("\n==============================================");
    console.log("ALL 4 D-04 CASES VERIFIED SUCCESSFULLY ON REAL MONGODB!");
    console.log("==============================================");
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
})().then(() => {
  process.exit(0);
}).catch(err => {
  console.error("D-04 VERIFICATION FAILED:", err);
  process.exit(1);
});
