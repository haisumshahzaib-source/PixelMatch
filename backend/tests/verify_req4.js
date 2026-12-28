const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');
try {
  require('node:dns/promises').setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}

require("dotenv").config();
const mongoose = require("mongoose");
const PhotographerProfile = require("../models/PhotographerProfile");
const photographerController = require("../controllers/photographer.controller");

async function runVerification() {
  console.log("=== STARTING REQ 4 (SEARCH & DISCOVERY) EMPIRICAL VERIFICATION ===");
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || "mongodb://localhost:27017/pixelmatch";
  await mongoose.connect(mongoUri);

  let passed = 0;
  let failed = 0;

  function mockRes() {
    return {
      statusCode: 200,
      jsonPayload: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(data) {
        this.jsonPayload = data;
        return this;
      },
    };
  }

  // 1. Test All Verified Photographers (BR-1)
  {
    const req = { query: {} };
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);
    if (res.statusCode === 200 && res.jsonPayload.count >= 4) {
      console.log(`✓ BR-1 PASSED: Retrieved ${res.jsonPayload.count} verified active photographers`);
      passed++;
    } else {
      console.error("✗ BR-1 FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 2. Test Search Term ("Mahad")
  {
    const req = { query: { search: "Mahad" } };
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);
    if (res.statusCode === 200 && res.jsonPayload.data.length === 1 && res.jsonPayload.data[0].user.fullName === "Mahad Ali") {
      console.log("✓ Search by Name ('Mahad') PASSED: Matched Mahad Ali");
      passed++;
    } else {
      console.error("✗ Search by Name FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 3. Test Category Filter ("Wedding" case-insensitive)
  {
    const req = { query: { category: "wedding" } };
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);
    if (res.statusCode === 200 && res.jsonPayload.data.some(p => p.categories.some(c => c.toLowerCase().includes("wedding")))) {
      console.log(`✓ Category Filter ('wedding') PASSED: Matched ${res.jsonPayload.count} photographer(s)`);
      passed++;
    } else {
      console.error("✗ Category Filter FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 4. Test Category Filter ("Fashion")
  {
    const req = { query: { category: "Fashion" } };
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);
    if (res.statusCode === 200 && res.jsonPayload.data.length > 0 && res.jsonPayload.data[0].user.fullName === "Sarah Khan") {
      console.log("✓ Category Filter ('Fashion') PASSED: Matched Sarah Khan");
      passed++;
    } else {
      console.error("✗ Category Filter ('Fashion') FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 5. Test City Filter ("Lahore")
  {
    const req = { query: { city: "Lahore" } };
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);
    if (res.statusCode === 200 && res.jsonPayload.data.every(p => p.location.city.toLowerCase() === "lahore")) {
      console.log("✓ City Filter ('Lahore') PASSED: Matched photographers in Lahore");
      passed++;
    } else {
      console.error("✗ City Filter FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 6. Test Price Range Filter (minPrice: 24000, maxPrice: 32000)
  {
    const req = { query: { minPrice: "24000", maxPrice: "32000" } };
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);
    if (res.statusCode === 200 && res.jsonPayload.data.every(p => p.basePrice >= 24000 && p.basePrice <= 32000)) {
      console.log(`✓ Price Range Filter (24k-32k) PASSED: Matched ${res.jsonPayload.count} photographer(s)`);
      passed++;
    } else {
      console.error("✗ Price Range Filter FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 7. Test Minimum Rating Filter (minRating: 4.5)
  {
    const req = { query: { minRating: "4.5" } };
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);
    if (res.statusCode === 200 && res.jsonPayload.data.every(p => p.averageRating >= 4.5)) {
      console.log(`✓ Rating Filter (4.5+) PASSED: Matched ${res.jsonPayload.count} photographer(s)`);
      passed++;
    } else {
      console.error("✗ Rating Filter FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 8. Test Dynamic Cities List Endpoint
  {
    const req = {};
    const res = mockRes();
    await photographerController.getCities(req, res);
    if (res.statusCode === 200 && Array.isArray(res.jsonPayload.data) && res.jsonPayload.data.includes("Islamabad")) {
      console.log(`✓ Dynamic Cities Endpoint PASSED: Returned ${res.jsonPayload.data.length} cities`);
      passed++;
    } else {
      console.error("✗ Dynamic Cities Endpoint FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  console.log(`\n=== VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED ===`);
  process.exit(failed > 0 ? 1 : 0);
}

runVerification().catch(err => {
  console.error("Verification error:", err);
  process.exit(1);
});
