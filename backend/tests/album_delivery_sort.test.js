const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

process.env.PHOTO_CLASSIFY_RETRY_DELAY_MS = "0";

const app = require("../server");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Album = require("../models/Album");
const Notification = require("../models/Notification");
const photoClassifier = require("../services/photoClassifier");
const {
  categoryFromClassification,
  orderPhotos,
  autoOrder,
  deliveryBlocker,
} = require("../utils/deliverySort");
const albumSort = require("../services/albumSortService");

// ------------------------------------------------------------
// Pure ordering rules
// ------------------------------------------------------------
describe("Delivery sort rules", () => {
  it("maps confident solo/couple + half/full results to categories", () => {
    assert.deepStrictEqual(categoryFromClassification({ subjects: "solo", framing: "half", confidence: 0.9 }, 0.7), { category: "solo_half", reason: null });
    assert.deepStrictEqual(categoryFromClassification({ subjects: "couple", framing: "full", confidence: 0.7 }, 0.7), { category: "couple_full", reason: null });
  });

  it("sends low-confidence, 'other', and missing results to unsorted with a reason", () => {
    assert.deepStrictEqual(categoryFromClassification({ subjects: "solo", framing: "full", confidence: 0.69 }, 0.7), { category: "unsorted", reason: "low_confidence" });
    assert.deepStrictEqual(categoryFromClassification({ subjects: "other", framing: "full", confidence: 0.99 }, 0.7), { category: "unsorted", reason: "other" });
    assert.deepStrictEqual(categoryFromClassification({ subjects: "couple", framing: "other", confidence: 0.99 }, 0.7), { category: "unsorted", reason: "other" });
    assert.deepStrictEqual(categoryFromClassification(null, 0.7), { category: "unsorted", reason: "error" });
  });

  it("orders solo half, solo full, couple half, couple full, then unsorted, keeping order within groups", () => {
    const photos = [
      { _id: "a", uploadIndex: 0, category: "couple_full" },
      { _id: "b", uploadIndex: 1, category: "unsorted" },
      { _id: "c", uploadIndex: 2, category: "solo_full" },
      { _id: "d", uploadIndex: 3, category: "solo_half" },
      { _id: "e", uploadIndex: 4, category: "couple_half" },
      { _id: "f", uploadIndex: 5, category: "solo_half" },
      { _id: "g", uploadIndex: 6, category: "couple_full" },
    ];
    // Shuffled input: autoOrder must fall back to uploadIndex within groups.
    const result = autoOrder([photos[6], photos[3], photos[0], photos[5], photos[1], photos[4], photos[2]]);
    assert.deepStrictEqual(result.map((r) => r.id), ["d", "f", "c", "e", "a", "g", "b"]);
    assert.deepStrictEqual(result.map((r) => r.sortIndex), [0, 1, 2, 3, 4, 5, 6]);
  });

  it("keeps the caller's within-group order for manual reordering", () => {
    const result = orderPhotos([
      { id: "x", category: "solo_half" },
      { id: "y", category: "solo_full" },
      { id: "z", category: "solo_half" },
      { id: "w", category: "bogus" },
    ]);
    assert.deepStrictEqual(result.map((r) => `${r.id}:${r.category}`), ["x:solo_half", "z:solo_half", "y:solo_full", "w:unsorted"]);
  });

  it("blocks sending below 20 photos or with any unsorted photo", () => {
    const sorted = (n) => Array.from({ length: n }, () => ({ category: "solo_half" }));
    assert.match(deliveryBlocker(sorted(19)), /At least 20 photos/);
    assert.match(deliveryBlocker([...sorted(20), { category: "unsorted" }]), /1 photo\(s\) are still Unsorted/);
    assert.strictEqual(deliveryBlocker(sorted(20)), null);
  });
});

// ------------------------------------------------------------
// API flow: upload -> sort -> review -> send
// ------------------------------------------------------------
describe("Album delivery API", () => {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "pixelmatch_jwt_super_secret_key_2026";
  const ts = Date.now();
  const original = { classifyPhoto: photoClassifier.classifyPhoto, isConfigured: photoClassifier.isConfigured };
  let client, contractor, freelancer, booking;
  let clientToken, contractorToken, freelancerToken;
  const calls = new Map();

  // Upload order deliberately interleaves categories.
  const LABELS = [
    "couple_full", "solo_half", "solo_full", "couple_half", "other", "solo_half",
    "couple_full", "solo_full", "couple_half", "solo_half", "lowconf", "couple_half",
    "solo_full", "couple_full", "solo_half", "retry_ok", "couple_half", "solo_full",
    "couple_full", "solo_half", "fail", "couple_half",
  ];
  const urlFor = (i) => `https://res.cloudinary.com/pixelmatch/image/upload/v1/delivery_${ts}_${String(i).padStart(2, "0")}_${LABELS[i]}.jpg`;
  const labelOf = (url) => url.match(/_\d{2}_([a-z_]+)\.jpg$/)[1];

  const stubClassify = async (url) => {
    const label = labelOf(url);
    calls.set(url, (calls.get(url) || 0) + 1);
    if (label === "fail") throw new Error("upstream 500");
    if (label === "retry_ok") {
      // Six 429s exceed the normal retry budget (4) but not the rate-limit budget.
      if (calls.get(url) <= 6) throw new photoClassifier.ClassifierError("rate limited", { retryAfterMs: 0 });
      if (calls.get(url) === 7) throw new Error("transient");
      return { subjects: "couple", framing: "half", confidence: 0.95 };
    }
    if (label === "other") return { subjects: "other", framing: "full", confidence: 0.9 };
    if (label === "lowconf") return { subjects: "solo", framing: "half", confidence: 0.3 };
    const [subjects, framing] = label.split("_");
    return { subjects, framing, confidence: 0.92 };
  };

  const uploadUrls = (token, from, to) =>
    request(app)
      .post(`/api/v1/albums/${booking._id}/photos`)
      .set("Authorization", `Bearer ${token}`)
      .send({ photos: LABELS.slice(from, to).map((_, k) => ({ url: urlFor(from + k), title: `${from + k}_${LABELS[from + k]}` })) });

  const getAlbum = (token) => request(app).get(`/api/v1/albums/${booking._id}`).set("Authorization", `Bearer ${token}`);

  const waitForSort = async () => {
    for (let i = 0; i < 100; i++) {
      const res = await getAlbum(contractorToken);
      if (res.body.data.delivery.sorting.status !== "running") return res;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("sorting did not finish");
  };

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "pixelmatch" });
    }
    const mk = (tag, role, extra = {}) =>
      User.create({ fullName: `ADS ${tag}`, email: `ads_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true, ...extra });
    client = await mk("client", "client");
    contractor = await mk("contractor", "photographer");
    freelancer = await mk("freelancer", "photographer", { activeRole: "freelancer" });
    const sign = (u) => jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" });
    clientToken = sign(client);
    contractorToken = sign(contractor);
    freelancerToken = sign(freelancer);
    booking = await Booking.create({
      client: client._id,
      contractor: contractor._id,
      freelancers: [freelancer._id],
      eventDate: new Date(Date.now() - 86400000),
      eventType: "Delivery Sort Wedding",
      location: "Lahore",
      totalAmount: 1000,
      agreedPrice: 1000,
      status: "confirmed",
    });
    photoClassifier.classifyPhoto = stubClassify;
    photoClassifier.isConfigured = () => true;
  });

  after(async () => {
    Object.assign(photoClassifier, original);
    await Album.deleteMany({ booking: booking._id });
    await Notification.deleteMany({ recipient: client._id });
    await Booking.deleteMany({ _id: booking._id });
    await User.deleteMany({ email: new RegExp(`^ads_.*_${ts}@test\\.com$`) });
    await mongoose.disconnect();
  });

  it("stores 19 uploads as a private draft without delivering the booking", async () => {
    const r1 = await uploadUrls(contractorToken, 0, 10);
    const r2 = await uploadUrls(freelancerToken, 10, 19);
    assert.strictEqual(r1.status, 201);
    assert.strictEqual(r2.status, 201);

    const album = await Album.findOne({ booking: booking._id }).lean();
    assert.strictEqual(album.status, "draft");
    assert.strictEqual(album.photos.length, 19);
    assert.deepStrictEqual(album.photos.map((p) => p.uploadIndex), [...Array(19).keys()]);
    assert.strictEqual((await Booking.findById(booking._id)).status, "confirmed");

    const clientView = await getAlbum(clientToken);
    assert.strictEqual(clientView.status, 404);
  });

  it("rejects sorting and sending with fewer than 20 photos (400)", async () => {
    const sort = await request(app).post(`/api/v1/albums/${booking._id}/sort`).set("Authorization", `Bearer ${contractorToken}`);
    assert.strictEqual(sort.status, 400);
    assert.match(sort.body.message, /at least 20 photos/i);

    const send = await request(app).post(`/api/v1/albums/${booking._id}/deliver`).set("Authorization", `Bearer ${contractorToken}`);
    assert.strictEqual(send.status, 400);
    assert.match(send.body.message, /At least 20 photos.*currently 19/);
  });

  it("only lets the booking's photographer sort and send", async () => {
    await uploadUrls(contractorToken, 19, 22);
    for (const token of [clientToken, freelancerToken]) {
      const sort = await request(app).post(`/api/v1/albums/${booking._id}/sort`).set("Authorization", `Bearer ${token}`);
      const send = await request(app).post(`/api/v1/albums/${booking._id}/deliver`).set("Authorization", `Bearer ${token}`);
      assert.strictEqual(sort.status, 403);
      assert.strictEqual(send.status, 403);
    }
  });

  it("returns 503 when the classifier is not configured", async () => {
    photoClassifier.isConfigured = () => false;
    const res = await request(app).post(`/api/v1/albums/${booking._id}/sort`).set("Authorization", `Bearer ${contractorToken}`);
    photoClassifier.isConfigured = () => true;
    assert.strictEqual(res.status, 503);
    assert.strictEqual(res.body.code, "CLASSIFIER_UNAVAILABLE");
  });

  it("auto-sorts 22 photos into the delivery sequence, with unclassifiable photos last", async () => {
    const start = await request(app).post(`/api/v1/albums/${booking._id}/sort`).set("Authorization", `Bearer ${contractorToken}`);
    assert.strictEqual(start.status, 202);

    const res = await waitForSort();
    const { photos, delivery } = res.body.data;
    assert.strictEqual(delivery.sorting.status, "done");
    assert.strictEqual(delivery.sorting.total, 22);
    assert.strictEqual(delivery.sorting.processed, 22);
    assert.strictEqual(delivery.sorting.failed, 1);

    const idx = (p) => Number(p.title.split("_")[0]);
    const expected = (cat) => LABELS.map((l, i) => [l, i]).filter(([l]) => l === cat).map(([, i]) => i);
    const got = (cat) => photos.filter((p) => p.category === cat).map(idx);
    // retry_ok (index 15) succeeded after 6 rate limits + 1 transient error as couple_half.
    assert.deepStrictEqual(got("solo_half"), expected("solo_half"));
    assert.deepStrictEqual(got("solo_full"), expected("solo_full"));
    assert.deepStrictEqual(got("couple_half"), [...expected("couple_half"), 15].sort((a, b) => a - b));
    assert.deepStrictEqual(got("couple_full"), expected("couple_full"));
    assert.deepStrictEqual(got("unsorted"), [4, 10, 20]);
    assert.strictEqual(calls.get(urlFor(15)), 8);
    assert.strictEqual(calls.get(urlFor(20)), 5); // 1 try + 4 retries

    // Response order is the delivery sequence.
    const sequence = photos.map((p) => p.category);
    const rank = ["solo_half", "solo_full", "couple_half", "couple_full", "unsorted"];
    assert.deepStrictEqual(sequence, [...sequence].sort((a, b) => rank.indexOf(a) - rank.indexOf(b)));
    assert.deepStrictEqual(photos.map((p) => p.sortIndex), [...Array(22).keys()]);

    const reasons = Object.fromEntries(photos.filter((p) => p.category === "unsorted").map((p) => [idx(p), p.classification.reason]));
    assert.deepStrictEqual(reasons, { 4: "other", 10: "low_confidence", 20: "error" });
    assert.match(delivery.sendBlockedReason, /3 photo\(s\) are still Unsorted/);
  });

  it("blocks sending while any photo is Unsorted (400)", async () => {
    const res = await request(app).post(`/api/v1/albums/${booking._id}/deliver`).set("Authorization", `Bearer ${contractorToken}`);
    assert.strictEqual(res.status, 400);
    assert.match(res.body.message, /Unsorted/);
    assert.strictEqual((await Album.findOne({ booking: booking._id })).status, "draft");
  });

  it("rejects an order that does not list every photo exactly once", async () => {
    const { photos } = (await getAlbum(contractorToken)).body.data;
    const partial = photos.slice(1).map((p) => ({ photoId: p._id, category: p.category }));
    const r1 = await request(app).put(`/api/v1/albums/${booking._id}/order`).set("Authorization", `Bearer ${contractorToken}`).send({ photos: partial });
    assert.strictEqual(r1.status, 400);

    const bad = photos.map((p) => ({ photoId: p._id, category: "group_shot" }));
    const r2 = await request(app).put(`/api/v1/albums/${booking._id}/order`).set("Authorization", `Bearer ${contractorToken}`).send({ photos: bad });
    assert.strictEqual(r2.status, 400);
  });

  let finalOrder;
  it("saves manual moves and reordering, and the order persists", async () => {
    const { photos } = (await getAlbum(contractorToken)).body.data;
    // Move unsorted photos into categories; put photo 4 first in couple_full.
    const assign = { 4: "couple_full", 10: "solo_half", 20: "solo_full" };
    const edited = photos.map((p) => {
      const n = Number(p.title.split("_")[0]);
      return { photoId: p._id, category: assign[n] || p.category, n };
    });
    const four = edited.findIndex((e) => e.n === 4);
    const [moved] = edited.splice(four, 1);
    edited.unshift(moved);

    const res = await request(app)
      .put(`/api/v1/albums/${booking._id}/order`)
      .set("Authorization", `Bearer ${contractorToken}`)
      .send({ photos: edited.map(({ photoId, category }) => ({ photoId, category })) });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.unsortedCount, 0);
    assert.strictEqual(res.body.data.sendBlockedReason, null);

    const reloaded = (await getAlbum(contractorToken)).body.data.photos;
    finalOrder = reloaded.map((p) => String(p._id));
    const couples = reloaded.filter((p) => p.category === "couple_full").map((p) => Number(p.title.split("_")[0]));
    assert.strictEqual(couples[0], 4);
    assert.strictEqual(reloaded.find((p) => p.title.startsWith("4_")).categorySource, "manual");

    const db = await Album.findOne({ booking: booking._id }).lean();
    const dbOrder = [...db.photos].sort((a, b) => a.sortIndex - b.sortIndex).map((p) => String(p._id));
    assert.deepStrictEqual(dbOrder, finalOrder);
  });

  it("sends to the client: booking delivered, client notified, gallery visible in the saved order", async () => {
    const res = await request(app).post(`/api/v1/albums/${booking._id}/deliver`).set("Authorization", `Bearer ${contractorToken}`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.albumStatus, "delivered");
    assert.strictEqual((await Booking.findById(booking._id)).status, "delivered");

    const note = await Notification.findOne({ recipient: client._id, "data.bookingId": booking._id });
    assert.ok(note, "client should receive a delivery notification");

    const clientView = await getAlbum(clientToken);
    assert.strictEqual(clientView.status, 200);
    assert.strictEqual(clientView.body.data.delivery, undefined);
    assert.deepStrictEqual(clientView.body.data.photos.map((p) => String(p._id)), finalOrder);
  });

  it("rejects further uploads, sorting, or a second send once delivered (409)", async () => {
    const up = await uploadUrls(contractorToken, 0, 1);
    const again = await request(app).post(`/api/v1/albums/${booking._id}/deliver`).set("Authorization", `Bearer ${contractorToken}`);
    assert.strictEqual(up.status, 409);
    assert.strictEqual(again.status, 409);
  });
});

// ------------------------------------------------------------
// Sort job robustness: provider quota and runs that outlive the draft
// ------------------------------------------------------------
describe("Album sort job robustness", () => {
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "pixelmatch_jwt_super_secret_key_2026";
  const ts = Date.now();
  const original = { classifyPhoto: photoClassifier.classifyPhoto, isConfigured: photoClassifier.isConfigured };
  let client, contractor, token;
  const bookings = [];

  const makeAlbum = async (n) => {
    const booking = await Booking.create({
      client: client._id, contractor: contractor._id, eventDate: new Date(Date.now() - 86400000),
      eventType: "Robustness", location: "Lahore", totalAmount: 1, agreedPrice: 1, status: "confirmed",
    });
    bookings.push(booking._id);
    const res = await request(app)
      .post(`/api/v1/albums/${booking._id}/photos`)
      .set("Authorization", `Bearer ${token}`)
      .send({ photos: Array.from({ length: n }, (_, i) => ({ url: `https://res.cloudinary.com/pixelmatch/image/upload/v1/rob_${ts}_${booking._id}_${i}.jpg`, title: String(i) })) });
    assert.strictEqual(res.status, 201);
    return booking._id;
  };
  const startSort = (id) => request(app).post(`/api/v1/albums/${id}/sort`).set("Authorization", `Bearer ${token}`);
  const waitIdle = async (id) => {
    for (let i = 0; i < 200; i++) {
      const a = await Album.findOne({ booking: id }).lean();
      if (a.sorting.status !== "running") return a;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("sort did not finish");
  };

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "pixelmatch" });
    }
    client = await User.create({ fullName: "ROB client", email: `rob_client_${ts}@test.com`, password: "password123", role: "client", isEmailVerified: true });
    contractor = await User.create({ fullName: "ROB contractor", email: `rob_contractor_${ts}@test.com`, password: "password123", role: "photographer", isEmailVerified: true });
    token = jwt.sign({ userId: contractor._id, role: contractor.role }, secret, { expiresIn: "1h" });
    photoClassifier.isConfigured = () => true;
  });

  after(async () => {
    Object.assign(photoClassifier, original);
    await Album.deleteMany({ booking: { $in: bookings } });
    await Booking.deleteMany({ _id: { $in: bookings } });
    await User.deleteMany({ email: new RegExp(`^rob_.*_${ts}@test\.com$`) });
    await mongoose.disconnect();
  });

  const QUOTA_WAIT_MS = 5 * 60 * 1000;
  // First `okCount` calls succeed as solo_half, then the provider reports a long quota wait.
  const quotaAfter = (okCount) => {
    const state = { calls: 0 };
    photoClassifier.classifyPhoto = async () => {
      state.calls++;
      if (state.calls > okCount) throw new photoClassifier.ClassifierError("daily quota", { retryAfterMs: QUOTA_WAIT_MS });
      return { subjects: "solo", framing: "half", confidence: 0.9 };
    };
    return state;
  };
  const coupleFull = () => {
    const state = { calls: 0 };
    photoClassifier.classifyPhoto = async () => {
      state.calls++;
      return { subjects: "couple", framing: "full", confidence: 0.9 };
    };
    return state;
  };
  const makeResumeDue = (id) => Album.updateOne({ booking: id }, { $set: { "sorting.resumeAt": new Date(Date.now() - 1000) } });
  const waitStatus = async (id, status) => {
    for (let i = 0; i < 200; i++) {
      const a = await Album.findOne({ booking: id }).lean();
      if (a.sorting.status === status) return a;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`sort never reached ${status}`);
  };

  it("pauses on a long provider quota wait, keeps sorted photos, and resumes the rest automatically", async () => {
    const id = await makeAlbum(20);
    const first = quotaAfter(5);
    const before = Date.now();
    assert.strictEqual((await startSort(id)).status, 202);
    const paused = await waitIdle(id);
    assert.strictEqual(paused.sorting.status, "paused");
    assert.match(paused.sorting.error, /sorted automatically/);
    assert.strictEqual(first.calls, 6, "the run must stop at the first quota error, not retry every photo");
    assert.strictEqual(paused.photos.filter((p) => p.category === "solo_half").length, 5);
    assert.strictEqual(paused.sorting.autoResumes, 1);
    const resumeIn = new Date(paused.sorting.resumeAt).getTime() - before;
    assert.ok(resumeIn >= QUOTA_WAIT_MS && resumeIn < QUOTA_WAIT_MS + 5000, "resumes when the provider said the limit resets");

    // The client still cannot see a paused draft, and the photographer can review it.
    const view = await request(app).get(`/api/v1/albums/${id}`).set("Authorization", `Bearer ${token}`);
    assert.strictEqual(view.body.data.delivery.sorting.status, "paused");
    assert.strictEqual(view.body.data.delivery.sortRunning, false);

    const albumId = paused._id;
    assert.strictEqual(await albumSort.resumeSort(albumId), false, "does nothing before resumeAt");

    const second = coupleFull();
    await makeResumeDue(id);
    assert.strictEqual(await albumSort.resumeSort(albumId), true);
    const resumed = await Album.findOne({ booking: id }).lean();
    assert.strictEqual(resumed.sorting.status, "done");
    assert.strictEqual(resumed.sorting.resumeAt, null);
    assert.strictEqual(second.calls, 15, "only the unfinished photos are classified again");
    assert.strictEqual(resumed.photos.filter((p) => p.category === "solo_half").length, 5);
    assert.strictEqual(resumed.photos.filter((p) => p.category === "couple_full").length, 15);
    assert.deepStrictEqual(resumed.photos.map((p) => p.sortIndex).sort((a, b) => a - b), [...Array(20).keys()]);
  });

  it("stops pausing after PHOTO_SORT_AUTO_RESUME_MAX automatic resumes and asks for a manual Sort", async () => {
    process.env.PHOTO_SORT_AUTO_RESUME_MAX = "1";
    try {
      const id = await makeAlbum(20);
      quotaAfter(2);
      await startSort(id);
      const paused = await waitIdle(id);
      assert.strictEqual(paused.sorting.status, "paused");

      quotaAfter(2);
      await makeResumeDue(id);
      await albumSort.resumeSort(paused._id);
      const stopped = await Album.findOne({ booking: id }).lean();
      assert.strictEqual(stopped.sorting.status, "failed");
      assert.match(stopped.sorting.error, /try Sort again later/);
      assert.strictEqual(stopped.sorting.resumeAt, null);
      assert.strictEqual(stopped.photos.filter((p) => p.category === "solo_half").length, 4);

      // Pressing Sort again starts a fresh budget.
      quotaAfter(1);
      await startSort(id);
      const again = await waitIdle(id);
      assert.strictEqual(again.sorting.status, "paused");
      assert.strictEqual(again.sorting.autoResumes, 1);
    } finally {
      delete process.env.PHOTO_SORT_AUTO_RESUME_MAX;
    }
  });

  it("lets the photographer Sort or Send while paused; the pending resume then does nothing", async () => {
    const id = await makeAlbum(20);
    quotaAfter(3);
    await startSort(id);
    const paused = await waitIdle(id);
    assert.strictEqual(paused.sorting.status, "paused");

    // Manual Sort during the pause takes over.
    coupleFull();
    assert.strictEqual((await startSort(id)).status, 202);
    const sorted = await waitIdle(id);
    assert.strictEqual(sorted.sorting.status, "done");
    await makeResumeDue(id);
    assert.strictEqual(await albumSort.resumeSort(sorted._id), false);

    // A paused album that gets sent is never touched by the resume.
    const id2 = await makeAlbum(20);
    quotaAfter(0);
    await startSort(id2);
    const paused2 = await waitIdle(id2);
    await Album.updateOne({ booking: id2 }, { $set: { status: "delivered", "sorting.resumeAt": new Date(Date.now() - 1000) } });
    let called = false;
    photoClassifier.classifyPhoto = async () => { called = true; return { subjects: "solo", framing: "half", confidence: 0.9 }; };
    assert.strictEqual(await albumSort.resumeSort(paused2._id), false);
    assert.strictEqual(called, false);
  });

  it("finishes on a fallback provider without pausing when the primary hits its daily limit", async () => {
    const id = await makeAlbum(20);
    const env = { ...process.env };
    const realFetch = global.fetch;
    const used = { primary: 0, fallback: 0 };
    process.env.GROQ_API_KEY = "primary-key";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_API_KEY = "fallback-key";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_MODEL = "fallback/vision";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_BASE_URL = "https://fallback.example/v1";
    global.fetch = async (url, init) => {
      const fallback = String(url).startsWith("https://fallback.example/");
      const reply = (status, body, headers = {}) => ({
        ok: status === 200, status, headers: new Headers(headers),
        text: async () => JSON.stringify(body), json: async () => body,
      });
      if (!fallback && ++used.primary > 3) {
        return reply(429, { error: { message: "tokens per day. Please try again in 2h0m0s." } });
      }
      if (fallback) used.fallback++;
      const content = JSON.stringify({ subjects: fallback ? "couple" : "solo", framing: "half", confidence: 0.9 });
      return reply(200, { choices: [{ message: { content }, finish_reason: "stop" }] });
    };
    photoClassifier.classifyPhoto = original.classifyPhoto;
    photoClassifier.resetProviderState();
    try {
      assert.strictEqual((await startSort(id)).status, 202);
      const done = await waitIdle(id);
      assert.strictEqual(done.sorting.status, "done");
      assert.strictEqual(done.sorting.resumeAt, null);
      assert.strictEqual(done.photos.filter((p) => p.category === "solo_half").length, 3);
      assert.strictEqual(done.photos.filter((p) => p.category === "couple_half").length, 17);
      assert.strictEqual(used.primary, 4, "the held primary is not called again after its daily limit");
      assert.strictEqual(used.fallback, 17);
      assert.match(done.photos.find((p) => p.category === "couple_half").classification.provider, /^fallback1 /);
    } finally {
      global.fetch = realFetch;
      photoClassifier.resetProviderState();
      for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
      Object.assign(process.env, env);
    }
  });

  it("re-arms paused sorts after a server restart", async () => {
    const id = await makeAlbum(20);
    quotaAfter(4);
    await startSort(id);
    await waitIdle(id);
    await makeResumeDue(id);

    const done = coupleFull();
    const count = await albumSort.resumePausedSorts();
    assert.ok(count >= 1);
    const finished = await waitStatus(id, "done");
    assert.strictEqual(done.calls, 16);
    assert.strictEqual(finished.photos.filter((p) => p.category === "couple_full").length, 16);
  });

  it("stops at the first fatal provider error (bad key or model) instead of dumping every photo into Unsorted", async () => {
    const id = await makeAlbum(20);
    let calls = 0;
    photoClassifier.classifyPhoto = async () => {
      calls++;
      throw new photoClassifier.ClassifierError("HTTP 404", { retryable: false, fatal: true });
    };
    assert.strictEqual((await startSort(id)).status, 202);
    const stopped = await waitIdle(id);
    assert.strictEqual(stopped.sorting.status, "failed");
    assert.match(stopped.sorting.error, /not set up correctly/);
    assert.strictEqual(calls, 1, "a fatal error must not be retried or repeated per photo");
    assert.strictEqual(stopped.sorting.failed, 0);
  });

  it("never modifies an album that stopped being a draft while a run was in flight", async () => {
    const id = await makeAlbum(20);
    let release;
    const gate = new Promise((r) => (release = r));
    photoClassifier.classifyPhoto = async () => {
      await gate;
      return { subjects: "couple", framing: "full", confidence: 0.9 };
    };
    assert.strictEqual((await startSort(id)).status, 202);
    await new Promise((r) => setTimeout(r, 50));
    // Simulate the album being sent while the job is still waiting on the provider.
    await Album.updateOne({ booking: id }, { $set: { status: "delivered" } });
    release();
    await new Promise((r) => setTimeout(r, 200));

    const album = await Album.findOne({ booking: id }).lean();
    assert.strictEqual(album.status, "delivered");
    assert.ok(album.photos.every((p) => p.category === "unsorted" && p.classification.status === "pending"));
    assert.strictEqual(album.sorting.processed, 0);
  });
});
