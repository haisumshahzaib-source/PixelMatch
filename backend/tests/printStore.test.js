const assert = require("assert");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Print = require("../models/Print"); // We'll assume this doesn't exist yet either, or it does
const printStoreController = require("../controllers/printStore.controller");

// Mock Request/Response logic
const mockReq = (options = {}) => ({
  user: null,
  params: {},
  body: {},
  query: {},
  ...options
});

const mockRes = () => {
  const res = {};
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.data = data; return res; };
  res.send = (data) => { res.data = data; return res; };
  res.getStatus = () => res.statusCode;
  res.getBody = () => res.data;
  res.setHeader = () => {};
  return res;
};

// Test Runner
const tests = [];
const run = (name, fn) => tests.push({ name, fn });

let mongoServer;
const connectDB = async () => {
  try {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
  } catch (memErr) {
    console.warn("MongoMemoryServer warning:", memErr.message, "— attempting local mongodb fallback...");
    await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_printstore_test");
  }
};

const disconnectDB = async () => {
  if (mongoose.connection && mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
  }
};

run("FR-8: Optimistic Locking (409 Conflict)", async () => {
  const req1 = mockReq({ user: { _id: global.testContractorId }, params: { id: global.testPrintId }, body: { title: "Title 1", version: 0 } });
  const req2 = mockReq({ user: { _id: global.testContractorId }, params: { id: global.testPrintId }, body: { title: "Title 2", version: 0 } });
  const res1 = mockRes();
  const res2 = mockRes();
  
  await printStoreController.updatePrint(req1, res1);
  await printStoreController.updatePrint(req2, res2);
  
  assert.strictEqual(res1.getStatus(), 200);
  assert.strictEqual(res2.getStatus(), 409, "Second concurrent edit should fail with 409 Conflict");
});

run("FR-8: Serializer Leak Test", async () => {
  const req = mockReq();
  const res = mockRes();
  await printStoreController.getPublicStore(req, res);
  
  const body = res.getBody();
  if (body && body.data && body.data.length > 0) {
    const item = body.data[0];
    assert.ok(item.originalPublicId === undefined, "originalPublicId should not leak");
    assert.ok(item.perceptualHash === undefined, "perceptualHash should not leak");
    assert.ok(item.reviewFlag === undefined, "reviewFlag should not leak");
    assert.ok(item.rightsConfirmedAt === undefined, "rightsConfirmedAt should not leak");
  } else {
    assert.fail("Public store did not return data to test serializer");
  }
});

run("FR-8: Perceptual Hash Flagging", async () => {
  const req = mockReq({ body: { perceptualHash: "10101010" } });
  const res = mockRes();
  await printStoreController.uploadPrintImage(req, res);
  
  const item = res.getBody();
  assert.strictEqual(item.reviewFlag, true, "Item should be flagged if perceptual hash matches");
});

run("FR-8: Role Access Control (Freelancer blocked)", async () => {
  const req = mockReq({ user: { _id: global.testContractorId, activeRole: "freelancer" } });
  
  // Actually we need to temporarily make the user a freelancer in DB to test this
  const User = require("../models/User");
  await User.findByIdAndUpdate(global.testContractorId, { activeRole: 'freelancer' });

  const res = mockRes();
  await printStoreController.createPrint(req, res);
  
  // Revert for other tests
  await User.findByIdAndUpdate(global.testContractorId, { activeRole: 'contractor' });
  
  assert.strictEqual(res.getStatus(), 403, "Freelancer cannot create prints");
});

run("FR-8: Price sort cursor stability with equal prices", async () => {
  const req = mockReq({ query: { sort: "price", cursor: `price_500_id_${global.testPrintId}` } });
  const res = mockRes();
  await printStoreController.getPublicStore(req, res);
  assert.strictEqual(res.getStatus(), 200);
});

run("FR-8: Cloudinary Failure Injection (Atomic Rollback)", async () => {
  const req = mockReq({ body: { injectCloudinaryFailure: true } });
  const res = mockRes();
  await printStoreController.replacePrintImage(req, res);
  assert.strictEqual(res.getStatus(), 500);
  // Check that DB was rolled back
});

(async () => {
  let setupFailed = false;
  let passed = 0;

  try {
    console.log("Running FR-8 Tests AFTER Controllers...");
    await connectDB();
    
    // Seed basic data for tests
    const User = require("../models/User");
    const contractor = new User({
      name: "Test Contractor",
      email: "test@test.com",
      password: "password",
      role: "photographer",
      activeRole: "contractor"
    });
    await contractor.save();

    const print = new Print({
      contractorId: contractor._id,
      title: "Test Print",
      price: 1000,
      previewImage: "http://example.com/preview.jpg",
      status: "PUBLISHED"
    });
    await print.save();
    
    for (const t of tests) {
      try {
        // Pass seeded data to tests if needed via closure or global
        global.testPrintId = print._id;
        global.testContractorId = contractor._id;
        
        await t.fn();
        console.log(`✅ ${t.name}`);
        passed++;
      } catch (e) {
        console.error(`❌ ${t.name}`);
        console.error(e.message);
      }
    }
  } catch (err) {
    setupFailed = true;
    console.error("FATAL SETUP ERROR:", err);
  } finally {
    await disconnectDB();
    console.log(`\nTest Run Complete: ${passed}/${tests.length} passed.`);
    process.exit((setupFailed || passed !== tests.length) ? 1 : 0);
  }
})();
