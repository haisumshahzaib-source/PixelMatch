// ============================================================
// PixelMatch - Testimonial Management Test Suite (FR-12)
// Covers: client testimonial submission, rating, moderation,
// profile display, and photographer data isolation.
//
// Run: node tests/testimonial.test.js
// ============================================================

const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const assert = require("assert");

const User = require("../models/User");
const Testimonial = require("../models/Testimonial");
const PhotographerProfile = require("../models/PhotographerProfile");
const { ROLES } = require("../utils/constants");

let mongod;

// Seed users
let photographer1, photographer2, clientUser1, clientUser2;

// ─── Mock helpers ─────────────────────────────────────────────────────────────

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

const mockReq = (userId, role, overrides = {}) => ({
  user: { id: String(userId), role },
  body: {},
  params: {},
  query: {},
  ...overrides,
});

// ─── Setup / Teardown ─────────────────────────────────────────────────────────

const fs = require("fs");
const os = require("os");
const path = require("path");

async function setup() {
  const tmpDbPath = path.join(os.tmpdir(), `mongo_testi_test_${Date.now()}`);
  fs.mkdirSync(tmpDbPath, { recursive: true });
  try {
    mongod = await MongoMemoryServer.create({
      instance: {
        dbName: "pixelmatch_testi_test",
        dbPath: tmpDbPath,
      },
    });
    await mongoose.connect(mongod.getUri());
  } catch (memErr) {
    console.warn("MongoMemoryServer warning:", memErr.message, "— attempting local mongodb fallback...");
    await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_testi_test");
  }

  // Clear existing collections
  await Testimonial.deleteMany({});
  await User.deleteMany({ email: { $in: ["photo1@test.com", "photo2@test.com", "client1@test.com", "client2@test.com"] } });
  await PhotographerProfile.deleteMany({});

  photographer1 = new User({
    firstName: "Mahad",
    lastName: "Ali",
    fullName: "Mahad Ali",
    email: "photo1@test.com",
    password: "password123",
    role: ROLES.PHOTOGRAPHER,
    isEmailVerified: true,
  });
  await photographer1.save();

  photographer2 = new User({
    firstName: "Sarah",
    lastName: "Khan",
    fullName: "Sarah Khan",
    email: "photo2@test.com",
    password: "password123",
    role: ROLES.PHOTOGRAPHER,
    isEmailVerified: true,
  });
  await photographer2.save();

  clientUser1 = new User({
    firstName: "Client",
    lastName: "One",
    fullName: "Client One",
    email: "client1@test.com",
    password: "password123",
    role: ROLES.CLIENT,
    isEmailVerified: true,
  });
  await clientUser1.save();

  clientUser2 = new User({
    firstName: "Client",
    lastName: "Two",
    fullName: "Client Two",
    email: "client2@test.com",
    password: "password123",
    role: ROLES.CLIENT,
    isEmailVerified: true,
  });
  await clientUser2.save();

  await PhotographerProfile.create({ user: photographer1._id, bio: "Photographer 1 Bio" });
  await PhotographerProfile.create({ user: photographer2._id, bio: "Photographer 2 Bio" });

  console.log("✓ Setup complete — MongoDB connected, seed users ready.\n");
}

async function teardown() {
  if (mongoose.connection.readyState !== 0) {
    try {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    } catch (e) {}
  }
}

// ─── Test Runner ──────────────────────────────────────────────────────────────

const tests = [];
let passed = 0, failed = 0;
const run = (name, fn) => tests.push({ name, fn });

// ══════════════════════════════════════════════════════════════════════════════
//  FR-12 TEST CASES
// ══════════════════════════════════════════════════════════════════════════════

run("submitTestimonial: client successfully submits a testimonial with rating and content", async () => {
  const ctrl = require("../controllers/testimonial.controller");
  const req = mockReq(clientUser1._id, ROLES.CLIENT, {
    body: {
      photographerId: String(photographer1._id),
      rating: 5,
      content: "Exceptional service and beautiful photography!",
    },
  });
  const res = mockRes();
  await ctrl.submitTestimonial(req, res);

  assert.strictEqual(res.getStatus(), 201);
  assert.strictEqual(res.getBody().success, true);
  const data = res.getBody().data;
  assert.strictEqual(data.content, "Exceptional service and beautiful photography!");
  assert.strictEqual(data.rating, 5);
  assert.strictEqual(String(data.photographer), String(photographer1._id));
  assert.strictEqual(data.isApproved, true);
});

run("submitTestimonial: accepts 'comment' alias field seamlessly", async () => {
  const ctrl = require("../controllers/testimonial.controller");
  const req = mockReq(clientUser2._id, ROLES.CLIENT, {
    body: {
      photographerId: String(photographer1._id),
      rating: 4,
      comment: "Great quality photos, delivered right on time.",
    },
  });
  const res = mockRes();
  await ctrl.submitTestimonial(req, res);

  assert.strictEqual(res.getStatus(), 201);
  assert.strictEqual(res.getBody().data.content, "Great quality photos, delivered right on time.");
  assert.strictEqual(res.getBody().data.rating, 4);
});

run("submitTestimonial: fails if photographerId or content is missing", async () => {
  const ctrl = require("../controllers/testimonial.controller");
  
  // Missing content
  const req1 = mockReq(clientUser1._id, ROLES.CLIENT, {
    body: { photographerId: String(photographer1._id) },
  });
  const res1 = mockRes();
  await ctrl.submitTestimonial(req1, res1);
  assert.strictEqual(res1.getStatus(), 400);

  // Missing photographerId
  const req2 = mockReq(clientUser1._id, ROLES.CLIENT, {
    body: { content: "Nice work!" },
  });
  const res2 = mockRes();
  await ctrl.submitTestimonial(req2, res2);
  assert.strictEqual(res2.getStatus(), 400);
});

run("getPhotographerTestimonials: retrieves approved testimonials for a specific photographer", async () => {
  const ctrl = require("../controllers/testimonial.controller");
  const req = mockReq(null, null, {
    params: { photographerId: String(photographer1._id) },
  });
  const res = mockRes();
  await ctrl.getPhotographerTestimonials(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);
  const data = res.getBody().data;
  assert.ok(Array.isArray(data));
  assert.strictEqual(data.length, 2, "Should return 2 testimonials submitted for photographer1");
  assert.ok(data[0].client.firstName, "Client details should be populated");
});

run("Data Isolation: photographer1's testimonials do NOT appear for photographer2", async () => {
  const ctrl = require("../controllers/testimonial.controller");
  const req = mockReq(null, null, {
    params: { photographerId: String(photographer2._id) },
  });
  const res = mockRes();
  await ctrl.getPhotographerTestimonials(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.length, 0, "Photographer2 should have 0 testimonials");
});

run("toggleApproveTestimonial: toggles approval state of a testimonial", async () => {
  const ctrl = require("../controllers/testimonial.controller");

  // Create an unapproved testimonial
  const t = await Testimonial.create({
    client: clientUser1._id,
    photographer: photographer2._id,
    content: "Pending testimonial test",
    isApproved: false,
  });

  // Approve it
  const reqApprove = mockReq(photographer2._id, ROLES.PHOTOGRAPHER, {
    params: { id: String(t._id) },
    body: { isApproved: true },
  });
  const resApprove = mockRes();
  await ctrl.toggleApproveTestimonial(reqApprove, resApprove);

  assert.strictEqual(resApprove.getStatus(), 200);
  assert.strictEqual(resApprove.getBody().data.isApproved, true);

  // Unapprove it
  const reqUnapprove = mockReq(photographer2._id, ROLES.PHOTOGRAPHER, {
    params: { id: String(t._id) },
    body: { isApproved: false },
  });
  const resUnapprove = mockRes();
  await ctrl.toggleApproveTestimonial(reqUnapprove, resUnapprove);

  assert.strictEqual(resUnapprove.getStatus(), 200);
  assert.strictEqual(resUnapprove.getBody().data.isApproved, false);
});

run("toggleApproveTestimonial: returns 404 for invalid testimonial ID", async () => {
  const ctrl = require("../controllers/testimonial.controller");
  const fakeId = new mongoose.Types.ObjectId();
  const req = mockReq(photographer1._id, ROLES.PHOTOGRAPHER, {
    params: { id: String(fakeId) },
    body: { isApproved: true },
  });
  const res = mockRes();
  await ctrl.toggleApproveTestimonial(req, res);

  assert.strictEqual(res.getStatus(), 404);
  assert.strictEqual(res.getBody().success, false);
});

// ══════════════════════════════════════════════════════════════════════════════
//  RUNNER
// ══════════════════════════════════════════════════════════════════════════════

(async () => {
  let setupFailed = false;
  try {
    await setup();

    console.log("══════════════════════════════════════════════");
    console.log("  FR-12 TESTIMONIAL MANAGEMENT TEST SUITE");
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
    console.log(`  Testimonial Results: ${passed} passed, ${failed} failed out of ${tests.length} tests`);
    if (failed === 0) {
      console.log("  🎉 All testimonial tests passed!");
    } else {
      console.log(`  ⚠️  ${failed} test(s) failed — review above output.`);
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
