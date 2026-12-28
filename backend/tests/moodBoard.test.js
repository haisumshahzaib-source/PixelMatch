// ============================================================
// PixelMatch - Mood Board Test Suite (FR-6)
// Covers: Access Control, Upload, Sharing, and Viewing.
// ============================================================

const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const assert = require("assert");
const os = require("os");
const path = require("path");
const fs = require("fs");

const User = require("../models/User");
const Booking = require("../models/Booking");
const MoodBoard = require("../models/MoodBoard");
const { ROLES, BOOKING_STATUS } = require("../utils/constants");

let mongod;
let clientUser, contractorUser, freelancerUser, otherUser;
let bookingId;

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

const mockReq = ({ user, params = {}, body = {}, files = [] } = {}) => ({
  user,
  params,
  body,
  files,
});

async function setup() {
  const tmpDbPath = path.join(os.tmpdir(), `mongo_moodboard_test_${Date.now()}`);
  fs.mkdirSync(tmpDbPath, { recursive: true });
  try {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: "pixelmatch_moodboard_test", dbPath: tmpDbPath },
    });
    await mongoose.connect(mongod.getUri());
  } catch (memErr) {
    await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_moodboard_test");
  }

  await User.deleteMany({});
  await Booking.deleteMany({});
  await MoodBoard.deleteMany({});

  clientUser = await User.create({ fullName: "Client", email: "client@test.com", role: ROLES.CLIENT, isActive: true });
  contractorUser = await User.create({ fullName: "Contractor", email: "contractor@test.com", role: ROLES.PHOTOGRAPHER, isActive: true });
  freelancerUser = await User.create({ fullName: "Freelancer", email: "free@test.com", role: ROLES.PHOTOGRAPHER, isActive: true });
  otherUser = await User.create({ fullName: "Other", email: "other@test.com", role: ROLES.CLIENT, isActive: true });

  const booking = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    eventDate: new Date(),
    eventType: "Wedding",
    location: "Test Location",
    status: BOOKING_STATUS.PENDING
  });
  bookingId = String(booking._id);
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

run("FR-6: Access Control - Unassigned user gets 403 on viewing board", async () => {
  const ctrl = require("../controllers/moodBoard.controller");
  const req = mockReq({ user: { _id: String(otherUser._id) }, params: { bookingId } });
  const res = mockRes();
  await ctrl.getBoard(req, res);
  assert.strictEqual(res.getStatus(), 403);
});

run("FR-6: Access Control - Booking PENDING, Contractor gets 403, Client gets 200", async () => {
  const ctrl = require("../controllers/moodBoard.controller");
  const req1 = mockReq({ user: { _id: String(contractorUser._id) }, params: { bookingId } });
  const res1 = mockRes();
  await ctrl.getBoard(req1, res1);
  assert.strictEqual(res1.getStatus(), 403);

  const req2 = mockReq({ user: { _id: String(clientUser._id) }, params: { bookingId } });
  const res2 = mockRes();
  await ctrl.getBoard(req2, res2);
  assert.strictEqual(res2.getStatus(), 200);
});

run("FR-6: Access Control - Booking ACCEPTED, Contractor gets 200", async () => {
  await Booking.findByIdAndUpdate(bookingId, { status: BOOKING_STATUS.ACCEPTED });
  
  const ctrl = require("../controllers/moodBoard.controller");
  const req = mockReq({ user: { _id: String(contractorUser._id) }, params: { bookingId } });
  const res = mockRes();
  await ctrl.getBoard(req, res);
  assert.strictEqual(res.getStatus(), 200);
});

run("FR-6: Share - Freelancer gets 403 sharing board, only Contractor can share", async () => {
  const ctrl = require("../controllers/moodBoard.controller");
  const req = mockReq({
    user: { _id: String(freelancerUser._id) },
    params: { bookingId },
    body: { freelancerIds: [String(otherUser._id)] }
  });
  const res = mockRes();
  await ctrl.shareBoard(req, res);
  assert.strictEqual(res.getStatus(), 403);
});

run("FR-6: Share - Contractor can only share with assigned freelancers", async () => {
  const ctrl = require("../controllers/moodBoard.controller");
  const req = mockReq({
    user: { _id: String(contractorUser._id) },
    params: { bookingId },
    body: { freelancerIds: [String(freelancerUser._id)] }
  });
  const res = mockRes();
  await ctrl.shareBoard(req, res);
  // It should be 400 because freelancerUser is NOT in booking.freelancers yet
  assert.strictEqual(res.getStatus(), 400);

  // Assign freelancer
  await Booking.findByIdAndUpdate(bookingId, { $push: { freelancers: freelancerUser._id } });

  // Retry
  const res2 = mockRes();
  await ctrl.shareBoard(req, res2);
  assert.strictEqual(res2.getStatus(), 200);
});

run("FR-6: Upload - Fails without valid images", async () => {
  const ctrl = require("../controllers/moodBoard.controller");
  const req = mockReq({
    user: { _id: String(clientUser._id) },
    params: { bookingId },
    files: []
  });
  const res = mockRes();
  await ctrl.uploadImages(req, res);
  assert.strictEqual(res.getStatus(), 400);
  assert.strictEqual(res.getBody().message, "No valid images provided");
});

run("FR-6: Upload - Exceeds max images limit (30)", async () => {
  const ctrl = require("../controllers/moodBoard.controller");
  const files = Array.from({ length: 31 }).map((_, i) => ({ originalname: `img${i}.jpg`, buffer: Buffer.from("test") }));
  
  const req = mockReq({
    user: { _id: String(clientUser._id) },
    params: { bookingId },
    files: files
  });
  const res = mockRes();
  await ctrl.uploadImages(req, res);
  assert.strictEqual(res.getStatus(), 400);
  assert.ok(res.getBody().message.includes("Maximum limit of 30 images exceeded"));
});

(async () => {
  let setupFailed = false;
  try {
    await setup();
    console.log("══════════════════════════════════════════════");
    console.log("  FR-6 MOOD BOARD TEST SUITE");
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
    console.log(`  Results: ${passed} passed, ${failed} failed`);
    console.log(`══════════════════════════════════════════════\n`);
  } catch (err) {
    setupFailed = true;
    console.error("FATAL SETUP ERROR:", err);
  } finally {
    await teardown();
    process.exit((setupFailed || failed > 0) ? 1 : 0);
  }
})();
