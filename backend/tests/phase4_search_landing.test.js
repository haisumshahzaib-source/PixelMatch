// ============================================================
// PixelMatch - Phase 4 Search & Landing Test Suite (UC-4, FR-4)
// Empirical verification for:
// 1. Multi-faceted search filters (category, city, price, rating, experience)
// 2. Geospatial radius filtering (lat, lng, radius in km with $geoWithin)
// 3. Dynamic sorting (price_asc, price_desc, rating_desc, experience_desc, newest)
// 4. Server-side pagination (page, limit, total, totalPages, count)
// 5. Verification status gate (only VERIFIED photographers in search)
// 6. Contractor -> Freelancer search with availability checking
// 7. Compound index registration for high-scale query efficiency
// 8. Public landing page endpoints (categories, testimonials, print store)
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const path = require("path");
const os = require("os");
const fs = require("fs");

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const Category = require("../models/Category");
const Testimonial = require("../models/Testimonial");
const Print = require("../models/Print");
const { ROLES } = require("../utils/constants");

const photographerController = require("../controllers/photographer.controller");
const freelancerController = require("../controllers/freelancer.controller");
const categoryController = require("../controllers/category.controller");
const testimonialController = require("../controllers/testimonial.controller");
const printStoreController = require("../controllers/printStore.controller");

let mongod;
let userP1, userP2, userP3, userPending, clientUser;
let profileP1, profileP2, profileP3, profilePending;

function mockReq({ user, body = {}, params = {}, query = {}, headers = {} }) {
    return {
        user: user || { id: new mongoose.Types.ObjectId().toString(), role: ROLES.CLIENT },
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
        setHeader(name, value) {
            return res;
        },
    };
    return res;
}

const futureDateStr = (daysAhead) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + daysAhead);
    return d.toISOString().split("T")[0];
};

test.before(async () => {
    const tmpDbPath = path.join(os.tmpdir(), `mongo_p4_search_${Date.now()}`);
    fs.mkdirSync(tmpDbPath, { recursive: true });

    try {
        mongod = await MongoMemoryServer.create({
            instance: { dbName: "pixelmatch_phase4_search_test", dbPath: tmpDbPath },
        });
        await mongoose.connect(mongod.getUri());
    } catch (e) {
        await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_phase4_search_test");
    }

    await User.deleteMany({});
    await PhotographerProfile.deleteMany({});
    await AvailabilityCalendar.deleteMany({});
    await Category.deleteMany({});
    await Testimonial.deleteMany({});
    await Print.deleteMany({});

    // Client user
    clientUser = await User.create({
        fullName: "Sara Client",
        email: "sara.client@test.com",
        password: "hashedpassword123",
        role: ROLES.CLIENT,
        isEmailVerified: true,
        isActive: true,
    });

    // Photographer 1: Islamabad, Wedding/Portrait, Base 15000, 5y exp, 4.8 rating, geo: Islamabad F-7 [73.0551, 33.7215]
    userP1 = await User.create({
        fullName: "Ali Wedding Pro",
        email: "ali.wedding@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        activeRole: "contractor",
        isEmailVerified: true,
        isActive: true,
    });

    profileP1 = await PhotographerProfile.create({
        user: userP1._id,
        bio: "Top rated luxury wedding photographer",
        categories: ["Wedding", "Portrait"],
        experience: 5,
        startingPrice: 15000,
        basePrice: 15000,
        averageRating: 4.8,
        totalReviews: 24,
        location: {
            city: "Islamabad",
            address: "F-7 Markaz",
            geo: { type: "Point", coordinates: [73.0551, 33.7215] },
        },
        verificationStatus: "VERIFIED",
        currentRole: "contractor",
    });

    // Photographer 2: Rawalpindi, Portrait/Event, Base 8000, 2y exp, 4.2 rating, geo: Rawalpindi Saddar [73.0650, 33.5973] (~14 km from Islamabad)
    userP2 = await User.create({
        fullName: "Bilal Event Master",
        email: "bilal.event@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        activeRole: "freelancer",
        isEmailVerified: true,
        isActive: true,
    });

    profileP2 = await PhotographerProfile.create({
        user: userP2._id,
        bio: "Specialist in corporate events and candid portraits",
        categories: ["Event", "Portrait"],
        experience: 2,
        startingPrice: 8000,
        basePrice: 8000,
        averageRating: 4.2,
        totalReviews: 10,
        location: {
            city: "Rawalpindi",
            address: "Saddar",
            geo: { type: "Point", coordinates: [73.0650, 33.5973] },
        },
        verificationStatus: "VERIFIED",
        currentRole: "freelancer",
    });

    // Photographer 3: Karachi, Commercial/Fashion, Base 35000, 8y exp, 4.9 rating, geo: Karachi Clifton [67.0304, 24.8138] (~1150 km away)
    userP3 = await User.create({
        fullName: "Danish High Fashion",
        email: "danish.fashion@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        activeRole: "both",
        isEmailVerified: true,
        isActive: true,
    });

    profileP3 = await PhotographerProfile.create({
        user: userP3._id,
        bio: "High fashion editorial & commercial campaign director",
        categories: ["Fashion", "Commercial"],
        experience: 8,
        startingPrice: 35000,
        basePrice: 35000,
        averageRating: 4.9,
        totalReviews: 45,
        location: {
            city: "Karachi",
            address: "Clifton Block 4",
            geo: { type: "Point", coordinates: [67.0304, 24.8138] },
        },
        verificationStatus: "VERIFIED",
        currentRole: "both",
    });

    // Photographer 4: PENDING verification (must NOT appear in public search)
    userPending = await User.create({
        fullName: "Zain Unverified",
        email: "zain.pending@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        isEmailVerified: true,
        isActive: true,
    });

    profilePending = await PhotographerProfile.create({
        user: userPending._id,
        bio: "Awaiting ID and portfolio audit",
        categories: ["Wedding"],
        experience: 3,
        startingPrice: 10000,
        basePrice: 10000,
        location: { city: "Islamabad" },
        verificationStatus: "PENDING",
    });
});

test.after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
});

// ============================================================
// T4.1: Multi-faceted Search Filters
// ============================================================

test("T4.1.1: Search by category filters accurately with singular and plural variants", async () => {
    // Search "Wedding"
    const req1 = mockReq({ query: { category: "Wedding" } });
    const res1 = mockRes();
    await photographerController.getAllPhotographers(req1, res1);

    assert.strictEqual(res1.getStatus(), 200);
    const data1 = res1.getBody().data;
    assert.strictEqual(data1.length, 1);
    assert.strictEqual(String(data1[0]._id), String(profileP1._id));

    // Search plural "Portraits" matches category "Portrait"
    const req2 = mockReq({ query: { category: "Portraits" } });
    const res2 = mockRes();
    await photographerController.getAllPhotographers(req2, res2);

    assert.strictEqual(res2.getStatus(), 200);
    const data2 = res2.getBody().data;
    assert.strictEqual(data2.length, 2); // Ali and Bilal both have "Portrait"
});

test("T4.1.2: Search by city performs case-insensitive regex match", async () => {
    const req = mockReq({ query: { city: "islamabad" } });
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const data = res.getBody().data;
    assert.strictEqual(data.length, 1);
    assert.strictEqual(data[0].location.city, "Islamabad");
});

test("T4.1.3: Search by price range (minPrice and maxPrice / minRate and maxRate)", async () => {
    // Range 7000 to 20000 should include Bilal (8000) and Ali (15000), exclude Danish (35000)
    const req1 = mockReq({ query: { minPrice: "7000", maxPrice: "20000" } });
    const res1 = mockRes();
    await photographerController.getAllPhotographers(req1, res1);

    assert.strictEqual(res1.getStatus(), 200);
    const data1 = res1.getBody().data;
    assert.strictEqual(data1.length, 2);
    const ids1 = data1.map((p) => String(p._id));
    assert.ok(ids1.includes(String(profileP1._id)));
    assert.ok(ids1.includes(String(profileP2._id)));

    // minRate alias
    const req2 = mockReq({ query: { minRate: "25000" } });
    const res2 = mockRes();
    await photographerController.getAllPhotographers(req2, res2);

    assert.strictEqual(res2.getStatus(), 200);
    const data2 = res2.getBody().data;
    assert.strictEqual(data2.length, 1);
    assert.strictEqual(String(data2[0]._id), String(profileP3._id));
});

test("T4.1.4: Search by minRating filters out lower rated photographers", async () => {
    const req = mockReq({ query: { minRating: "4.5" } });
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const data = res.getBody().data;
    assert.strictEqual(data.length, 2); // Ali (4.8) and Danish (4.9), Bilal (4.2) excluded
    const ratings = data.map((p) => p.averageRating);
    assert.ok(ratings.every((r) => r >= 4.5));
});

test("T4.1.5: Search by minExperience / experience filters out less experienced photographers", async () => {
    const req = mockReq({ query: { minExperience: "5" } });
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const data = res.getBody().data;
    assert.strictEqual(data.length, 2); // Ali (5) and Danish (8), Bilal (2) excluded
    assert.ok(data.every((p) => p.experience >= 5));
});

test("T4.1.6: Geospatial radius search returns nearby photographers and excludes far ones", async () => {
    // Centered at Islamabad Blue Area: [73.0845, 33.7100]
    // Radius = 20 km -> includes Ali (F-7, ~4 km) and Bilal (Rawalpindi Saddar, ~14 km)
    // Danish (Karachi, ~1150 km) is strictly excluded
    const reqNear = mockReq({
        query: {
            lat: "33.7100",
            lng: "73.0845",
            radius: "25",
        },
    });
    const resNear = mockRes();
    await photographerController.getAllPhotographers(reqNear, resNear);

    assert.strictEqual(resNear.getStatus(), 200);
    const nearData = resNear.getBody().data;
    assert.strictEqual(nearData.length, 2);
    const nearIds = nearData.map((p) => String(p._id));
    assert.ok(nearIds.includes(String(profileP1._id)));
    assert.ok(nearIds.includes(String(profileP2._id)));
    assert.ok(!nearIds.includes(String(profileP3._id)));

    // Tight radius = 5 km -> includes only Ali (F-7), excludes Bilal (~14 km)
    const reqTight = mockReq({
        query: {
            lat: "33.7215",
            lng: "73.0551",
            radius: "5",
        },
    });
    const resTight = mockRes();
    await photographerController.getAllPhotographers(reqTight, resTight);

    assert.strictEqual(resTight.getStatus(), 200);
    const tightData = resTight.getBody().data;
    assert.strictEqual(tightData.length, 1);
    assert.strictEqual(String(tightData[0]._id), String(profileP1._id));
});

test("T4.1.7: Dynamic sorting orders results according to sort/sortBy parameter", async () => {
    // Sort by price_asc
    const reqAsc = mockReq({ query: { sortBy: "price_asc" } });
    const resAsc = mockRes();
    await photographerController.getAllPhotographers(reqAsc, resAsc);
    assert.strictEqual(resAsc.getStatus(), 200);
    const dataAsc = resAsc.getBody().data;
    assert.strictEqual(dataAsc[0].basePrice, 8000); // Bilal
    assert.strictEqual(dataAsc[1].basePrice, 15000); // Ali
    assert.strictEqual(dataAsc[2].basePrice, 35000); // Danish

    // Sort by price_desc
    const reqDesc = mockReq({ query: { sortBy: "price_desc" } });
    const resDesc = mockRes();
    await photographerController.getAllPhotographers(reqDesc, resDesc);
    assert.strictEqual(resDesc.getStatus(), 200);
    const dataDesc = resDesc.getBody().data;
    assert.strictEqual(dataDesc[0].basePrice, 35000); // Danish
    assert.strictEqual(dataDesc[2].basePrice, 8000); // Bilal

    // Sort by experience_desc
    const reqExp = mockReq({ query: { sortBy: "experience_desc" } });
    const resExp = mockRes();
    await photographerController.getAllPhotographers(reqExp, resExp);
    assert.strictEqual(resExp.getStatus(), 200);
    const dataExp = resExp.getBody().data;
    assert.strictEqual(dataExp[0].experience, 8); // Danish
    assert.strictEqual(dataExp[1].experience, 5); // Ali
    assert.strictEqual(dataExp[2].experience, 2); // Bilal
});

test("T4.1.8: Pagination returns expected page, count, total, and totalPages", async () => {
    // Total verified is 3; page 1 with limit 2
    const reqP1 = mockReq({ query: { page: "1", limit: "2" } });
    const resP1 = mockRes();
    await photographerController.getAllPhotographers(reqP1, resP1);

    assert.strictEqual(resP1.getStatus(), 200);
    const body1 = resP1.getBody();
    assert.strictEqual(body1.total, 3);
    assert.strictEqual(body1.count, 2);
    assert.strictEqual(body1.page, 1);
    assert.strictEqual(body1.totalPages, 2);
    assert.strictEqual(body1.data.length, 2);

    // Page 2 with limit 2
    const reqP2 = mockReq({ query: { page: "2", limit: "2" } });
    const resP2 = mockRes();
    await photographerController.getAllPhotographers(reqP2, resP2);

    assert.strictEqual(resP2.getStatus(), 200);
    const body2 = resP2.getBody();
    assert.strictEqual(body2.count, 1);
    assert.strictEqual(body2.page, 2);
    assert.strictEqual(body2.data.length, 1);
});

test("T4.1.9: Business Rule: Pending unverified photographers are never returned in public search", async () => {
    const req = mockReq({ query: {} });
    const res = mockRes();
    await photographerController.getAllPhotographers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const data = res.getBody().data;
    const ids = data.map((p) => String(p._id));
    assert.ok(!ids.includes(String(profilePending._id)), "Pending profile must not be returned");
    assert.ok(data.every((p) => p.verificationStatus === "VERIFIED"));
});

// ============================================================
// T4.2: Indexes & Query Efficiency
// ============================================================

test("T4.2.1: PhotographerProfile model defines compound indexes for search & discovery", async () => {
    const indexes = PhotographerProfile.schema.indexes();
    const indexFields = indexes.map((idx) => Object.keys(idx[0]).join(","));

    // Verify key composite indexes
    assert.ok(indexFields.some((f) => f.includes("verificationStatus") && f.includes("basePrice") && f.includes("averageRating")),
        "Composite index on verificationStatus, basePrice, averageRating must exist");
    assert.ok(indexFields.some((f) => f.includes("verificationStatus") && f.includes("experience")),
        "Index on verificationStatus, experience must exist");
    assert.ok(indexFields.some((f) => f.includes("verificationStatus") && f.includes("currentRole")),
        "Index on verificationStatus, currentRole must exist");
    assert.ok(indexFields.some((f) => f.includes("location.geo")),
        "2dsphere index on location.geo must exist");
});

// ============================================================
// T4.3: Contractor -> Freelancer Search
// ============================================================

test("T4.3.1: Contractor searchFreelancers filters specifically for freelancers/both", async () => {
    const req = mockReq({ query: {} });
    const res = mockRes();
    await freelancerController.searchFreelancers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const body = res.getBody();
    assert.strictEqual(body.success, true);
    // Bilal is "freelancer", Danish is "both", Ali is "photographer"
    const resultUserIds = body.data.map((p) => String(p.user?._id || p.user));
    assert.ok(resultUserIds.includes(String(userP2._id)), "Bilal (freelancer) should be included");
    assert.ok(resultUserIds.includes(String(userP3._id)), "Danish (both) should be included");
    assert.ok(!resultUserIds.includes(String(userP1._id)), "Ali (studio contractor only) should be excluded");
});

test("T4.3.2: Contractor searchFreelancers excludes freelancers unavailable on target date", async () => {
    const shootDate = futureDateStr(12);

    // Mark Bilal as blocked on shootDate
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: userP2._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [{ date: new Date(shootDate), status: "blocked", notes: "Booked on external shoot" }],
        },
        { upsert: true }
    );

    // Danish is available on shootDate
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: userP3._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [{ date: new Date(shootDate), status: "available" }],
        },
        { upsert: true }
    );

    const req = mockReq({ query: { date: shootDate } });
    const res = mockRes();
    await freelancerController.searchFreelancers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const body = res.getBody();
    assert.strictEqual(body.success, true);
    const resultUserIds = body.data.map((p) => String(p.user?._id || p.user));
    assert.ok(!resultUserIds.includes(String(userP2._id)), "Blocked freelancer must be excluded on target date");
    assert.ok(resultUserIds.includes(String(userP3._id)), "Available freelancer must be returned");
});

// ============================================================
// T4.5: Landing Page Public Endpoints
// ============================================================

test("T4.5.1: Categories endpoint returns active photography categories", async () => {
    await Category.create([
        { name: "Wedding Photography", slug: "wedding", isActive: true },
        { name: "Portrait & Fashion", slug: "portrait-fashion", isActive: true },
        { name: "Archived Inactive", slug: "archived", isActive: false },
    ]);

    const req = mockReq({});
    const res = mockRes();
    await categoryController.getAllCategories(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const body = res.getBody();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
    const names = body.data.map((c) => c.name);
    assert.ok(names.includes("Wedding Photography"));
    assert.ok(names.includes("Portrait & Fashion"));
});

test("T4.5.2: Public testimonials endpoint returns only approved testimonials", async () => {
    // Create approved testimonial
    const tApproved = await Testimonial.create({
        client: clientUser._id,
        photographer: userP1._id,
        content: "Breathtaking wedding portraits!",
        rating: 5,
        isApproved: true,
    });

    // Create unapproved testimonial
    await Testimonial.create({
        client: clientUser._id,
        photographer: userP2._id,
        content: "Spam / inappropriate content awaiting moderation",
        rating: 1,
        isApproved: false,
    });

    const req = mockReq({});
    const res = mockRes();
    await testimonialController.getApprovedTestimonials(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const body = res.getBody();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.length >= 1);
    assert.ok(body.data.every((t) => t.isApproved === true));
    assert.ok(body.data.some((t) => String(t._id) === String(tApproved._id)));
});

test("T4.5.3: Public print store endpoint returns published prints", async () => {
    // Create published print
    const p1 = await Print.create({
        contractorId: userP1._id,
        contractorActive: true,
        title: "Sunset Over Margalla Hills",
        description: "Fine art landscape print",
        price: 9500,
        previewImage: "https://images.unsplash.com/sample-margalla.jpg",
        image: "sample_margalla_pub_id",
        status: "PUBLISHED",
        tags: ["landscape"],
    });

    // Create draft unpublished print
    await Print.create({
        contractorId: userP1._id,
        contractorActive: true,
        title: "Draft Print Not For Sale",
        description: "Draft work in progress",
        price: 5000,
        previewImage: "https://images.unsplash.com/draft.jpg",
        image: "sample_draft_pub_id",
        status: "DRAFT",
        tags: ["landscape"],
    });

    const req = mockReq({ query: {} });
    const res = mockRes();
    await printStoreController.getPublicStore(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const body = res.getBody();
    assert.strictEqual(body.success, true);
    assert.ok(body.data.length >= 1);
    assert.ok(body.data.some((item) => String(item._id) === String(p1._id)));
});
