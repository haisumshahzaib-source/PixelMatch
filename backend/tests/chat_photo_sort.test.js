// ============================================================
// PixelMatch - Chat photo sorting on upload
// POST /chat/upload-image with classify=true returns a delivery category
// (solo_half, solo_full, couple_half, couple_full, unsorted) for photographers.
// The upload itself must never fail because of classification.
// Cloudinary and the vision model are replaced with stubs: nothing leaves the machine.
// ============================================================

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

process.env.CHAT_PHOTO_CLASSIFY_TIMEOUT_MS = "3000";

const app = require("../server");
const User = require("../models/User");
const uploader = require("../utils/cloudinaryUploader");
const classifier = require("../services/photoClassifier");
const { PHOTO_CATEGORIES } = require("../utils/deliverySort");
const sortOf = (category, reason) => ({ category, reason, rank: PHOTO_CATEGORIES.indexOf(category) });

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

describe("Chat photo sorting on upload", () => {
  const ts = Date.now();
  const original = {
    upload: uploader.streamUploadToCloudinary,
    isConfigured: classifier.isConfigured,
    classifyPhoto: classifier.classifyPhoto,
  };
  let photographer, client, photographerToken, clientToken;
  let classifyCalls;
  let classifyImpl;

  const tokenFor = (user) => jwt.sign(
    { id: user._id, userId: user._id, role: user.role },
    process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET,
    { expiresIn: "10m" }
  );

  const upload = (token, fields = {}) => {
    let req = request(app).post("/api/v1/chat/upload-image").set("Authorization", `Bearer ${token}`);
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    return req.attach("image", PNG, { filename: "photo.png", contentType: "image/png" });
  };

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    photographer = await User.create({ fullName: "Sort Photographer", email: `sort_p_${ts}@test.com`, password: "password123", role: "photographer", isEmailVerified: true });
    client = await User.create({ fullName: "Sort Client", email: `sort_c_${ts}@test.com`, password: "password123", role: "client", isEmailVerified: true });
    photographerToken = tokenFor(photographer);
    clientToken = tokenFor(client);

    uploader.streamUploadToCloudinary = async () => ({
      secure_url: `https://res.cloudinary.com/test-cloud/image/upload/chat_${Date.now()}.jpg`,
      public_id: "chat_test", format: "jpg", width: 1, height: 1, bytes: PNG.length,
    });
    classifier.isConfigured = () => true;
    classifier.classifyPhoto = (url) => { classifyCalls.push(url); return classifyImpl(url); };
  });

  beforeEach(() => {
    classifyCalls = [];
    classifyImpl = async () => ({ subjects: "solo", framing: "half", confidence: 0.95 });
  });

  after(async () => {
    uploader.streamUploadToCloudinary = original.upload;
    classifier.isConfigured = original.isConfigured;
    classifier.classifyPhoto = original.classifyPhoto;
    delete process.env.CHAT_PHOTO_CLASSIFY_TIMEOUT_MS;
    await User.deleteMany({ _id: { $in: [photographer._id, client._id] } });
    await mongoose.disconnect();
  });

  for (const [subjects, framing] of [["solo", "half"], ["solo", "full"], ["couple", "half"], ["couple", "full"]]) {
    it(`labels a confident ${subjects} ${framing}-body photo as ${subjects}_${framing}`, async () => {
      classifyImpl = async () => ({ subjects, framing, confidence: 0.9 });
      const res = await upload(photographerToken, { classify: "true" });
      assert.strictEqual(res.status, 201, JSON.stringify(res.body));
      assert.deepStrictEqual(res.body.data.deliverySort, sortOf(`${subjects}_${framing}`, null));
      assert.strictEqual(classifyCalls.length, 1);
      assert.strictEqual(classifyCalls[0], res.body.data.url, "classifies exactly the photo it just uploaded");
    });
  }

  it("ranks photos in the album delivery order", () => {
    assert.deepStrictEqual(["solo_half", "solo_full", "couple_half", "couple_full", "unsorted"].map((c) => PHOTO_CATEGORIES.indexOf(c)), [0, 1, 2, 3, 4]);
  });

  it("waits out a short rate limit and retries instead of giving up", async () => {
    let calls = 0;
    classifyImpl = async () => {
      calls++;
      if (calls === 1) throw new classifier.ClassifierError("limited", { retryAfterMs: 300 });
      return { subjects: "couple", framing: "half", confidence: 0.9 };
    };
    const res = await upload(photographerToken, { classify: "true" });
    assert.strictEqual(res.status, 201);
    assert.deepStrictEqual(res.body.data.deliverySort, sortOf("couple_half", null));
    assert.strictEqual(calls, 2);
  });

  it("leaves groups and unsure photos unsorted", async () => {
    classifyImpl = async () => ({ subjects: "other", framing: "full", confidence: 0.99 });
    let res = await upload(photographerToken, { classify: "true" });
    assert.deepStrictEqual(res.body.data.deliverySort, sortOf("unsorted", "other"));

    classifyImpl = async () => ({ subjects: "couple", framing: "full", confidence: 0.4 });
    res = await upload(photographerToken, { classify: "true" });
    assert.deepStrictEqual(res.body.data.deliverySort, sortOf("unsorted", "low_confidence"));
  });

  it("still uploads when the classifier fails, is rate-limited or times out", async () => {
    classifyImpl = async () => { throw new classifier.ClassifierError("boom"); };
    let res = await upload(photographerToken, { classify: "true" });
    assert.strictEqual(res.status, 201);
    assert.ok(res.body.data.url);
    assert.deepStrictEqual(res.body.data.deliverySort, sortOf("unsorted", "error"));

    classifyImpl = async () => { throw new classifier.ClassifierError("limited", { retryAfterMs: 3600000 }); };
    res = await upload(photographerToken, { classify: "true" });
    assert.strictEqual(res.status, 201);
    assert.deepStrictEqual(res.body.data.deliverySort, sortOf("unsorted", "busy"));

    classifyImpl = () => new Promise(() => {}); // never answers
    const started = Date.now();
    res = await upload(photographerToken, { classify: "true" });
    assert.strictEqual(res.status, 201);
    assert.deepStrictEqual(res.body.data.deliverySort, sortOf("unsorted", "timeout"));
    assert.ok(Date.now() - started < 8000, "gives up after the per-photo budget");
  });

  it("reports not_configured instead of calling a missing classifier", async () => {
    classifier.isConfigured = () => false;
    try {
      const res = await upload(photographerToken, { classify: "true" });
      assert.strictEqual(res.status, 201);
      assert.deepStrictEqual(res.body.data.deliverySort, sortOf("unsorted", "not_configured"));
      assert.strictEqual(classifyCalls.length, 0);
    } finally {
      classifier.isConfigured = () => true;
    }
  });

  it("does not classify unless asked", async () => {
    const res = await upload(photographerToken);
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.data.deliverySort, undefined);
    assert.strictEqual(classifyCalls.length, 0);
  });

  it("never classifies for clients (no vision-model cost), but still uploads", async () => {
    const res = await upload(clientToken, { classify: "true" });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.data.deliverySort, undefined);
    assert.strictEqual(classifyCalls.length, 0);
  });
});
