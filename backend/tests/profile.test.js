// ============================================================
// PixelMatch - Profile CRUD, Equipment & Completeness Test Suite
// Covers: user profile update/avatar removal/deactivation,
// package + equipment CRUD, completeness checklist, and the
// PROFILE_INCOMPLETE messaging gate for photographers.
//
// Run: node tests/profile.test.js
// Uses a throwaway local DB (pixelmatch_profile_test), dropped on exit.
// ============================================================

process.env.CLOUDINARY_CLOUD_NAME = ""; // force the uploader's offline stub
process.env.CLOUDINARY_API_KEY = "";

const mongoose = require("mongoose");
const assert = require("assert");

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const photographerController = require("../controllers/photographer.controller");
const userController = require("../controllers/user.controller");
const chatController = require("../controllers/chat.controller");
const { ROLES } = require("../utils/constants");

const DB_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/pixelmatch_profile_test";

const mockRes = () => {
  let status = 200;
  let body = null;
  return {
    status(s) { status = s; return this; },
    json(b) { body = b; return this; },
    get code() { return status; },
    get body() { return body; },
  };
};
const call = async (fn, req) => {
  const res = mockRes();
  await fn({ params: {}, body: {}, query: {}, ...req }, res);
  return res;
};
const asReqUser = (u) => Object.assign(u, { id: u._id.toString() });

let passed = 0;
const test = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

(async () => {
  await mongoose.connect(DB_URI);
  await mongoose.connection.dropDatabase();

  const client = asReqUser(await User.create({
    fullName: "Test Client", email: "client@profile.test", password: "Password123", role: ROLES.CLIENT,
  }));
  const photogUser = asReqUser(await User.create({
    fullName: "Test Photog", email: "photog@profile.test", password: "Password123", role: ROLES.PHOTOGRAPHER,
  }));
  const profile = await PhotographerProfile.create({ user: photogUser._id });
  photogUser.photographerProfile = profile._id;
  await photogUser.save();

  console.log("User profile CRUD");
  await test("client can update name, phone and address", async () => {
    const r = await call(userController.updateProfile, {
      user: client, body: { fullName: "Renamed Client", phone: "0300", address: "Lahore" },
    });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.data.fullName, "Renamed Client");
    assert.strictEqual(r.body.data.address, "Lahore");
  });
  await test("blank name is rejected", async () => {
    const r = await call(userController.updateProfile, { user: client, body: { fullName: "   " } });
    assert.strictEqual(r.code, 400);
  });
  await test("avatar can be removed", async () => {
    await User.updateOne({ _id: client._id }, { avatar: "https://x/y.png" });
    const r = await call(userController.removeAvatar, { user: client });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.data.avatar, null);
  });

  console.log("Completeness + messaging gate");
  const conv = await Conversation.create({ participants: [photogUser._id, client._id] });
  await test("new photographer profile starts incomplete with all 7 steps open", async () => {
    const r = await call(photographerController.getMyCompleteness, { user: photogUser });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.data.isComplete, false);
    assert.strictEqual(r.body.data.total, 7);
    assert.strictEqual(r.body.data.completed, 0);
  });
  await test("incomplete photographer is blocked from sending with PROFILE_INCOMPLETE", async () => {
    const r = await call(chatController.sendMessage, {
      user: photogUser, body: { conversationId: conv._id.toString(), content: "hi" },
    });
    assert.strictEqual(r.code, 403);
    assert.strictEqual(r.body.code, "PROFILE_INCOMPLETE");
    assert.ok(Array.isArray(r.body.completeness.steps));
    assert.strictEqual(await Message.countDocuments({ conversation: conv._id }), 0);
  });
  await test("clients are never blocked", async () => {
    const r = await call(chatController.sendMessage, {
      user: client, body: { conversationId: conv._id.toString(), content: "hello" },
    });
    assert.strictEqual(r.code, 201);
  });

  console.log("Package CRUD");
  let packageId;
  await test("create package", async () => {
    const r = await call(photographerController.upsertPackage, {
      user: photogUser, body: { title: "Wedding Day", price: 50000, description: "8h" },
    });
    assert.strictEqual(r.code, 200);
    packageId = r.body.data[0]._id.toString();
  });
  await test("package without price is rejected", async () => {
    const r = await call(photographerController.upsertPackage, { user: photogUser, body: { title: "x" } });
    assert.strictEqual(r.code, 400);
  });
  await test("update package", async () => {
    const r = await call(photographerController.upsertPackage, {
      user: photogUser, body: { packageId, price: 60000 },
    });
    assert.strictEqual(r.body.data[0].price, 60000);
  });

  console.log("Equipment CRUD");
  let firstId;
  await test("equipment categories are served for the dropdown", async () => {
    const r = await call(photographerController.getEquipmentCategories, {});
    assert.ok(r.body.data.includes("Camera Body"));
  });
  await test("invalid category is rejected", async () => {
    const r = await call(photographerController.addEquipment, {
      user: photogUser, body: { name: "Thing", category: "Spaceship" },
    });
    assert.strictEqual(r.code, 400);
  });
  await test("add equipment with image; newest goes on top", async () => {
    const a = await call(photographerController.addEquipment, {
      user: photogUser, body: { name: "Sony A7 IV", category: "Camera Body", specs: "33MP, 4K60" },
      file: { buffer: Buffer.from("fake") },
    });
    assert.strictEqual(a.code, 201);
    assert.deepStrictEqual(a.body.data.specs, ["33MP", "4K60"]);
    assert.ok(a.body.data.image.url, "image url saved");
    firstId = a.body.data._id.toString();
    const b = await call(photographerController.addEquipment, {
      user: photogUser, body: { name: "Godox AD200", category: "Lighting" },
    });
    assert.strictEqual(b.body.equipment[0].name, "Godox AD200");
    assert.strictEqual(b.body.equipment.length, 2);
  });
  await test("update equipment and remove its image", async () => {
    const r = await call(photographerController.updateEquipment, {
      user: photogUser, params: { equipmentId: firstId },
      body: { name: "Sony A7 IV (body)", removeImage: "true" },
    });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.data.name, "Sony A7 IV (body)");
    assert.strictEqual(r.body.data.image.url, null);
  });
  await test("delete equipment", async () => {
    const r = await call(photographerController.deleteEquipment, {
      user: photogUser, params: { equipmentId: firstId },
    });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.equipment.length, 1);
  });

  console.log("Finishing the profile unlocks messaging");
  await test("fill remaining steps → isComplete, flag stored, can send", async () => {
    await User.updateOne({ _id: photogUser._id }, { avatar: "https://x/a.png" });
    photogUser.avatar = "https://x/a.png";
    await call(photographerController.updatePhotographerProfile, {
      user: photogUser,
      body: {
        bio: "Wedding and portrait photographer based in Lahore, 6 years.",
        categories: ["Wedding"],
        location: { city: "Lahore", country: "Pakistan" },
      },
    });
    await call(photographerController.addPortfolioItem, {
      user: photogUser, body: { title: "Shot" }, file: { buffer: Buffer.from("fake") },
    });
    const c = await call(photographerController.getMyCompleteness, { user: photogUser });
    assert.strictEqual(c.body.data.isComplete, true, JSON.stringify(c.body.data.missing));
    // The stored flag follows the booking/verification business rule, which
    // also needs a phone number (the 7-step checklist does not).
    assert.strictEqual((await PhotographerProfile.findById(profile._id)).isProfileComplete, false);
    await call(userController.updateProfile, { user: asReqUser(photogUser), body: { phone: "+923001234567" } });
    assert.strictEqual((await PhotographerProfile.findById(profile._id)).isProfileComplete, true,
      "adding a phone completes the business rule");

    const r = await call(chatController.sendMessage, {
      user: photogUser, body: { conversationId: conv._id.toString(), content: "Thanks for reaching out!" },
    });
    assert.strictEqual(r.code, 201);
  });
  await test("delete package", async () => {
    const r = await call(photographerController.deletePackage, {
      user: photogUser, params: { packageId },
    });
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.body.completeness.isComplete, false, "removing last package re-opens the step");
  });

  console.log("Following / followers");
  await test("client follows a photographer; counts and lists are real", async () => {
    const f = await call(userController.followUser, { user: client, params: { id: photogUser.id } });
    assert.strictEqual(f.code, 200);
    assert.strictEqual(f.body.data.counts.following, 1);
    const again = await call(userController.followUser, { user: client, params: { id: photogUser.id } });
    assert.strictEqual(again.body.data.counts.following, 1, "following twice must not double count");

    const s = await call(userController.getSocialSummary, { user: client, params: { id: "me" } });
    assert.deepStrictEqual(s.body.data.counts, { posts: 0, followers: 0, following: 1 });

    const following = await call(userController.getFollowing, { user: client, params: { id: "me" } });
    assert.strictEqual(following.body.data.length, 1);
    assert.strictEqual(following.body.data[0].fullName, "Test Photog");
    assert.strictEqual(following.body.data[0].isFollowing, true);

    const followers = await call(userController.getFollowers, { user: photogUser, params: { id: "me" } });
    assert.strictEqual(followers.body.data.length, 1);
    assert.strictEqual(followers.body.data[0].isFollowing, false, "photographer doesn't follow the client back");
  });
  await test("following yourself or a missing user is rejected", async () => {
    const self = await call(userController.followUser, { user: client, params: { id: client.id } });
    assert.strictEqual(self.code, 400);
    const ghost = await call(userController.followUser, { user: client, params: { id: new mongoose.Types.ObjectId().toString() } });
    assert.strictEqual(ghost.code, 404);
    const bad = await call(userController.followUser, { user: client, params: { id: "not-an-id" } });
    assert.strictEqual(bad.code, 400);
  });
  await test("unfollow updates both sides", async () => {
    const u = await call(userController.unfollowUser, { user: client, params: { id: photogUser.id } });
    assert.strictEqual(u.code, 200);
    assert.strictEqual(u.body.data.counts.following, 0);
    assert.strictEqual((await User.findById(photogUser._id)).followers.length, 0);
  });

  console.log("Account deactivation");
  await test("wrong password is rejected", async () => {
    const r = await call(userController.deactivateAccount, { user: client, body: { password: "nope" } });
    assert.strictEqual(r.code, 401);
  });
  await test("correct password deactivates", async () => {
    const r = await call(userController.deactivateAccount, { user: client, body: { password: "Password123" } });
    assert.strictEqual(r.code, 200);
    assert.strictEqual((await User.findById(client._id)).isActive, false);
  });

  console.log(`\n${passed} passed`);
})()
  .catch((err) => {
    console.error("\n✗ FAILED:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try { await mongoose.connection.dropDatabase(); } catch (_) {}
    await mongoose.disconnect();
  });
