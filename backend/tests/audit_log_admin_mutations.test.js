// ============================================================
// PixelMatch - AuditLog Admin Mutations Verification Test
// Verifies that AuditLog entries are created for every admin mutation:
// 1. User management (create user, toggle block)
// 2. Photographer profile verification
// 3. Category CRUD mutations
// 4. Complaint resolution
// 5. Testimonial moderation
// 6. Payment proof confirmation
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const Category = require("../models/Category");
const Complaint = require("../models/Complaint");
const Testimonial = require("../models/Testimonial");
const Payment = require("../models/Payment");
const AuditLog = require("../models/AuditLog");

const adminController = require("../controllers/admin.controller");
const categoryController = require("../controllers/category.controller");
const complaintController = require("../controllers/complaint.controller");
const testimonialController = require("../controllers/testimonial.controller");
const paymentController = require("../controllers/payment.controller");
const { ROLES } = require("../utils/constants");

function mockReq({ user, body = {}, params = {}, query = {}, headers = {} }) {
  return {
    user: user || { id: new mongoose.Types.ObjectId().toString(), role: "admin" },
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

test("AuditLog Wired into Admin Mutations Suite", async (t) => {
  let adminUser;

  t.before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_audit_test");
    }
    await AuditLog.deleteMany({});
    await User.deleteMany({});
    await PhotographerProfile.deleteMany({});
    await Category.deleteMany({});
    await Complaint.deleteMany({});
    await Testimonial.deleteMany({});
    await Payment.deleteMany({});

    adminUser = await User.create({
      fullName: "Super Admin",
      email: "audit_admin@pixelmatch.com",
      role: ROLES.ADMIN,
      isActive: true,
      password: "password123",
    });
  });

  t.after(async () => {
    await AuditLog.deleteMany({});
    await User.deleteMany({});
    await PhotographerProfile.deleteMany({});
    await Category.deleteMany({});
    await Complaint.deleteMany({});
    await Testimonial.deleteMany({});
    await Payment.deleteMany({});
    await mongoose.disconnect();
  });

  await t.test("Admin User Create & Block records AuditLog entries", async () => {
    const req = mockReq({
      user: adminUser,
      body: {
        email: "created_by_admin@test.com",
        password: "securePassword123",
        role: "client",
        fullName: "Created Client",
      },
    });
    const res = mockRes();
    await adminController.createUser(req, res);
    assert.strictEqual(res.getStatus(), 201);
    const createdUserId = res.getBody().data._id;

    // Check AuditLog
    const log = await AuditLog.findOne({ action: "ADMIN_CREATE_USER", entityId: createdUserId });
    assert.ok(log, "AuditLog for ADMIN_CREATE_USER must exist");
    assert.strictEqual(String(log.actorId), String(adminUser._id));
    assert.strictEqual(log.entityModel, "User");

    // Toggle block
    const blockReq = mockReq({
      user: adminUser,
      params: { userId: String(createdUserId) },
    });
    const blockRes = mockRes();
    await adminController.toggleUserBlock(blockReq, blockRes);
    assert.strictEqual(blockRes.getStatus(), 200);

    const blockLog = await AuditLog.findOne({ action: "ADMIN_BLOCK_USER", entityId: createdUserId });
    assert.ok(blockLog, "AuditLog for ADMIN_BLOCK_USER must exist");
  });

  await t.test("Admin Photographer Verification records AuditLog", async () => {
    const photogUser = await User.create({
      fullName: "Verification Target",
      email: "verify_target@test.com",
      role: ROLES.PHOTOGRAPHER,
      isActive: true,
    });
    const profile = await PhotographerProfile.create({
      user: photogUser._id,
      businessName: "Verify Studios",
      verificationStatus: "PENDING",
    });

    const verifyReq = mockReq({
      user: adminUser,
      params: { photographerProfileId: String(profile._id) },
      body: { status: "VERIFIED", note: "Approved documents" },
    });
    const verifyRes = mockRes();
    await adminController.verifyPhotographer(verifyReq, verifyRes);
    assert.strictEqual(verifyRes.getStatus(), 200);

    const log = await AuditLog.findOne({
      action: "ADMIN_VERIFY_PHOTOGRAPHER_VERIFIED",
      entityId: profile._id,
    });
    assert.ok(log, "AuditLog for photographer verification must exist");
    assert.strictEqual(log.entityModel, "PhotographerProfile");
  });

  await t.test("Admin Category CRUD records AuditLog", async () => {
    const createReq = mockReq({
      user: adminUser,
      body: { name: "Audit Category", description: "Test Description" },
    });
    const createRes = mockRes();
    await categoryController.createCategory(createReq, createRes);
    assert.strictEqual(createRes.getStatus(), 201);
    const categoryId = createRes.getBody().data._id;

    const createLog = await AuditLog.findOne({ action: "ADMIN_CREATE_CATEGORY", entityId: categoryId });
    assert.ok(createLog, "AuditLog for ADMIN_CREATE_CATEGORY must exist");

    const updateReq = mockReq({
      user: adminUser,
      params: { id: String(categoryId) },
      body: { description: "Updated Description" },
    });
    const updateRes = mockRes();
    await categoryController.updateCategory(updateReq, updateRes);
    assert.strictEqual(updateRes.getStatus(), 200);

    const updateLog = await AuditLog.findOne({ action: "ADMIN_UPDATE_CATEGORY", entityId: categoryId });
    assert.ok(updateLog, "AuditLog for ADMIN_UPDATE_CATEGORY must exist");
  });

  await t.test("Admin Complaint Resolution records AuditLog", async () => {
    const complaint = await Complaint.create({
      reporter: adminUser._id,
      subject: "Audit Issue",
      description: "Testing audit log creation on complaint resolve",
      status: "open",
    });

    const resolveReq = mockReq({
      user: adminUser,
      params: { id: String(complaint._id) },
      body: { status: "resolved", resolutionNotes: "Resolved by admin team" },
    });
    const resolveRes = mockRes();
    await complaintController.resolveComplaint(resolveReq, resolveRes);
    assert.strictEqual(resolveRes.getStatus(), 200);

    const log = await AuditLog.findOne({ action: "ADMIN_RESOLVE_COMPLAINT", entityId: complaint._id });
    assert.ok(log, "AuditLog for ADMIN_RESOLVE_COMPLAINT must exist");
    assert.strictEqual(log.entityModel, "Complaint");
  });

  await t.test("Admin Testimonial Moderation records AuditLog", async () => {
    const testimonial = await Testimonial.create({
      client: adminUser._id,
      photographer: adminUser._id,
      content: "Great shoot",
      isApproved: false,
    });

    const approveReq = mockReq({
      user: adminUser,
      params: { id: String(testimonial._id) },
      body: { isApproved: true },
    });
    const approveRes = mockRes();
    await testimonialController.toggleApproveTestimonial(approveReq, approveRes);
    assert.strictEqual(approveRes.getStatus(), 200);

    const log = await AuditLog.findOne({ action: "ADMIN_APPROVE_TESTIMONIAL", entityId: testimonial._id });
    assert.ok(log, "AuditLog for ADMIN_APPROVE_TESTIMONIAL must exist");
    assert.strictEqual(log.entityModel, "Testimonial");
  });

  await t.test("Admin Payment Proof Confirmation records AuditLog", async () => {
    const payment = await Payment.create({
      userId: adminUser._id,
      payer: adminUser._id,
      payee: adminUser._id,
      amount: 15000,
      status: "processing",
      paymentType: "client_to_contractor",
    });

    const confirmReq = mockReq({
      user: adminUser,
      params: { paymentId: String(payment._id) },
    });
    const confirmRes = mockRes();
    await paymentController.confirmPaymentProof(confirmReq, confirmRes);
    assert.strictEqual(confirmRes.getStatus(), 200);

    const log = await AuditLog.findOne({ action: "ADMIN_CONFIRM_PAYMENT_PROOF", entityId: payment._id });
    assert.ok(log, "AuditLog for ADMIN_CONFIRM_PAYMENT_PROOF must exist");
    assert.strictEqual(log.entityModel, "Payment");
  });
});
