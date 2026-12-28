// ============================================================
// PixelMatch - AI integration tests (no MongoDB / Python needed)
// Runs the Node AI client + controllers against a stub of the AI service.
//   node --test tests/ai.test.js      (or: node tests/ai.test.js)
// ============================================================

const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const Module = require("module");

// ---- stub AI service ------------------------------------------------------------
const calls = [];
let analyzeHandler = null;
let recommendHandler = null;

const stub = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("latin1");
    const call = { method: req.method, path: req.url, headers: req.headers, raw };
    calls.push(call);
    const send = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    if (req.url === "/health") return send(200, { status: "ok", detector: { available: true } });
    if (req.url === "/analyze") return analyzeHandler(call, send);
    if (req.url === "/recommend") return recommendHandler(call, send, JSON.parse(raw));
    send(404, { detail: "nope" });
  });
});

const analysis = (tag, hex = "#E08C28") => ({
  dominantColors: [{ hex, ratio: 1 }], colorTemperature: { label: "warm", score: 0.4 },
  tags: [tag], tagScores: { [tag]: 0.8 }, sceneType: tag, confidence: 0.8,
});

// ---- model mocks (controllers require these; no database is used) --------------------
const profiles = [];
const updates = [];
let lastFilter = null;
const PhotographerProfile = {
  find(filter) {
    lastFilter = filter;
    const q = { sort: () => q, limit: () => q, populate: () => q, lean: async () => profiles };
    return q;
  },
  updateOne: async (...args) => { updates.push(args); return {}; },
};
const orig = Module._load;
Module._load = function (request, ...rest) {
  if (request === "../models/PhotographerProfile") return PhotographerProfile;
  return orig.call(this, request, ...rest);
};

const aiService = require("../services/aiService");
const aiController = require("../controllers/ai.controller");

const mockRes = () => {
  const r = { code: 200, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } };
  return r;
};
// minimal valid PNG (1x1)
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test.before(async () => {
  await new Promise((r) => stub.listen(0, "127.0.0.1", r));
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${stub.address().port}`;
  process.env.AI_SERVICE_COOLDOWN_MS = "60000";
});
test.after(() => { stub.close(); });
test.beforeEach(() => {
  calls.length = 0; updates.length = 0; profiles.length = 0; lastFilter = null;
  aiService._resetForTests();
  delete process.env.AI_SERVICE_API_KEY;
  delete process.env.AI_SERVICE_ENABLED;
  analyzeHandler = (call, send) => send(200, analysis("Portrait"));
});

test("analyzeBuffer posts multipart `file`, sends API key, returns stored shape", async () => {
  process.env.AI_SERVICE_API_KEY = "secret";
  const out = await aiService.analyzeBuffer(PNG, { filename: "a.png", mimeType: "image/png" });
  assert.match(calls[0].headers["content-type"], /^multipart\/form-data/);
  assert.match(calls[0].raw, /name="file"; filename="a\.png"/);
  assert.strictEqual(calls[0].headers["x-api-key"], "secret");
  assert.deepStrictEqual(out.tags, ["Portrait"]);
  assert.ok(out.analyzedAt instanceof Date);
});

test("analyzeUrl sends the url field and refuses non-http(s) locally", async () => {
  await aiService.analyzeUrl("https://res.cloudinary.com/x/y.jpg");
  assert.match(calls[0].raw, /name="url"\r\n\r\nhttps:\/\/res\.cloudinary\.com\/x\/y\.jpg/);
  await assert.rejects(aiService.analyzeUrl("file:///etc/passwd"), { status: 400, code: "AI_BAD_INPUT" });
  await assert.rejects(aiService.analyzeUrl("nonsense"), { status: 400 });
  assert.strictEqual(calls.length, 1, "bad URLs must not reach the service");
});

test("service errors are mapped without leaking internals", async () => {
  analyzeHandler = (c, send) => send(422, { detail: "Could not decode image" });
  await assert.rejects(aiService.analyzeBuffer(PNG), { status: 422, code: "AI_BAD_INPUT", message: "Could not decode image" });
  analyzeHandler = (c, send) => send(401, { detail: "Invalid or missing API key" });
  await assert.rejects(aiService.analyzeBuffer(PNG), { status: 502, code: "AI_MISCONFIGURED", message: "AI service is misconfigured." });
  analyzeHandler = (c, send) => send(500, { detail: "Traceback: /srv/secret/path" });
  await assert.rejects(aiService.analyzeBuffer(PNG), (e) => e.status === 502 && !/secret/.test(e.message));
  analyzeHandler = (c, send) => send(200, { unexpected: true });
  await assert.rejects(aiService.analyzeBuffer(PNG), { code: "AI_SERVICE_ERROR" });
});

test("unreachable service trips the cooldown so later calls fail fast", async () => {
  const saved = process.env.AI_SERVICE_URL;
  process.env.AI_SERVICE_URL = "http://127.0.0.1:1"; // nothing listens here
  try {
    await assert.rejects(aiService.analyzeBuffer(PNG), { status: 503, code: "AI_UNAVAILABLE" });
    process.env.AI_SERVICE_URL = saved; // even with a healthy URL, the cooldown short-circuits
    await assert.rejects(aiService.analyzeBuffer(PNG), { code: "AI_UNAVAILABLE" });
    assert.strictEqual(calls.length, 0);
    assert.strictEqual(await aiService.tryAnalyzeBuffer(PNG), null);
    const health = await aiService.health(); // health bypasses and resets the cooldown
    assert.strictEqual(health.status, "ok");
    assert.ok(await aiService.tryAnalyzeBuffer(PNG));
  } finally {
    process.env.AI_SERVICE_URL = saved;
  }
});

test("a restarted service is used again during the cooldown (throttled health check)", async () => {
  const saved = process.env.AI_SERVICE_URL;
  process.env.AI_SERVICE_URL = "http://127.0.0.1:1";
  process.env.AI_SERVICE_PROBE_INTERVAL_MS = "0";
  try {
    await assert.rejects(aiService.analyzeBuffer(PNG), { code: "AI_UNAVAILABLE" });
    // still down: the check fails quickly and the call is refused without reaching /analyze
    await assert.rejects(aiService.analyzeBuffer(PNG), { message: "AI service is temporarily unavailable." });
    process.env.AI_SERVICE_URL = saved; // service is back
    calls.length = 0;
    const result = await aiService.analyzeBuffer(PNG);
    assert.ok(result);
    assert.deepStrictEqual(calls.map((c) => c.path), ["/health", "/analyze"]);
  } finally {
    process.env.AI_SERVICE_URL = saved;
    delete process.env.AI_SERVICE_PROBE_INTERVAL_MS;
  }
});

test("AI_SERVICE_ENABLED=false disables calls", async () => {
  process.env.AI_SERVICE_ENABLED = "false";
  await assert.rejects(aiService.analyzeBuffer(PNG), { code: "AI_DISABLED" });
  assert.strictEqual(calls.length, 0);
});

test("POST /ai/analyze-image: file, url, and missing input", async () => {
  let res = mockRes();
  await aiController.analyzeImage({ file: { buffer: PNG, originalname: "p.png" }, body: {} }, res);
  assert.strictEqual(res.code, 200);
  assert.deepStrictEqual(res.body.data.tags, ["Portrait"]);

  res = mockRes();
  await aiController.analyzeImage({ body: { imageUrl: "https://example.com/a.jpg" } }, res);
  assert.strictEqual(res.code, 200);

  res = mockRes();
  await aiController.analyzeImage({ body: {} }, res);
  assert.strictEqual(res.code, 400);

  res = mockRes();
  await aiController.analyzeImage({ file: { buffer: Buffer.from("not an image"), originalname: "x.png" }, body: {} }, res);
  assert.strictEqual(res.code, 400);
});

test("POST /ai/recommend-photographers: lazy analysis, caching, ranking, enrichment", async () => {
  const user = (id, name) => ({ _id: id, fullName: name, avatar: null });
  profiles.push(
    { _id: "p1", user: user("u1", "Ayesha"), location: { city: "Lahore" }, categories: ["Wedding"], averageRating: 4.8, basePrice: 500,
      portfolio: [{ _id: "i1", url: "https://img/1.jpg" }, { _id: "i2", url: "https://img/2.jpg",
        aiAnalysis: { tags: ["Wedding"], tagScores: { Wedding: 0.9 }, dominantColors: [{ hex: "#FFFFFF", ratio: 1 }] } }] },
    { _id: "p2", user: user("u2", "Bilal"), location: { city: "Karachi" }, categories: ["Street"], averageRating: 4.1, basePrice: 300,
      portfolio: [{ _id: "i3", url: "https://img/3.jpg" }] },
    { _id: "p3", user: user("u3", "Empty"), portfolio: [{ _id: "i4", url: "https://img/4.jpg" }] },
  );
  analyzeHandler = (call, send) => {
    const url = /name="url"\r\n\r\n([^\r]+)/.exec(call.raw)?.[1];
    if (url === "https://img/4.jpg") return send(422, { detail: "Could not decode image" }); // p3 stays unanalyzable
    send(200, analysis(url === "https://img/3.jpg" ? "Street" : "Portrait"));
  };
  recommendHandler = (call, send, body) => {
    assert.ok(body.referenceFeatures && !body.referenceImageUrl, "reference sent as features");
    assert.strictEqual(body.limit, 30, "limit is clamped to 30");
    assert.deepStrictEqual(body.candidatePortfolios.map((c) => c.photographerId), ["p1", "p2"]);
    assert.strictEqual(body.candidatePortfolios[0].images.length, 2);
    send(200, { results: [
      { photographerId: "p2", score: 81.2, matchedTags: ["Portrait"], bestImageUrl: "https://img/3.jpg", imagesCompared: 1 },
      { photographerId: "p1", score: 40, matchedTags: [], bestImageUrl: "https://img/1.jpg", imagesCompared: 2 },
    ] });
  };

  const res = mockRes();
  await aiController.recommendPhotographers({
    file: { buffer: PNG, originalname: "ref.png" },
    body: { limit: "999", city: "lah.*", category: "Wed(ding" },
  }, res);

  assert.strictEqual(res.code, 200, JSON.stringify(res.body));
  assert.strictEqual(lastFilter.verificationStatus, "VERIFIED");
  assert.ok(lastFilter["location.city"] instanceof RegExp);
  assert.ok(!lastFilter["location.city"].test("Lahore"), "city input is escaped, not treated as a regex");
  assert.strictEqual(res.body.data.results[0].photographerId, "p2");
  assert.strictEqual(res.body.data.results[0].matchScore, 81.2);
  assert.strictEqual(res.body.data.results[0].name, "Bilal");
  assert.strictEqual(res.body.data.results[0].userId, "u2");
  assert.deepStrictEqual(res.body.data.meta, { candidatesConsidered: 3, candidatesScored: 2, imagesAnalyzedNow: 2, imagesPending: 1 });
  // fresh analyses were cached on the matching portfolio item
  assert.deepStrictEqual(updates.map((u) => u[0]).sort((a, b) => a["portfolio._id"].localeCompare(b["portfolio._id"])),
    [{ _id: "p1", "portfolio._id": "i1" }, { _id: "p2", "portfolio._id": "i3" }]);
  assert.ok(updates[0][1].$set["portfolio.$.aiAnalysis"].tags);
});

test("recommend: no analyzable portfolios -> empty list, service /recommend not called", async () => {
  recommendHandler = () => { throw new Error("must not be called"); };
  const res = mockRes();
  await aiController.recommendPhotographers({ file: { buffer: PNG, originalname: "r.png" }, body: {} }, res);
  assert.strictEqual(res.code, 200);
  assert.deepStrictEqual(res.body.data.results, []);
  assert.strictEqual(calls.filter((c) => c.path === "/recommend").length, 0);
});

test("recommend: missing image -> 400; service down -> 503", async () => {
  let res = mockRes();
  await aiController.recommendPhotographers({ body: {} }, res);
  assert.strictEqual(res.code, 400);

  process.env.AI_SERVICE_URL = "http://127.0.0.1:1";
  res = mockRes();
  await aiController.recommendPhotographers({ file: { buffer: PNG, originalname: "r.png" }, body: {} }, res);
  assert.strictEqual(res.code, 503);
  assert.strictEqual(res.body.errors.code, "AI_UNAVAILABLE");
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${stub.address().port}`;
});

test("mood board upload stores aiAnalysis and survives an AI outage", async () => {
  const sharp = require("sharp");
  const real = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#d08030" } }).jpeg().toBuffer();

  const board = { images: [], save: async function () { return this; } };
  const mocks = {
    "../models/MoodBoard": { findOne: async () => board, create: async () => board },
    "../models/Booking": { findById: async () => ({ client: "c1", contractor: "k1", status: "accepted", freelancers: [] }) },
    "../models/Notification": {},
    "../utils/cloudinaryUploader": {
      streamUploadToCloudinary: async () => ({ secure_url: "https://cdn/x.webp", public_id: "pid" }),
      deleteFromCloudinary: async () => {},
    },
  };
  const prev = Module._load;
  Module._load = function (request, ...rest) { return mocks[request] || prev.call(this, request, ...rest); };
  delete require.cache[require.resolve("../controllers/moodBoard.controller")];
  const ctrl = require("../controllers/moodBoard.controller");
  Module._load = prev;

  const upload = async (name) => {
    const res = mockRes();
    await ctrl.uploadImages({ user: { _id: "c1" }, params: { bookingId: "b1" },
      files: [{ originalname: name, buffer: Buffer.concat([real, Buffer.from(name)]) }] }, res);
    return res;
  };

  // The hash check and the added bytes keep each upload unique; magic bytes stay valid (JPEG).
  let res = await upload("one.jpg");
  assert.strictEqual(res.code, 207);
  assert.strictEqual(board.images.length, 1, JSON.stringify(res.body.data?.errors));
  assert.deepStrictEqual(board.images[0].aiAnalysis.tags, ["Portrait"]);
  assert.ok(calls.some((c) => c.path === "/analyze" && /name="file"/.test(c.raw)));

  process.env.AI_SERVICE_URL = "http://127.0.0.1:1";
  aiService._resetForTests();
  res = await upload("two.jpg");
  assert.strictEqual(board.images.length, 2, "upload must succeed with the AI service down");
  assert.strictEqual(board.images[1].aiAnalysis, undefined);
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${stub.address().port}`;
});
