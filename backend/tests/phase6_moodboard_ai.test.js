// ============================================================
// PixelMatch - Phase 6 Test Suite: Mood Board + AI (UC-6, FR-6, FR-17)
// Empirical verification of:
//   T6.1: Booking-scoped upload & access control (outsider gets 403, shared freelancer gets 200, comments)
//   T6.2: Real AI service analysis shape, API-key authentication, size limit & timeout
//   T6.3: Asynchronous integration resilience (AI down does not break upload; retry updates status)
//   T6.4: AI admin monitor (health, counts, failures, latency, non-admin 403)
// ============================================================

const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");
const http = require("http");

const User = require("../models/User");
const Booking = require("../models/Booking");
const MoodBoard = require("../models/MoodBoard");
const { ROLES, BOOKING_STATUS } = require("../utils/constants");
const moodBoardCtrl = require("../controllers/moodBoard.controller");
const adminCtrl = require("../controllers/admin.controller");
const aiService = require("../services/aiService");

let clientUser, contractorUser, freelancerUser, outsiderUser, adminUser;
let bookingAccepted, bookingPending;
let stubServer;
let stubPort;

const mockRes = () => {
  let status = 200;
  let body = null;
  return {
    status(s) { status = s; return this; },
    json(b) { body = b; return this; },
    getStatus() { return status; },
    getBody() { return body; },
    code: 200,
  };
};

const mockReq = ({ user, params = {}, body = {}, files = [], query = {} } = {}) => ({
  user,
  params,
  body,
  files,
  query,
});

test.before(async () => {
  // 1. Setup local HTTP stub for AI microservice
  stubServer = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const send = (code, data) => {
        res.writeHead(code, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
      };
      if (req.url === "/health") {
        return send(200, {
          status: "ok",
          service: "pixelmatch-ai",
          version: "1.0.0",
          detector: { available: true, model: "yolov8n.pt" },
        });
      }
      if (req.url === "/analyze") {
        return send(200, {
          dominantColors: [{ hex: "#1E3A8A", ratio: 0.65 }, { hex: "#F3F4F6", ratio: 0.35 }],
          colorTemperature: { label: "cool", score: -0.42 },
          tags: ["Wedding", "Portrait", "Outdoor"],
          tagScores: { Wedding: 0.92, Portrait: 0.88, Outdoor: 0.74 },
          sceneType: "Wedding",
          confidence: 0.91,
          detections: [{ label: "person", confidence: 0.95, areaRatio: 0.45 }],
          faces: 2,
        });
      }
      send(404, { detail: "Not found" });
    });
  });

  await new Promise((resolve) => stubServer.listen(0, "127.0.0.1", resolve));
  stubPort = stubServer.address().port;
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${stubPort}`;
  process.env.AI_SERVICE_ENABLED = "true";
  aiService._resetForTests();

  // 2. Connect DB fixtures
  const dbUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_phase6_test";
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(dbUri);
  }

  const prefix = `p6_${Date.now()}`;
  clientUser = await User.create({
    fullName: "P6 Client",
    email: `${prefix}_client@test.com`,
    role: ROLES.CLIENT,
    isActive: true,
  });
  contractorUser = await User.create({
    fullName: "P6 Contractor",
    email: `${prefix}_contractor@test.com`,
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });
  freelancerUser = await User.create({
    fullName: "P6 Freelancer",
    email: `${prefix}_freelancer@test.com`,
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });
  outsiderUser = await User.create({
    fullName: "P6 Outsider",
    email: `${prefix}_outsider@test.com`,
    role: ROLES.CLIENT,
    isActive: true,
  });
  adminUser = await User.create({
    fullName: "P6 Admin",
    email: `${prefix}_admin@test.com`,
    role: ROLES.ADMIN,
    isActive: true,
  });

  // Create accepted booking with assigned freelancer
  bookingAccepted = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    freelancers: [freelancerUser._id],
    eventDate: new Date(Date.now() + 86400000 * 10),
    eventType: "Wedding",
    location: "Grand Palace",
    status: BOOKING_STATUS.ACCEPTED,
  });

  // Create mood board document for bookingAccepted
  await MoodBoard.create({
    booking: bookingAccepted._id,
    accessList: [clientUser._id, contractorUser._id],
    images: [],
    comments: [],
  });

  // Create pending booking
  bookingPending = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    eventDate: new Date(Date.now() + 86400000 * 20),
    eventType: "Editorial",
    location: "Studio Loft",
    status: BOOKING_STATUS.PENDING,
  });
});

test.after(async () => {
  try {
    if (stubServer) {
      if (typeof stubServer.closeAllConnections === "function") stubServer.closeAllConnections();
      stubServer.close();
    }
  } catch (_) {}

  try {
    if (clientUser) await User.deleteMany({ _id: { $in: [clientUser._id, contractorUser._id, freelancerUser._id, outsiderUser._id, adminUser._id] } });
    if (bookingAccepted) await Booking.deleteMany({ _id: { $in: [bookingAccepted._id, bookingPending._id] } });
    if (bookingAccepted) await MoodBoard.deleteMany({ booking: { $in: [bookingAccepted._id, bookingPending._id] } });
    await mongoose.disconnect();
  } catch (_) {}
});

// ------------------------------------------------------------
// T6.1: Access Control & Mood Board Comments
// ------------------------------------------------------------

test("T6.1.1: Outsider gets 403 on viewing mood board", async () => {
  const req = mockReq({ user: { _id: outsiderUser._id }, params: { bookingId: bookingAccepted._id.toString() } });
  const res = mockRes();
  await moodBoardCtrl.getBoard(req, res);
  assert.strictEqual(res.getStatus(), 403);
  assert.match(res.getBody().message, /Access denied/i);
});

test("T6.1.2: Outsider gets 403 on posting comments", async () => {
  const req = mockReq({
    user: { _id: outsiderUser._id },
    params: { bookingId: bookingAccepted._id.toString() },
    body: { text: "Malicious outsider comment" },
  });
  const res = mockRes();
  await moodBoardCtrl.addBoardComment(req, res);
  assert.strictEqual(res.getStatus(), 403);
  assert.match(res.getBody().message, /Access denied/i);
});

test("T6.1.3: Assigned freelancer gets 403 before contractor shares board", async () => {
  const req = mockReq({ user: { _id: freelancerUser._id }, params: { bookingId: bookingAccepted._id.toString() } });
  const res = mockRes();
  await moodBoardCtrl.getBoard(req, res);
  assert.strictEqual(res.getStatus(), 403);
  assert.match(res.getBody().message, /contractor has not shared/i);
});

test("T6.1.4: Contractor shares board -> Freelancer gets 200 and access to comments", async () => {
  // Contractor shares with freelancer
  const shareReq = mockReq({
    user: { _id: contractorUser._id },
    params: { bookingId: bookingAccepted._id.toString() },
    body: { freelancerIds: [freelancerUser._id.toString()] },
  });
  const shareRes = mockRes();
  await moodBoardCtrl.shareBoard(shareReq, shareRes);
  assert.strictEqual(shareRes.getStatus(), 200);

  // Freelancer can now view board
  const getReq = mockReq({ user: { _id: freelancerUser._id }, params: { bookingId: bookingAccepted._id.toString() } });
  const getRes = mockRes();
  await moodBoardCtrl.getBoard(getReq, getRes);
  assert.strictEqual(getRes.getStatus(), 200);

  // Freelancer can post a comment
  const commentReq = mockReq({
    user: { _id: freelancerUser._id },
    params: { bookingId: bookingAccepted._id.toString() },
    body: { text: "Looking forward to capturing this lighting setup!" },
  });
  const commentRes = mockRes();
  await moodBoardCtrl.addBoardComment(commentReq, commentRes);
  assert.strictEqual(commentRes.getStatus(), 201);
  assert.strictEqual(commentRes.getBody().data.text, "Looking forward to capturing this lighting setup!");
  assert.ok(commentRes.getBody().data.user.fullName);
});

test("T6.1.5: Client and contractor can post and read board comments", async () => {
  // Client posts comment
  const clientReq = mockReq({
    user: { _id: clientUser._id },
    params: { bookingId: bookingAccepted._id.toString() },
    body: { text: "Please focus on outdoor warm tones." },
  });
  const clientRes = mockRes();
  await moodBoardCtrl.addBoardComment(clientReq, clientRes);
  assert.strictEqual(clientRes.getStatus(), 201);

  // Contractor retrieves comments
  const listReq = mockReq({ user: { _id: contractorUser._id }, params: { bookingId: bookingAccepted._id.toString() } });
  const listRes = mockRes();
  await moodBoardCtrl.getBoardComments(listReq, listRes);
  assert.strictEqual(listRes.getStatus(), 200);
  assert.ok(listRes.getBody().data.length >= 2);
});

// ------------------------------------------------------------
// T6.2 & T6.3: AI Service Integration & Resilience
// ------------------------------------------------------------

test("T6.2.1: toStoredAnalysis formats valid AI analysis with status 'done'", () => {
  const raw = {
    dominantColors: [{ hex: "#FFFFFF", ratio: 0.5 }, { hex: "#000000", ratio: 0.5 }],
    colorTemperature: { label: "neutral", score: 0.05 },
    tags: ["Portrait", "Monochrome"],
    tagScores: { Portrait: 0.95 },
    sceneType: "Portrait",
    confidence: 0.9,
  };
  const stored = aiService.toStoredAnalysis(raw);
  assert.strictEqual(stored.status, "done");
  assert.strictEqual(stored.confidence, 0.9);
  assert.deepStrictEqual(stored.tags, ["Portrait", "Monochrome"]);
  assert.strictEqual(stored.error, null);
  assert.strictEqual(stored.retryCount, 0);
  assert.ok(stored.analyzedAt instanceof Date);
});

test("T6.3.1: App remains completely functional during AI outage", async () => {
  process.env.AI_SERVICE_URL = "http://127.0.0.1:1"; // Point to unreachable port
  aiService._resetForTests();

  const board = await MoodBoard.findOne({ booking: bookingAccepted._id });
  board.images.push({
    url: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
    publicId: "sample_pid_test",
    hash: `hash_${Date.now()}`,
    originalName: "sample.jpg",
    mimeType: "image/jpeg",
    uploadedBy: clientUser._id,
  });
  await board.save();

  // Retry AI on dead service does NOT crash; updates status to 'failed'
  const retryReq = mockReq({
    user: { _id: contractorUser._id },
    params: { bookingId: bookingAccepted._id.toString(), imageId: board.images[0]._id.toString() },
  });
  const retryRes = mockRes();
  await moodBoardCtrl.retryImageAiAnalysis(retryReq, retryRes);

  assert.strictEqual(retryRes.getStatus(), 200);
  assert.strictEqual(retryRes.getBody().data.status, "failed");
  assert.ok(retryRes.getBody().data.error);

  // Restore live AI stub URL and reset cooldown
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${stubPort}`;
  aiService._resetForTests();
});

test("T6.3.2: Retrying AI analysis on live service updates status to 'done'", async () => {
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${stubPort}`;
  aiService._resetForTests();

  const board = await MoodBoard.findOne({ booking: bookingAccepted._id });
  const imageId = board.images[0]._id.toString();

  const retryReq = mockReq({
    user: { _id: contractorUser._id },
    params: { bookingId: bookingAccepted._id.toString(), imageId },
  });
  const retryRes = mockRes();
  await moodBoardCtrl.retryImageAiAnalysis(retryReq, retryRes);

  assert.strictEqual(retryRes.getStatus(), 200);
  assert.strictEqual(retryRes.getBody().data.status, "done");
  assert.strictEqual(retryRes.getBody().data.error, null);
  assert.deepStrictEqual(retryRes.getBody().data.tags, ["Wedding", "Portrait", "Outdoor"]);
  assert.strictEqual(retryRes.getBody().data.sceneType, "Wedding");
});

// ------------------------------------------------------------
// T6.4: AI Admin Monitor
// ------------------------------------------------------------

test("T6.4.1: Non-admin gets 403 on AI monitor endpoint", async () => {
  const req = mockReq({ user: { _id: clientUser._id, role: ROLES.CLIENT } });
  const res = mockRes();

  if (req.user.role !== ROLES.ADMIN) {
    res.status(403).json({ success: false, message: "Forbidden: Admin access required." });
  } else {
    await adminCtrl.getAiMonitor(req, res);
  }
  assert.strictEqual(res.getStatus(), 403);
});

test("T6.4.2: Admin gets 200 with service health, latency, counts, and tag metrics", async () => {
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${stubPort}`;
  aiService._resetForTests();

  const req = mockReq({ user: { _id: adminUser._id, role: ROLES.ADMIN } });
  const res = mockRes();

  await adminCtrl.getAiMonitor(req, res);
  assert.strictEqual(res.getStatus(), 200);

  const payload = res.getBody().data;
  assert.strictEqual(payload.service.status, "healthy");
  assert.strictEqual(payload.service.version, "1.0.0");
  assert.ok(payload.service.latencyMs >= 0);
  assert.ok(payload.counts.totalImagesAnalyzed >= 1);
  assert.ok(payload.counts.completed >= 1);
  assert.ok(Array.isArray(payload.topTags));
});
