// ============================================================
// PixelMatch - Seed profile pictures
// scripts/seed-avatars.js only replaces placeholder pictures on seeded
// accounts (and the demo freelancer); real accounts and uploaded photos stay.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

process.env.DEMO_FREELANCER_EMAIL = `seedav_f_${Date.now()}@test.com`;

const User = require("../models/User");
const { applySeedAvatars } = require("../scripts/seed-avatars");
const { AVATARS, seedAvatarFor, isPlaceholderAvatar } = require("../utils/seedAvatars");
const { CLIENTS, PHOTOGRAPHERS, emailFor } = require("../scripts/seed-users");

describe("Seed profile pictures", () => {
  const [placeholderEmail, ownPhotoEmail, realEmail] = Object.keys(AVATARS).filter((k) => k !== "demo:freelancer");
  const created = [];

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    await User.deleteMany({ email: { $in: [placeholderEmail, ownPhotoEmail, realEmail, process.env.DEMO_FREELANCER_EMAIL] } });
    const base = { password: "password123", role: "client", isEmailVerified: true };
    created.push(
      await User.create({ ...base, fullName: "Seed Placeholder", email: placeholderEmail, isSeedAccount: true, avatar: "https://ui-avatars.com/api/?name=S+P" }),
      await User.create({ ...base, fullName: "Seed Own Photo", email: ownPhotoEmail, isSeedAccount: true, avatar: "https://res.cloudinary.com/x/image/upload/me.jpg" }),
      await User.create({ ...base, fullName: "Real Person", email: realEmail, avatar: "https://ui-avatars.com/api/?name=R+P" }),
      await User.create({ ...base, role: "photographer", fullName: "Demo Freelancer", email: process.env.DEMO_FREELANCER_EMAIL, avatar: "https://api.dicebear.com/7.x/initials/png?seed=D" }),
    );
  });

  after(async () => {
    await User.deleteMany({ _id: { $in: created.map((u) => u._id) } });
    delete process.env.DEMO_FREELANCER_EMAIL;
    await mongoose.disconnect();
  });

  it("has a picture for every seeded account and the demo freelancer", () => {
    const emails = [...CLIENTS.map((r, i) => emailFor(r[0], r[1], r[2], i)), ...PHOTOGRAPHERS.map((r, j) => emailFor(r[0], r[1], r[2], CLIENTS.length + j))];
    for (const e of emails) assert.match(seedAvatarFor(e) || "", /^https:\/\/res\.cloudinary\.com\/.+\/pixelmatch\/seed-avatars\//, e);
    assert.ok(AVATARS["demo:freelancer"]);
    assert.strictEqual(new Set(Object.values(AVATARS)).size, Object.keys(AVATARS).length, "no face is used twice");
  });

  it("dry run writes nothing", async () => {
    const counts = await applySeedAvatars({ apply: false });
    assert.ok(counts.updated >= 2);
    const u = await User.findOne({ email: placeholderEmail });
    assert.ok(isPlaceholderAvatar(u.avatar));
  });

  it("replaces placeholders only on seeded accounts and the demo freelancer", async () => {
    await applySeedAvatars({ apply: true });
    assert.strictEqual((await User.findOne({ email: placeholderEmail })).avatar, AVATARS[placeholderEmail]);
    assert.strictEqual((await User.findOne({ email: ownPhotoEmail })).avatar, "https://res.cloudinary.com/x/image/upload/me.jpg", "uploaded photo kept");
    assert.ok(isPlaceholderAvatar((await User.findOne({ email: realEmail })).avatar), "real account untouched");
    assert.strictEqual((await User.findOne({ email: process.env.DEMO_FREELANCER_EMAIL })).avatar, AVATARS["demo:freelancer"]);
    const again = await applySeedAvatars({ apply: true });
    assert.strictEqual(again.updated, 0, "idempotent");
  });
});
