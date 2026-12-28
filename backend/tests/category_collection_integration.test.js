// ============================================================
// PixelMatch - Category Collection Integration Test (Phase 1 Item 7)
// Verifies:
// 1. getCategories reads active categories from Category collection (seeded)
// 2. Admin Category CRUD dynamically updates getCategories
// 3. Deactivated categories are omitted from getCategories
// 4. PhotographerProfile category validation rejects unregistered categories (400)
// 5. PhotographerProfile category validation accepts active categories (200)
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Category = require("../models/Category");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const photographerController = require("../controllers/photographer.controller");
const categoryController = require("../controllers/category.controller");
const { seedCategories } = require("../scripts/seed_categories");
const { ROLES } = require("../utils/constants");

function mockReq({ user, body = {}, params = {}, query = {}, headers = {} }) {
  return {
    user: user || { id: new mongoose.Types.ObjectId().toString(), role: "photographer" },
    body,
    params,
    query,
    headers,
    app: { get: () => null },
  };
}

function mockRes() {
  let statusCode = 200;
  let responseData = null;
  const res = {
    status(code) {
      statusCode = code;
      return res;
    },
    json(data) {
      responseData = data;
      return res;
    },
    getStatus() {
      return statusCode;
    },
    getBody() {
      return responseData;
    },
  };
  return res;
}

test("Category Collection Integration Suite", async (t) => {
  let photographerUser;
  let adminUser;

  t.before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_category_test");
    }
    await Category.deleteMany({});
    await User.deleteMany({});
    await PhotographerProfile.deleteMany({});

    // Seed categories
    await seedCategories({ closeConnection: false });

    adminUser = await User.create({
      fullName: "Admin Category Tester",
      email: "admin_cat@pixelmatch.com",
      role: ROLES.ADMIN,
      isActive: true,
      password: "password123",
    });

    photographerUser = await User.create({
      fullName: "Photographer Category Tester",
      email: "photog_cat@pixelmatch.com",
      role: ROLES.PHOTOGRAPHER,
      isActive: true,
      password: "password123",
    });

    await PhotographerProfile.create({
      user: photographerUser._id,
      bio: "Initial Bio",
      categories: ["Wedding"],
      basePrice: 12000,
    });
  });

  t.after(async () => {
    await Category.deleteMany({});
    await User.deleteMany({});
    await PhotographerProfile.deleteMany({});
    await mongoose.disconnect();
  });

  await t.test("getCategories reads from seeded Category collection", async () => {
    const req = mockReq({});
    const res = mockRes();
    await photographerController.getCategories(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const body = res.getBody();
    assert.strictEqual(body.success, true);
    assert.ok(body.count >= 8, "Must return at least 8 seeded categories");
    assert.ok(body.data.includes("Wedding"), "Must contain Wedding");
    assert.ok(body.data.includes("Portrait"), "Must contain Portrait");
    assert.ok(body.data.includes("Fashion"), "Must contain Fashion");
  });

  await t.test("Category CRUD dynamically affects getCategories", async () => {
    // 1. Admin creates a brand new category
    const createReq = mockReq({
      user: adminUser,
      body: { name: "Drone Cinematography", description: "Aerial shots" },
    });
    const createRes = mockRes();
    await categoryController.createCategory(createReq, createRes);
    assert.strictEqual(createRes.getStatus(), 201);
    const newCatId = createRes.getBody().data._id;

    // 2. getCategories must now include Drone Cinematography
    const getReq = mockReq({});
    const getRes = mockRes();
    await photographerController.getCategories(getReq, getRes);
    assert.ok(getRes.getBody().data.includes("Drone Cinematography"), "New category must be present");

    // 3. Deactivate category
    const deactReq = mockReq({
      user: adminUser,
      params: { id: String(newCatId) },
      body: { isActive: false },
    });
    const deactRes = mockRes();
    await categoryController.updateCategory(deactReq, deactRes);
    assert.strictEqual(deactRes.getStatus(), 200);

    // 4. getCategories must omit deactivated category
    const getReq2 = mockReq({});
    const getRes2 = mockRes();
    await photographerController.getCategories(getReq2, getRes2);
    assert.strictEqual(getRes2.getBody().data.includes("Drone Cinematography"), false, "Deactivated category must be omitted");
  });

  await t.test("Profile validation rejects unregistered category with 400", async () => {
    const req = mockReq({
      user: photographerUser,
      body: {
        categories: ["Wedding", "AlienUFOPhotographer"],
      },
    });
    const res = mockRes();
    await photographerController.updatePhotographerProfile(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getBody().success, false);
    assert.match(res.getBody().message, /Invalid categories/i);
    assert.match(res.getBody().message, /AlienUFOPhotographer/i);
  });

  await t.test("Profile validation accepts registered active categories with 200", async () => {
    const req = mockReq({
      user: photographerUser,
      body: {
        categories: ["Wedding", "Portrait", "Corporate"],
      },
    });
    const res = mockRes();
    await photographerController.updatePhotographerProfile(req, res);

    assert.strictEqual(res.getStatus(), 200);
    assert.strictEqual(res.getBody().success, true);
    assert.deepStrictEqual(res.getBody().data.categories, ["Wedding", "Portrait", "Corporate"]);
  });
});
