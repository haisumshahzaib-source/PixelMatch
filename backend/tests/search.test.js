// ============================================================
// PixelMatch - Search & Discovery Test Suite (FR-4)
// Covers: Location (city), Category, Price Range, Rating,
// Availability Date, Text Search, and Verified/Active Business Rules.
//
// Run: node tests/search.test.js
// ============================================================

const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const assert = require("assert");

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const { ROLES } = require("../utils/constants");

let mongod;

// Seed data references
let p1User, p2User, p3User, pUnverifiedUser, pInactiveUser;

const mockRes = () => {
  let status = 200;
  let body = null;
  return {
    status(s) { status = s; return this; },
    json(b) { body = b; return this; },
    getStatus() { return status; },
    getBody() { return body; },
  };
};

const mockReq = (query = {}) => ({
  query,
  params: {},
  body: {},
});

const fs = require("fs");
const os = require("os");
const path = require("path");

async function setup() {
  const tmpDbPath = path.join(os.tmpdir(), `mongo_search_test_${Date.now()}`);
  fs.mkdirSync(tmpDbPath, { recursive: true });
  try {
    mongod = await MongoMemoryServer.create({
      instance: {
        dbName: "pixelmatch_search_test",
        dbPath: tmpDbPath,
      },
    });
    await mongoose.connect(mongod.getUri());
  } catch (memErr) {
    console.warn("MongoMemoryServer warning:", memErr.message, "— attempting local mongodb fallback...");
    await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_search_test");
  }

  await User.deleteMany({});
  await PhotographerProfile.deleteMany({});
  await AvailabilityCalendar.deleteMany({});

  // Verified Photographer 1: Mahad (Islamabad, Wedding, basePrice: 25000, rating: 4.9)
  p1User = await User.create({
    fullName: "Mahad Ali",
    email: "mahad@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });
  await PhotographerProfile.create({
    user: p1User._id,
    bio: "Islamabad wedding photographer",
    categories: ["Wedding", "Portrait"],
    location: { city: "Islamabad", country: "Pakistan" },
    basePrice: 25000,
    averageRating: 4.9,
    verificationStatus: "VERIFIED",
  });

  // Verified Photographer 2: Sarah (Lahore, Fashion, basePrice: 35000, rating: 4.8)
  p2User = await User.create({
    fullName: "Sarah Khan",
    email: "sarah@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });
  await PhotographerProfile.create({
    user: p2User._id,
    bio: "Lahore fashion photographer",
    categories: ["Fashion", "Product"],
    location: { city: "Lahore", country: "Pakistan" },
    basePrice: 35000,
    averageRating: 4.8,
    verificationStatus: "VERIFIED",
  });

  // Verified Photographer 3: Usman (Karachi, Corporate, basePrice: 15000, rating: 4.5)
  p3User = await User.create({
    fullName: "Usman Tariq",
    email: "usman@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });
  await PhotographerProfile.create({
    user: p3User._id,
    bio: "Karachi corporate photographer",
    categories: ["Corporate", "Product"],
    location: { city: "Karachi", country: "Pakistan" },
    basePrice: 15000,
    averageRating: 4.5,
    verificationStatus: "VERIFIED",
  });

  // Photographer 4: Unverified (PENDING verification status)
  pUnverifiedUser = await User.create({
    fullName: "Unverified Photo",
    email: "pending@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });
  await PhotographerProfile.create({
    user: pUnverifiedUser._id,
    bio: "Pending profile",
    categories: ["Wedding"],
    location: { city: "Islamabad", country: "Pakistan" },
    basePrice: 10000,
    averageRating: 4.0,
    verificationStatus: "PENDING",
  });

  // Photographer 5: Inactive user account
  pInactiveUser = await User.create({
    fullName: "Inactive User",
    email: "inactive@test.com",
    role: ROLES.PHOTOGRAPHER,
    isActive: false,
  });
  await PhotographerProfile.create({
    user: pInactiveUser._id,
    bio: "Inactive profile",
    categories: ["Wedding"],
    location: { city: "Islamabad", country: "Pakistan" },
    basePrice: 10000,
    averageRating: 4.0,
    verificationStatus: "VERIFIED",
  });

  // Availability calendar for Mahad: blocked on 2026-10-15
  await AvailabilityCalendar.create({
    photographer: p1User._id,
    dates: [{ date: new Date("2026-10-15"), status: "blocked" }],
  });

  console.log("✓ Setup complete — seed data created for FR-4 search tests.\n");
}

async function teardown() {
  if (mongoose.connection.readyState !== 0) {
    try {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    } catch (e) {}
  }
}

const tests = [];
let passed = 0, failed = 0;
const run = (name, fn) => tests.push({ name, fn });

// ══════════════════════════════════════════════════════════════════════════════
//  FR-4 SEARCH AND DISCOVERY TEST CASES
// ══════════════════════════════════════════════════════════════════════════════

run("FR-4 Business Rule: Only verified and active photographers appear in default search", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({});
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.length, 3, "Only the 3 verified & active photographers should be returned");
  
  const ids = data.map(p => String(p.user._id));
  assert.ok(!ids.includes(String(pUnverifiedUser._id)), "Unverified photographer must be excluded");
  assert.ok(!ids.includes(String(pInactiveUser._id)), "Inactive photographer must be excluded");
});

run("FR-4 Location Filter: filters photographers by city (case-insensitive)", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ city: "lahore" });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.length, 1);
  assert.strictEqual(data[0].user.fullName, "Sarah Khan");
});

run("FR-4 Location Filter: city='All' returns all photographers without filtering by city", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ city: "All" });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.length, 3);
});

run("FR-4 Category Filter: filters photographers by category", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ category: "Fashion" });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.length, 1);
  assert.strictEqual(data[0].user.fullName, "Sarah Khan");
});

run("FR-4 Category Filter: category='All' returns all categories", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ category: "All" });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.length, 3);
});

run("FR-4 Price Range Filter: supports minPrice and maxPrice parameters", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ minPrice: 20000, maxPrice: 30000 });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.length, 1);
  assert.strictEqual(data[0].user.fullName, "Mahad Ali");
  assert.strictEqual(data[0].basePrice, 25000);
});

run("FR-4 Rating Filter: minRating filters out lower rated photographers", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ minRating: 4.8 });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.length, 2, "Only Mahad (4.9) and Sarah (4.8) match");
  const names = data.map(p => p.user.fullName);
  assert.ok(names.includes("Mahad Ali"));
  assert.ok(names.includes("Sarah Khan"));
});

run("FR-4 Availability Date Filter: excludes photographers who are blocked on the selected date", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ date: "2026-10-15" });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.length, 2, "Mahad is blocked on 2026-10-15 and must be excluded");
  const names = data.map(p => p.user.fullName);
  assert.ok(!names.includes("Mahad Ali"), "Mahad Ali must be excluded on blocked date");
});

run("FR-4 Text Search: searches name, bio, city, and category keywords", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({ search: "corporate" });
  const res = mockRes();
  await ctrl.getAllPhotographers(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const data = res.getBody().data;
  assert.strictEqual(data.length, 1);
  assert.strictEqual(data[0].user.fullName, "Usman Tariq");
});

run("FR-4 Dynamic Cities List: returns distinct cities combined from database & standard defaults", async () => {
  const ctrl = require("../controllers/photographer.controller");
  const req = mockReq({});
  const res = mockRes();
  await ctrl.getCities(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const body = res.getBody();
  assert.strictEqual(body.success, true);
  assert.ok(Array.isArray(body.data));
  assert.ok(body.data.includes("Islamabad"));
  assert.ok(body.data.includes("Lahore"));
  assert.ok(body.data.includes("Karachi"));
});

// ══════════════════════════════════════════════════════════════════════════════
//  RUNNER
// ══════════════════════════════════════════════════════════════════════════════

(async () => {
  let setupFailed = false;
  try {
    await setup();

    console.log("══════════════════════════════════════════════");
    console.log("  FR-4 SEARCH AND DISCOVERY TEST SUITE");
    console.log("══════════════════════════════════════════════");

    for (const { name, fn } of tests) {
      try {
        await fn();
        console.log(`  ✅ PASS: ${name}`);
        passed++;
      } catch (err) {
        console.error(`  ❌ FAIL: ${name}`);
        console.error(`     → ${err.message}`);
        failed++;
      }
    }

    console.log(`\n══════════════════════════════════════════════`);
    console.log(`  Search Results: ${passed} passed, ${failed} failed out of ${tests.length} tests`);
    if (failed === 0) {
      console.log("  🎉 All FR-4 search tests passed!");
    } else {
      console.log(`  ⚠️  ${failed} test(s) failed — review output.`);
    }
    console.log(`══════════════════════════════════════════════\n`);
  } catch (err) {
    setupFailed = true;
    console.error("FATAL SETUP ERROR:", err);
  } finally {
    await teardown();
    process.exit((setupFailed || failed > 0) ? 1 : 0);
  }
})();
