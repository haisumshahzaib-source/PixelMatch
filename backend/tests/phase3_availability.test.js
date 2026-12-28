// ============================================================
// PixelMatch - Phase 3 Availability Test Suite (UC-3, FR-3)
// Comprehensive testing for:
// 1. Schedule model & API (weekly hours, date exceptions, slots)
// 2. Rejection of past dates (400)
// 3. Rejection of overlaps and modifying booked slots (400)
// 4. Protection against modifying active slot holds (409)
// 5. Working schedule validation (startTime < endTime, valid days)
// 6. Consolidated isAvailable service (working days, working hours, overrides, holds, bookings)
// 7. Timezone handling and slot bounds
// 8. Search & Freelancer discovery filtering
// 9. Booking creation availability enforcement
// 10. Public check endpoint (/availability/:id/check)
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
const SlotHold = require("../models/SlotHold");
const Booking = require("../models/Booking");
const { ROLES, BOOKING_STATUS } = require("../utils/constants");

const photographerController = require("../controllers/photographer.controller");
const freelancerController = require("../controllers/freelancer.controller");
const bookingController = require("../controllers/booking.controller");
const { isAvailable, batchCheckAvailability, normalizeDate } = require("../services/availability.service");

let mongod;
let testPhotographer1;
let testPhotographer2;
let testClient;

function mockReq({ user, body = {}, params = {}, query = {}, headers = {} }) {
    return {
        user: user || { id: new mongoose.Types.ObjectId().toString(), role: ROLES.PHOTOGRAPHER },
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

const futureDateStr = (daysAhead) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + daysAhead);
    return d.toISOString().split("T")[0];
};

const pastDateStr = (daysAgo) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    return d.toISOString().split("T")[0];
};

test.before(async () => {
    const tmpDbPath = path.join(os.tmpdir(), `mongo_p3_avail_${Date.now()}`);
    fs.mkdirSync(tmpDbPath, { recursive: true });

    try {
        mongod = await MongoMemoryServer.create({
            instance: { dbName: "pixelmatch_phase3_avail_test", dbPath: tmpDbPath },
        });
        await mongoose.connect(mongod.getUri());
    } catch (e) {
        await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_phase3_avail_test");
    }

    await User.deleteMany({});
    await PhotographerProfile.deleteMany({});
    await AvailabilityCalendar.deleteMany({});
    await SlotHold.deleteMany({});
    await Booking.deleteMany({});

    // Seed test photographers
    testPhotographer1 = await User.create({
        fullName: "Zayd Photographer",
        email: "zayd.photo@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        isEmailVerified: true,
        isActive: true,
    });

    await PhotographerProfile.create({
        user: testPhotographer1._id,
        bio: "Professional portrait & wedding photographer",
        categories: ["Wedding", "Portrait"],
        experience: 5,
        startingPrice: 20000,
        location: { city: "Islamabad" },
        verificationStatus: "VERIFIED",
    });

    testPhotographer2 = await User.create({
        fullName: "Ayla Photographer",
        email: "ayla.photo@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        isEmailVerified: true,
        isActive: true,
    });

    await PhotographerProfile.create({
        user: testPhotographer2._id,
        bio: "Events & fashion specialist",
        categories: ["Fashion", "Events"],
        experience: 4,
        startingPrice: 15000,
        location: { city: "Islamabad" },
        verificationStatus: "VERIFIED",
    });

    testClient = await User.create({
        fullName: "Hassan Client",
        email: "hassan.client@test.com",
        password: "hashedpassword123",
        role: ROLES.CLIENT,
        isEmailVerified: true,
        isActive: true,
    });
});

test.after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
});

test("T3.2.1: setAvailabilitySlot rejects past dates with 400", async () => {
    const yesterday = pastDateStr(1);
    const req = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { date: yesterday, status: "available" },
    });
    const res = mockRes();

    await photographerController.setAvailabilitySlot(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getBody().success, false);
    assert.match(res.getBody().message, /Cannot set availability for past dates/);
});

test("T3.2.2: setAvailabilitySlot rejects invalid status value with 400", async () => {
    const target = futureDateStr(10);
    const req = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { date: target, status: "party_mode" },
    });
    const res = mockRes();

    await photographerController.setAvailabilitySlot(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getBody().success, false);
    assert.match(res.getBody().message, /Invalid status/);
});

test("T3.2.3: setAvailabilitySlot validates slot time format and ordering", async () => {
    const target = futureDateStr(10);

    // Invalid format
    const reqInvalid = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { date: target, status: "available", startTime: "25:99" },
    });
    const resInvalid = mockRes();
    await photographerController.setAvailabilitySlot(reqInvalid, resInvalid);
    assert.strictEqual(resInvalid.getStatus(), 400);

    // startTime >= endTime
    const reqOrder = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { date: target, status: "available", startTime: "14:00", endTime: "12:00" },
    });
    const resOrder = mockRes();
    await photographerController.setAvailabilitySlot(reqOrder, resOrder);
    assert.strictEqual(resOrder.getStatus(), 400);
    assert.match(resOrder.getBody().message, /startTime must be earlier than endTime/);
});

test("T3.2.4: setAvailabilitySlot rejects modifying a slot marked as 'booked' with 400", async () => {
    const target = futureDateStr(15);
    const cal = await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            $push: { dates: { date: new Date(target), status: "booked" } },
        },
        { upsert: true, new: true }
    );

    const req = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { date: target, status: "available" },
    });
    const res = mockRes();

    await photographerController.setAvailabilitySlot(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getBody().success, false);
    assert.match(res.getBody().message, /Cannot manually modify a date that is already marked as booked/);
});

test("T3.2.5: setAvailabilitySlot rejects modifying slot with active SlotHold (409)", async () => {
    const target = futureDateStr(20);
    const hold = await SlotHold.create({
        photographer: testPhotographer1._id,
        date: target,
        slot: "10:00",
        clientId: testClient._id,
        expiresAt: new Date(Date.now() + 3600000), // 1 hour in future
    });

    const req = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { date: target, status: "blocked" },
    });
    const res = mockRes();

    await photographerController.setAvailabilitySlot(req, res);

    assert.strictEqual(res.getStatus(), 409);
    assert.strictEqual(res.getBody().success, false);
    assert.match(res.getBody().message, /active slot hold/);

    await SlotHold.findByIdAndDelete(hold._id);
});

test("T3.2.6: updateWorkingConfig validates workingDays and workingHours", async () => {
    // Empty working days
    const reqEmpty = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { workingDays: [] },
    });
    const resEmpty = mockRes();
    await photographerController.updateWorkingConfig(reqEmpty, resEmpty);
    assert.strictEqual(resEmpty.getStatus(), 400);

    // Invalid day name
    const reqInvalidDay = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { workingDays: ["Funday", "Monday"] },
    });
    const resInvalidDay = mockRes();
    await photographerController.updateWorkingConfig(reqInvalidDay, resInvalidDay);
    assert.strictEqual(resInvalidDay.getStatus(), 400);

    // startTime >= endTime
    const reqInvalidHours = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: { workingHours: { startTime: "18:00", endTime: "09:00" } },
    });
    const resInvalidHours = mockRes();
    await photographerController.updateWorkingConfig(reqInvalidHours, resInvalidHours);
    assert.strictEqual(resInvalidHours.getStatus(), 400);
    assert.match(resInvalidHours.getBody().message, /startTime must be earlier than/);

    // Valid schedule update
    const reqValid = mockReq({
        user: { id: String(testPhotographer1._id), role: ROLES.PHOTOGRAPHER },
        body: {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday"],
            workingHours: { startTime: "08:30", endTime: "17:30" },
        },
    });
    const resValid = mockRes();
    await photographerController.updateWorkingConfig(reqValid, resValid);
    assert.strictEqual(resValid.getStatus(), 200);
    assert.deepStrictEqual(resValid.getBody().data.workingDays, ["Monday", "Tuesday", "Wednesday", "Thursday"]);
    assert.strictEqual(resValid.getBody().data.workingHours.startTime, "08:30");
});

test("T3.3.1: normalizeDate accurately extracts date string and day of week across timezones", () => {
    const utcDate = new Date("2026-12-25T14:30:00.000Z");
    const norm = normalizeDate(utcDate);
    assert.strictEqual(norm.dateStr, "2026-12-25");
    assert.strictEqual(norm.dayOfWeek, "Friday");

    const isoString = "2026-10-31";
    const normStr = normalizeDate(isoString);
    assert.strictEqual(normStr.dateStr, "2026-10-31");
    assert.strictEqual(normStr.dayOfWeek, "Saturday");

    assert.throws(() => normalizeDate("not-a-valid-date"), /Invalid date provided/);
});

test("T3.3.2: isAvailable returns false on non-working day without override", async () => {
    // Configure photographer1 to work Monday-Thursday only
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [],
        },
        { upsert: true }
    );

    // Find next Sunday (guaranteed non-working day)
    const target = new Date();
    while (target.getUTCDay() !== 0) { // 0 = Sunday
        target.setUTCDate(target.getUTCDate() + 1);
    }
    const sundayStr = target.toISOString().split("T")[0];

    const result = await isAvailable({
        photographerId: testPhotographer1._id,
        date: sundayStr,
    });

    assert.strictEqual(result.available, false);
    assert.match(result.reason, /Photographer does not work on Sundays/);
});

test("T3.3.3: isAvailable returns true when non-working day has explicit 'available' override", async () => {
    // Find next Sunday
    const target = new Date();
    while (target.getUTCDay() !== 0) {
        target.setUTCDate(target.getUTCDate() + 1);
    }
    const sundayStr = target.toISOString().split("T")[0];

    // Add explicit exception for Sunday as "available"
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            $push: { dates: { date: new Date(sundayStr), status: "available" } },
        }
    );

    const result = await isAvailable({
        photographerId: testPhotographer1._id,
        date: sundayStr,
    });

    assert.strictEqual(result.available, true);
});

test("T3.3.4: isAvailable returns false when date has 'blocked' exception", async () => {
    // Find next Tuesday (a regular working day)
    const target = new Date();
    while (target.getUTCDay() !== 2) { // 2 = Tuesday
        target.setUTCDate(target.getUTCDate() + 1);
    }
    const tuesdayStr = target.toISOString().split("T")[0];

    // Mark Tuesday as blocked
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            $push: { dates: { date: new Date(tuesdayStr), status: "blocked", notes: "Family event" } },
        }
    );

    const result = await isAvailable({
        photographerId: testPhotographer1._id,
        date: tuesdayStr,
    });

    assert.strictEqual(result.available, false);
    assert.match(result.reason, /Family event/);
});

test("T3.3.5: isAvailable checks working hours window and duration overflow", async () => {
    // Regular working day: Wednesday
    const target = new Date();
    while (target.getUTCDay() !== 3) { // 3 = Wednesday
        target.setUTCDate(target.getUTCDate() + 1);
    }
    const wednesdayStr = target.toISOString().split("T")[0];

    // Ensure clean calendar with 09:00 - 18:00
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [],
        }
    );

    // 1. Time before start (07:00)
    const resEarly = await isAvailable({
        photographerId: testPhotographer1._id,
        date: wednesdayStr,
        startTime: "07:00",
    });
    assert.strictEqual(resEarly.available, false);
    assert.match(resEarly.reason, /outside working hours/);

    // 2. Time after end (19:00)
    const resLate = await isAvailable({
        photographerId: testPhotographer1._id,
        date: wednesdayStr,
        startTime: "19:00",
    });
    assert.strictEqual(resLate.available, false);
    assert.match(resLate.reason, /outside working hours/);

    // 3. Duration extending past working hours (16:00 + 4 hours = 20:00 > 18:00)
    const resOverflow = await isAvailable({
        photographerId: testPhotographer1._id,
        date: wednesdayStr,
        startTime: "16:00",
        duration: 4,
    });
    assert.strictEqual(resOverflow.available, false);
    assert.match(resOverflow.reason, /extends past working hours/);

    // 4. Valid slot within bounds (10:00 for 2 hours -> 12:00 <= 18:00)
    const resValid = await isAvailable({
        photographerId: testPhotographer1._id,
        date: wednesdayStr,
        startTime: "10:00",
        duration: 2,
    });
    assert.strictEqual(resValid.available, true);
});

test("T3.3.6: isAvailable returns false when active SlotHold exists", async () => {
    const target = futureDateStr(25);
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [],
        },
        { upsert: true }
    );

    const hold = await SlotHold.create({
        photographer: testPhotographer1._id,
        date: target,
        slot: "14:00",
        clientId: testClient._id,
        expiresAt: new Date(Date.now() + 1800000), // 30 min future
    });

    const result = await isAvailable({
        photographerId: testPhotographer1._id,
        date: target,
        startTime: "14:00",
    });

    assert.strictEqual(result.available, false);
    assert.match(result.reason, /currently on hold/);

    await SlotHold.findByIdAndDelete(hold._id);
});

test("T3.3.7: isAvailable returns false when confirmed Booking exists", async () => {
    const target = futureDateStr(28);
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [],
        },
        { upsert: true }
    );
    const booking = await Booking.create({
        client: testClient._id,
        contractor: testPhotographer1._id,
        eventDate: new Date(target + "T10:00:00.000Z"),
        startTime: "10:00",
        eventType: "Wedding",
        location: "Islamabad",
        duration: 4,
        agreedPrice: 25000,
        status: BOOKING_STATUS.CONFIRMED,
    });

    const result = await isAvailable({
        photographerId: testPhotographer1._id,
        date: target,
        startTime: "10:00",
    });

    assert.strictEqual(result.available, false);
    assert.match(result.reason, /already has a booking/);

    await Booking.findByIdAndDelete(booking._id);
});

test("T3.3.8: batchCheckAvailability filters multiple photographers efficiently", async () => {
    // Set Photographer 1 working on target day, Photographer 2 blocked
    const target = futureDateStr(30);

    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            dates: [{ date: new Date(target), status: "available" }],
        },
        { upsert: true }
    );

    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer2._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            dates: [{ date: new Date(target), status: "blocked" }],
        },
        { upsert: true }
    );

    const availableIds = await batchCheckAvailability({
        photographerIds: [testPhotographer1._id, testPhotographer2._id],
        date: target,
    });

    assert.strictEqual(availableIds.has(String(testPhotographer1._id)), true);
    assert.strictEqual(availableIds.has(String(testPhotographer2._id)), false);
});

test("T3.3.9: search endpoint applies consolidated availability filtering", async () => {
    const target = futureDateStr(35);

    // Photographer 1 available, Photographer 2 blocked
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            dates: [{ date: new Date(target), status: "available" }],
        },
        { upsert: true }
    );

    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer2._id },
        {
            dates: [{ date: new Date(target), status: "blocked" }],
        },
        { upsert: true }
    );

    const req = mockReq({
        query: { date: target },
    });
    const res = mockRes();

    await photographerController.getAllPhotographers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const returnedPhotographerIds = res.getBody().data.map((p) => String(p.user._id));
    assert.strictEqual(returnedPhotographerIds.includes(String(testPhotographer1._id)), true);
    assert.strictEqual(returnedPhotographerIds.includes(String(testPhotographer2._id)), false);
});

test("T3.3.10: freelancer search applies consolidated availability filtering", async () => {
    const target = futureDateStr(38);

    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            dates: [{ date: new Date(target), status: "available" }],
        },
        { upsert: true }
    );

    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer2._id },
        {
            dates: [{ date: new Date(target), status: "blocked" }],
        },
        { upsert: true }
    );

    const req = mockReq({
        query: { eventDate: target },
    });
    const res = mockRes();

    await freelancerController.searchFreelancers(req, res);

    assert.strictEqual(res.getStatus(), 200);
    const returnedIds = res.getBody().data.map((p) => String(p.user._id));
    assert.strictEqual(returnedIds.includes(String(testPhotographer1._id)), true);
    assert.strictEqual(returnedIds.includes(String(testPhotographer2._id)), false);
});

test("T3.3.11: createBooking blocks request when slot is blocked by photographer", async () => {
    const target = futureDateStr(42);

    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            dates: [{ date: new Date(target), status: "blocked", notes: "Unavailable" }],
        },
        { upsert: true }
    );

    const req = mockReq({
        user: { id: String(testClient._id), role: ROLES.CLIENT },
        body: {
            photographerId: String(testPhotographer1._id),
            eventDate: target,
            startTime: "10:00",
            duration: 3,
            eventType: "Portrait Shoot",
            location: "Islamabad",
        },
    });
    const res = mockRes();

    await bookingController.createBooking(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getBody().success, false);
    assert.match(res.getBody().message, /Unavailable/);
});

test("T3.3.12: GET /availability/:id/check returns structured status and reason", async () => {
    const target = futureDateStr(45);

    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: testPhotographer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [{ date: new Date(target), status: "available" }],
        },
        { upsert: true }
    );

    const req = mockReq({
        params: { photographerId: String(testPhotographer1._id) },
        query: { date: target, startTime: "11:00", duration: "2" },
    });
    const res = mockRes();

    await photographerController.checkAvailability(req, res);

    assert.strictEqual(res.getStatus(), 200);
    assert.strictEqual(res.getBody().success, true);
    assert.strictEqual(res.getBody().data.available, true);
});
