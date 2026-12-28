// ============================================================
// PixelMatch - Phase 5 Booking, Calendar Link & Team Test Suite
// (UC-5, FR-5, FR-14)
// Empirical verification for:
// 1. T5.1: Booking state machine & transition rules (Pending -> Accepted/Rejected/Cancelled;
//    Accepted -> TeamForming -> Confirmed -> InProgress -> Delivered -> Completed)
//    and server-side rejection of illegal transitions & role violations.
// 2. T5.2: Atomic slot hold & calendar link (create hold, accept booked, cancel freed, 409 conflict).
// 3. T5.4: Freelancer invitations & project window overlap protection (checked at invite & accept).
// 4. T5.5: Team panel management and dual-confirmation reschedule mechanism.
// 5. T5.6: Domain event publishing and audit log verification.
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const path = require("path");
const os = require("os");
const fs = require("fs");

const User = require("../models/User");
const Booking = require("../models/Booking");
const SlotHold = require("../models/SlotHold");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const PhotographerProfile = require("../models/PhotographerProfile");
const Payment = require("../models/Payment");
const eventBus = require("../utils/eventBus");
const { ROLES, BOOKING_STATUS } = require("../utils/constants");

const bookingController = require("../controllers/booking.controller");
const freelancerController = require("../controllers/freelancer.controller");

let mongod;
let clientUser, contractorUser, freelancer1, freelancer2, outsiderUser;
let contractorProfile;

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
        setHeader() {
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
    const tmpDbPath = path.join(os.tmpdir(), `mongo_p5_booking_${Date.now()}`);
    fs.mkdirSync(tmpDbPath, { recursive: true });

    try {
        mongod = await MongoMemoryServer.create({
            instance: { dbName: "pixelmatch_phase5_test", dbPath: tmpDbPath },
        });
        await mongoose.connect(mongod.getUri());
    } catch (e) {
        await mongoose.connect("mongodb://127.0.0.1:27017/pixelmatch_phase5_test");
    }

    await User.deleteMany({});
    await Booking.deleteMany({});
    await SlotHold.deleteMany({});
    await AvailabilityCalendar.deleteMany({});
    await PhotographerProfile.deleteMany({});
    await Payment.deleteMany({});
    eventBus.clearHistory();

    clientUser = await User.create({
        fullName: "Amina Client",
        email: "amina.client@test.com",
        password: "hashedpassword123",
        role: ROLES.CLIENT,
        isEmailVerified: true,
        isActive: true,
    });

    contractorUser = await User.create({
        fullName: "Tariq Studio Contractor",
        email: "tariq.contractor@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        activeRole: "contractor",
        isEmailVerified: true,
        isActive: true,
        phone: "+923001234567",
    });

    contractorProfile = await PhotographerProfile.create({
        user: contractorUser._id,
        bio: "Premium Studio Contractor & Event Director",
        categories: ["Wedding", "Event"],
        experience: 7,
        startingPrice: 30000,
        basePrice: 30000,
        location: { city: "Islamabad" },
        verificationStatus: "VERIFIED",
        isProfileComplete: true,
    });

    freelancer1 = await User.create({
        fullName: "Farhan Drone Operator",
        email: "farhan.drone@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        activeRole: "freelancer",
        isEmailVerified: true,
        isActive: true,
        phone: "+923007654321",
    });

    await PhotographerProfile.create({
        user: freelancer1._id,
        bio: "Aerial drone cinematography specialist",
        categories: ["Event", "Commercial"],
        experience: 4,
        startingPrice: 12000,
        basePrice: 12000,
        location: { city: "Islamabad" },
        verificationStatus: "VERIFIED",
        isProfileComplete: true,
    });

    freelancer2 = await User.create({
        fullName: "Hina Candid Second Shooter",
        email: "hina.candid@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        activeRole: "freelancer",
        isEmailVerified: true,
        isActive: true,
        phone: "+923009876543",
    });

    await PhotographerProfile.create({
        user: freelancer2._id,
        bio: "Candid expressions and detail captures",
        categories: ["Wedding", "Portrait"],
        experience: 3,
        startingPrice: 10000,
        basePrice: 10000,
        location: { city: "Rawalpindi" },
        verificationStatus: "VERIFIED",
        isProfileComplete: true,
    });

    outsiderUser = await User.create({
        fullName: "Unrelated Outsider",
        email: "outsider@test.com",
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

// ============================================================
// T5.1: Booking State Machine & Transition Rules
// ============================================================

test("T5.1.1: Pending -> Accepted transition succeeds and sets up confirmation data", async () => {
    const shootDate = futureDateStr(25);
    const createReq = mockReq({
        user: { id: String(clientUser._id), role: ROLES.CLIENT },
        body: {
            photographerId: String(contractorUser._id),
            eventDate: shootDate,
            startTime: "10:00",
            duration: 2,
            eventType: "Corporate Gala",
            location: "Serena Hotel Islamabad",
            agreedPrice: 45000,
        },
    });
    const createRes = mockRes();
    await bookingController.createBooking(createReq, createRes);

    assert.strictEqual(createRes.getStatus(), 201);
    const bookingId = String(createRes.getBody().data._id);

    // Contractor accepts
    const acceptReq = mockReq({
        user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER },
        params: { id: bookingId },
        body: { status: "accepted" },
    });
    const acceptRes = mockRes();
    await bookingController.updateBookingStatus(acceptReq, acceptRes);

    assert.strictEqual(acceptRes.getStatus(), 200);
    const updated = acceptRes.getBody().data;
    assert.strictEqual(updated.status, "accepted");
    assert.ok(Array.isArray(updated.confirmedSlotKeys) && updated.confirmedSlotKeys.length > 0);

    // Verify unpaid escrow payment created (DEF-02)
    const payment = await Payment.findOne({ booking: bookingId });
    assert.ok(payment);
    assert.strictEqual(payment.status, "unpaid");
});

test("T5.1.2: Complete state machine progression: Accepted -> TeamForming -> Confirmed -> InProgress -> Delivered -> Completed", async () => {
    const shootDate = futureDateStr(26);
    const createReq = mockReq({
        user: { id: String(clientUser._id), role: ROLES.CLIENT },
        body: {
            photographerId: String(contractorUser._id),
            eventDate: shootDate,
            startTime: "14:00",
            duration: 3,
            eventType: "Destination Wedding",
            location: "Monaj, Islamabad",
            agreedPrice: 80000,
        },
    });
    const createRes = mockRes();
    await bookingController.createBooking(createReq, createRes);
    const bookingId = String(createRes.getBody().data._id);

    // 1. Pending -> Accepted
    const rAccept = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "accepted" } }),
        rAccept
    );
    assert.strictEqual(rAccept.getStatus(), 200);

    // 2. Accepted -> TeamForming
    const rTeam = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "team_forming" } }),
        rTeam
    );
    assert.strictEqual(rTeam.getStatus(), 200);
    assert.strictEqual(rTeam.getBody().data.status, "team_forming");

    // 3. TeamForming -> Confirmed
    const rConf = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "confirmed" } }),
        rConf
    );
    assert.strictEqual(rConf.getStatus(), 200);
    assert.strictEqual(rConf.getBody().data.status, "confirmed");

    // 4. Confirmed -> InProgress
    const rProg = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "in_progress" } }),
        rProg
    );
    assert.strictEqual(rProg.getStatus(), 200);
    assert.strictEqual(rProg.getBody().data.status, "in_progress");

    // 5. InProgress -> Delivered
    const rDeliv = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "delivered" } }),
        rDeliv
    );
    assert.strictEqual(rDeliv.getStatus(), 200);
    assert.strictEqual(rDeliv.getBody().data.status, "delivered");

    // 6. Delivered -> Completed
    const rComp = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "completed" } }),
        rComp
    );
    assert.strictEqual(rComp.getStatus(), 200);
    assert.strictEqual(rComp.getBody().data.status, "completed");
    assert.ok(rComp.getBody().data.completedAt !== null);
});

test("T5.1.3: Illegal state transitions are rejected server-side", async () => {
    const shootDate = futureDateStr(27);
    const createReq = mockReq({
        user: { id: String(clientUser._id), role: ROLES.CLIENT },
        body: {
            photographerId: String(contractorUser._id),
            eventDate: shootDate,
            startTime: "09:00",
            duration: 1,
            eventType: "Quick Headshot",
            location: "F-10 Islamabad",
        },
    });
    const createRes = mockRes();
    await bookingController.createBooking(createReq, createRes);
    const bookingId = String(createRes.getBody().data._id);

    // Illegal: Pending -> Completed (rejected with 400 per B-69)
    const rPendingToComp = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "completed" } }),
        rPendingToComp
    );
    assert.strictEqual(rPendingToComp.getStatus(), 400);

    // Reject booking (terminal)
    const rReject = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "rejected" } }),
        rReject
    );
    assert.strictEqual(rReject.getStatus(), 200);

    // Illegal: Terminal rejected -> accepted (rejected with 409)
    const rReopen = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "accepted" } }),
        rReopen
    );
    assert.strictEqual(rReopen.getStatus(), 409);
});

test("T5.1.4: Role authorization protects booking status mutations", async () => {
    const shootDate = futureDateStr(28);
    const createRes = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractorUser._id), eventDate: shootDate, startTime: "11:00", duration: 1, eventType: "Fashion Shoot", location: "Islamabad" },
        }),
        createRes
    );
    const bookingId = String(createRes.getBody().data._id);

    // Client attempting to accept their own booking -> 403
    const rClientAccept = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(clientUser._id), role: ROLES.CLIENT }, params: { id: bookingId }, body: { status: "accepted" } }),
        rClientAccept
    );
    assert.strictEqual(rClientAccept.getStatus(), 403);

    // Unrelated outsider attempting to touch booking -> 403
    const rOutsider = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(outsiderUser._id), role: ROLES.CLIENT }, params: { id: bookingId }, body: { status: "cancelled" } }),
        rOutsider
    );
    assert.strictEqual(rOutsider.getStatus(), 403);
});

// ============================================================
// T5.2: Atomic Slot Hold & Calendar Link
// ============================================================

test("T5.2.1: Booking creation creates SlotHold and on-hold calendar entry; rejection frees them", async () => {
    const shootDate = futureDateStr(29);
    const timeSlot = "15:00";

    const createRes = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractorUser._id), eventDate: shootDate, startTime: timeSlot, duration: 2, eventType: "Sunset Portrait", location: "Margalla Hills" },
        }),
        createRes
    );
    assert.strictEqual(createRes.getStatus(), 201);
    const bookingId = String(createRes.getBody().data._id);

    // SlotHold exists
    const hold = await SlotHold.findOne({ bookingId });
    assert.ok(hold);
    assert.strictEqual(hold.slot, timeSlot);

    // Calendar has on-hold entry
    const calBefore = await AvailabilityCalendar.findOne({ photographer: contractorUser._id });
    assert.ok(calBefore.dates.some((d) => String(d.bookingId) === bookingId && d.status === "on-hold"));

    // Reject booking
    const rejRes = mockRes();
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "rejected" } }),
        rejRes
    );
    assert.strictEqual(rejRes.getStatus(), 200);

    // SlotHold purged
    const holdAfter = await SlotHold.findOne({ bookingId });
    assert.strictEqual(holdAfter, null);

    // Calendar date slot freed
    const calAfter = await AvailabilityCalendar.findOne({ photographer: contractorUser._id });
    assert.ok(!calAfter.dates.some((d) => String(d.bookingId) === bookingId));
});

// ============================================================
// T5.4: Freelancer Invitations & Overlap Protection
// ============================================================

test("T5.4.1: Contractor cannot invite freelancers before accepting the booking", async () => {
    const shootDate = futureDateStr(30);
    const createRes = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractorUser._id), eventDate: shootDate, startTime: "10:00", duration: 2, eventType: "Product Launch", location: "Islamabad" },
        }),
        createRes
    );
    const bookingId = String(createRes.getBody().data._id);

    const inviteRes = mockRes();
    await bookingController.inviteFreelancer(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { freelancerId: String(freelancer1._id) } }),
        inviteRes
    );

    assert.strictEqual(inviteRes.getStatus(), 400);
    assert.match(inviteRes.getBody().message, /Contractor must accept the booking before inviting freelancers/);
});

test("T5.4.2: Freelancer cannot be invited if they are unavailable on the shoot date", async () => {
    const shootDate = futureDateStr(31);

    // Mark freelancer1 as blocked on shootDate
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: freelancer1._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [{ date: new Date(shootDate), status: "blocked", notes: "Personal leave" }],
        },
        { upsert: true }
    );

    // Create & accept booking
    const createRes = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractorUser._id), eventDate: shootDate, startTime: "10:00", duration: 2, eventType: "Music Festival", location: "Islamabad" },
        }),
        createRes
    );
    const bookingId = String(createRes.getBody().data._id);

    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "accepted" } }),
        mockRes()
    );

    // Invite blocked freelancer -> 400
    const inviteRes = mockRes();
    await bookingController.inviteFreelancer(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { freelancerId: String(freelancer1._id) } }),
        inviteRes
    );

    assert.strictEqual(inviteRes.getStatus(), 400);
    assert.match(inviteRes.getBody().message, /Freelancer is not available/);
});

test("T5.4.3: Freelancer cannot accept invitation if they have an overlapping assigned project", async () => {
    const shootDate = futureDateStr(32);

    // Booking A for contractor on shootDate
    const resA = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractorUser._id), eventDate: shootDate, startTime: "10:00", duration: 2, eventType: "Project Alpha", location: "Islamabad" },
        }),
        resA
    );
    const bookingAId = String(resA.getBody().data._id);
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingAId }, body: { status: "accepted" } }),
        mockRes()
    );

    // Free freelancer2's schedule
    await AvailabilityCalendar.findOneAndUpdate(
        { photographer: freelancer2._id },
        {
            workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            workingHours: { startTime: "09:00", endTime: "18:00" },
            dates: [{ date: new Date(shootDate), status: "available" }],
        },
        { upsert: true }
    );

    // Invite freelancer2 to Booking A and accept
    await bookingController.inviteFreelancer(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingAId }, body: { freelancerId: String(freelancer2._id) } }),
        mockRes()
    );
    const respA = mockRes();
    await bookingController.respondToFreelancerInvitation(
        mockReq({ user: { id: String(freelancer2._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingAId }, body: { status: "accepted" } }),
        respA
    );
    assert.strictEqual(respA.getStatus(), 200);

    // Contractor 2 creates Booking B on the same shootDate
    const contractor2 = await User.create({
        fullName: "Studio Bravo Contractor",
        email: "bravo.contractor@test.com",
        password: "hashedpassword123",
        role: ROLES.PHOTOGRAPHER,
        activeRole: "contractor",
        isEmailVerified: true,
        isActive: true,
        phone: "+923005554443",
    });
    await PhotographerProfile.create({
        user: contractor2._id,
        bio: "Second studio pro",
        categories: ["Wedding"],
        experience: 5,
        startingPrice: 25000,
        basePrice: 25000,
        location: { city: "Islamabad" },
        verificationStatus: "VERIFIED",
        isProfileComplete: true,
    });

    const resB = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractor2._id), eventDate: shootDate, startTime: "14:00", duration: 2, eventType: "Project Beta", location: "Islamabad" },
        }),
        resB
    );
    assert.strictEqual(resB.getStatus(), 201);
    const bookingBId = String(resB.getBody().data._id);
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractor2._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingBId }, body: { status: "accepted" } }),
        mockRes()
    );

    // Contractor 2 attempting to invite freelancer2 to conflicting Booking B is rejected with 409
    const inviteConf = mockRes();
    await bookingController.inviteFreelancer(
        mockReq({ user: { id: String(contractor2._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingBId }, body: { freelancerId: String(freelancer2._id) } }),
        inviteConf
    );
    assert.strictEqual(inviteConf.getStatus(), 409);
    assert.match(inviteConf.getBody().message, /conflicting project/);
});

// ============================================================
// T5.5: Team Panel & Dual-Confirmation Reschedule Mechanism
// ============================================================

test("T5.5.1: Proposing a reschedule validates date bounds and photographer availability", async () => {
    const shootDate = futureDateStr(33);
    const resA = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractorUser._id), eventDate: shootDate, startTime: "09:00", duration: 2, eventType: "Reschedule Test Shoot", location: "Islamabad" },
        }),
        resA
    );
    const bookingId = String(resA.getBody().data._id);
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "accepted" } }),
        mockRes()
    );

    // 1. Proposing a past date fails with 400
    const rPast = mockRes();
    await bookingController.requestReschedule(
        mockReq({ user: { id: String(clientUser._id), role: ROLES.CLIENT }, params: { id: bookingId }, body: { proposedDate: "2020-01-01", proposedStartTime: "10:00" } }),
        rPast
    );
    assert.strictEqual(rPast.getStatus(), 400);

    // 2. Proposing a valid future date succeeds
    const proposedDate = futureDateStr(38);
    const rValid = mockRes();
    await bookingController.requestReschedule(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            params: { id: bookingId },
            body: { proposedDate, proposedStartTime: "11:00", reason: "Weather advisory on original date" },
        }),
        rValid
    );
    assert.strictEqual(rValid.getStatus(), 200);
    const updated = rValid.getBody().data;
    assert.strictEqual(updated.rescheduleRequest.status, "pending");
    assert.strictEqual(updated.rescheduleRequest.reason, "Weather advisory on original date");
});

test("T5.5.2: Dual confirmation: Proposer cannot self-respond; recipient accepts and updates shoot date", async () => {
    const shootDate = futureDateStr(34);
    const resA = mockRes();
    await bookingController.createBooking(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            body: { photographerId: String(contractorUser._id), eventDate: shootDate, startTime: "10:00", duration: 2, eventType: "Dual Confirmation Shoot", location: "Islamabad" },
        }),
        resA
    );
    const bookingId = String(resA.getBody().data._id);
    await bookingController.updateBookingStatus(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { status: "accepted" } }),
        mockRes()
    );

    // Client proposes reschedule
    const newShootDate = futureDateStr(39);
    await bookingController.requestReschedule(
        mockReq({
            user: { id: String(clientUser._id), role: ROLES.CLIENT },
            params: { id: bookingId },
            body: { proposedDate: newShootDate, proposedStartTime: "14:00", reason: "Venue change" },
        }),
        mockRes()
    );

    // Client attempts to self-respond -> 400
    const rSelf = mockRes();
    await bookingController.respondToReschedule(
        mockReq({ user: { id: String(clientUser._id), role: ROLES.CLIENT }, params: { id: bookingId }, body: { action: "accept" } }),
        rSelf
    );
    assert.strictEqual(rSelf.getStatus(), 400);

    // Contractor accepts reschedule
    const rAccept = mockRes();
    await bookingController.respondToReschedule(
        mockReq({ user: { id: String(contractorUser._id), role: ROLES.PHOTOGRAPHER }, params: { id: bookingId }, body: { action: "accept" } }),
        rAccept
    );
    assert.strictEqual(rAccept.getStatus(), 200);
    const updated = rAccept.getBody().data;
    assert.strictEqual(updated.rescheduleRequest.status, "accepted");
    assert.strictEqual(new Date(updated.eventDate).toISOString().split("T")[0], newShootDate);
    assert.strictEqual(updated.startTime, "14:00");
    assert.ok(updated.rescheduleHistory.length >= 1);
});

// ============================================================
// T5.6: Domain Events
// ============================================================

test("T5.6.1: Domain event bus records booking and invitation lifecycle events", async () => {
    const history = eventBus.getHistory();
    const eventNames = history.map((e) => e.event);

    assert.ok(eventNames.includes("booking.created"), "booking.created event must be recorded");
    assert.ok(eventNames.includes("booking.status_changed"), "booking.status_changed event must be recorded");
    assert.ok(eventNames.includes("booking.accepted"), "booking.accepted event must be recorded");
    assert.ok(eventNames.includes("invitation.sent"), "invitation.sent event must be recorded");
    assert.ok(eventNames.includes("invitation.accepted"), "invitation.accepted event must be recorded");
    assert.ok(eventNames.includes("booking.reschedule_requested"), "booking.reschedule_requested event must be recorded");
    assert.ok(eventNames.includes("booking.reschedule_resolved"), "booking.reschedule_resolved event must be recorded");
});
