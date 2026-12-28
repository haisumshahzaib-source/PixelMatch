// ============================================================
// PixelMatch - Live home feed (feed:update)
// Changes to what the public feed shows are broadcast (ids only,
// coalesced); unrelated changes stay quiet.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const realtime = require("../utils/realtime");
const feed = require("../utils/feedBroadcast");

describe("Live home feed", () => {
  const ts = Date.now();
  const sent = [];
  let user, profile;

  // Flush the coalescing window right away and return what was broadcast.
  const flushed = () => { feed._flushNow(); const out = sent.splice(0); return out; };

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_feed_live_test");
    }
    realtime.setIo({
      emit: (event, payload) => sent.push({ event, payload }),
      to: () => ({ emit: () => {} }),
    });
    user = await User.create({ fullName: "Feed Live", email: `fl_${ts}@test.com`, password: "password123", role: "photographer", isEmailVerified: true });
    profile = await PhotographerProfile.create({ user: user._id, location: { city: "", country: "Pakistan" } });
    user.photographerProfile = profile._id;
    await user.save();
    flushed();
  });

  after(async () => {
    realtime.setIo(null);
    await PhotographerProfile.deleteMany({ user: user._id });
    await User.deleteMany({ _id: user._id });
    await mongoose.disconnect();
  });

  it("broadcasts ids only when a new photographer profile is created", async () => {
    const other = await PhotographerProfile.create({ user: new mongoose.Types.ObjectId() });
    const out = flushed();
    assert.strictEqual(out.length, 1);
    assert.strictEqual(out[0].event, "feed:update");
    assert.deepStrictEqual(Object.keys(out[0].payload).sort(), ["at", "photographerIds"]);
    assert.ok(out[0].payload.photographerIds.includes(String(other._id)));
    await PhotographerProfile.deleteOne({ _id: other._id });
    flushed();
  });

  it("broadcasts when a profile edit changes what the feed shows (save)", async () => {
    profile.bio = "Wedding photographer in Lahore";
    profile.basePrice = 25000;
    await profile.save();
    const out = flushed();
    assert.strictEqual(out.length, 1);
    assert.deepStrictEqual(out[0].payload.photographerIds, [String(profile._id)]);
  });

  it("broadcasts on query updates such as verification and ratings", async () => {
    await PhotographerProfile.findByIdAndUpdate(profile._id, { verificationStatus: "VERIFIED" });
    await PhotographerProfile.updateOne({ _id: profile._id }, { $set: { averageRating: 4.5 }, $inc: { totalReviews: 1 } });
    const out = flushed();
    assert.strictEqual(out.length, 1, "a burst is coalesced into one broadcast");
    assert.deepStrictEqual(out[0].payload.photographerIds, [String(profile._id)]);
  });

  it("stays quiet for changes the feed does not show", async () => {
    await PhotographerProfile.updateOne({ _id: profile._id }, { $set: { verificationNote: "internal" } });
    profile.verificationNote = "internal 2";
    await profile.save();
    user.lastLogin = new Date();
    await user.save();
    assert.strictEqual(flushed().length, 0);
  });

  it("broadcasts when the photographer's name, avatar or suspension changes", async () => {
    user.fullName = "Feed Live Renamed";
    await user.save();
    await User.findByIdAndUpdate(user._id, { isSuspended: true });
    const out = flushed();
    assert.strictEqual(out.length, 1);
    assert.ok(out[0].payload.photographerIds.includes(String(profile._id)));
  });

  it("does not broadcast for clients' account changes", async () => {
    const client = await User.create({ fullName: "Client", email: `flc_${ts}@test.com`, password: "password123", role: "client", isEmailVerified: true });
    client.fullName = "Client Renamed";
    await client.save();
    await User.findByIdAndUpdate(client._id, { avatar: "x.png" });
    assert.strictEqual(flushed().length, 0);
    await User.deleteOne({ _id: client._id });
  });

  it("still saves when no socket server is running", async () => {
    realtime.setIo(null);
    profile.bio = "No socket server here";
    await profile.save();
    assert.ok(profile._id);
  });
});
