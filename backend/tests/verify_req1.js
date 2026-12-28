const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');
try {
  require('node:dns/promises').setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}

require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/User");
const Booking = require("../models/Booking");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const bookingController = require("../controllers/booking.controller");
const photographerController = require("../controllers/photographer.controller");

const SlotHold = require("../models/SlotHold");

async function runVerification() {
  console.log("=== STARTING REQ 1 EMPIRICAL VERIFICATION ===");
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || "mongodb://localhost:27017/pixelmatch";
  await mongoose.connect(mongoUri);

  const client = await User.findOne({ role: "client" });
  const photographer = await User.findOne({ role: "photographer" });

  if (!client || !photographer) {
    console.error("Missing test users. Seed required.");
    process.exit(1);
  }

  // The gate verifies booking transitions, not profile completeness. Make
  // the selected photographer complete for this isolated run.
  if (!photographer.phone) {
    photographer.phone = "+923001234567";
    await photographer.save();
  }

  // Clean test future dates for idempotent repeatable runs
  const d20 = new Date(Date.now() + 86400000 * 20).toISOString().split("T")[0];
  const d25 = new Date(Date.now() + 86400000 * 25).toISOString().split("T")[0];
  const d30 = new Date(Date.now() + 86400000 * 30).toISOString().split("T")[0];
  const testDates = [d20, d25, d30];

  await SlotHold.deleteMany({ photographer: photographer._id, date: { $in: testDates } });
  await AvailabilityCalendar.updateOne(
    { photographer: photographer._id },
    { $pull: { dates: { date: { $gte: new Date(d20 + "T00:00:00.000Z"), $lte: new Date(d30 + "T23:59:59.999Z") } } } }
  );
  await Booking.deleteMany({ contractor: photographer._id, eventDate: { $gte: new Date(d20 + "T00:00:00.000Z"), $lte: new Date(d30 + "T23:59:59.999Z") } });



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

  // 1. B-67: Past Date Validation
  {
    const req = {
      user: { id: client._id.toString() },
      headers: {},
      body: {
        photographerId: photographer._id.toString(),
        eventDate: "2020-01-01",
        eventType: "Test Past",
      },
    };
    const res = mockRes();
    await bookingController.createBooking(req, res);
    if (
      res.statusCode === 400 &&
      /past|already passed/i.test(res.jsonPayload?.message || "")
    ) {
      console.log("✓ B-67 PASSED: Past date creation rejected with 400");
      passed++;
    } else {
      console.error("✗ B-67 FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 2. B-60 & B-64: Notes preserved & Calendar slot marked on-hold
  let bookingId1;
  const futureDate = new Date(Date.now() + 86400000 * 20).toISOString().split("T")[0];
  {
    const req = {
      user: { id: client._id.toString() },
      headers: {},
      body: {
        photographerId: photographer._id.toString(),
        eventDate: futureDate,
        startTime: "10:00",
        eventType: "Wedding Test",
        notes: "Please bring drone camera",
      },
    };
    const res = mockRes();
    await bookingController.createBooking(req, res);
    if (res.statusCode === 201 && res.jsonPayload.data.notes === "Please bring drone camera") {
      bookingId1 = res.jsonPayload.data._id.toString();
      console.log("✓ B-60 PASSED: Notes saved and returned in response");
      passed++;
    } else {
      console.error("✗ B-60 FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }

    // Verify AvailabilityCalendar on-hold
    const cal = await AvailabilityCalendar.findOne({ photographer: photographer._id });
    const slot = cal.dates.find(d => new Date(d.date).toISOString().split("T")[0] === futureDate);
    if (slot && slot.status === "on-hold" && String(slot.bookingId) === bookingId1) {
      console.log("✓ B-64 PASSED: Availability calendar updated to on-hold with bookingId");
      passed++;
    } else {
      console.error("✗ B-64 FAILED: Calendar slot not on-hold", slot);
      failed++;
    }
  }

  // 3. B-61 & B-68: Double booking / Time slot overlap check
  {
    const req = {
      user: { id: client._id.toString() },
      headers: {},
      body: {
        photographerId: photographer._id.toString(),
        eventDate: futureDate,
        startTime: "10:00",
        eventType: "Conflicting Shoot",
      },
    };
    const res = mockRes();
    await bookingController.createBooking(req, res);
    if ((res.statusCode === 400 || res.statusCode === 409) && (res.jsonPayload?.message?.includes("already") || res.jsonPayload?.message?.includes("hold"))) {
      console.log("✓ B-61 & B-68 PASSED: Conflicting time slot booking rejected with " + res.statusCode + " (DEF-01 Slot Hold)");
      passed++;
    } else {
      console.error("✗ B-61 / B-68 FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 4. B-69: Invalid Status Transition (pending -> completed disallowed)
  {
    const req = {
      params: { id: bookingId1 },
      user: { id: photographer._id.toString(), role: "photographer" },
      body: { status: "completed" },
    };
    const res = mockRes();
    await bookingController.updateBookingStatus(req, res);
    if (res.statusCode === 400 && res.jsonPayload.message.includes("accepted/confirmed")) {
      console.log("✓ B-69 PASSED: Transition from pending to completed disallowed");
      passed++;
    } else {
      console.error("✗ B-69 FAILED:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 5. B-62: Confirm booking & verify calendar status -> booked
  {
    const req = {
      params: { id: bookingId1 },
      user: { id: photographer._id.toString(), role: "photographer" },
      body: { status: "accepted" },
    };
    const res = mockRes();
    await bookingController.updateBookingStatus(req, res);
    if (res.statusCode === 200) {
      const cal = await AvailabilityCalendar.findOne({ photographer: photographer._id });
      const slot = cal.dates.find(d => new Date(d.date).toISOString().split("T")[0] === futureDate);
      if (slot && slot.status === "booked") {
        console.log("✓ B-62 PASSED: Calendar slot updated to booked upon acceptance");
        passed++;
      } else {
        console.error("✗ B-62 FAILED: Calendar slot not booked", slot);
        failed++;
      }
    } else {
      console.error("✗ B-62 FAILED updateBookingStatus:", res.statusCode, res.jsonPayload);
      failed++;
    }
  }

  // 6. B-71: Idempotency Key Handling
  {
    const key = "test-idempotency-" + Date.now();
    const futureDate2 = new Date(Date.now() + 86400000 * 25).toISOString().split("T")[0];
    const req1 = {
      user: { id: client._id.toString() },
      headers: { "x-idempotency-key": key },
      body: {
        photographerId: photographer._id.toString(),
        eventDate: futureDate2,
        startTime: "14:00",
        eventType: "Idempotent Shoot",
      },
    };
    const res1 = mockRes();
    await bookingController.createBooking(req1, res1);

    const res2 = mockRes();
    await bookingController.createBooking(req1, res2);

    if (res2.statusCode === 200 && res2.jsonPayload.message.includes("Idempotent response")) {
      console.log("✓ B-71 PASSED: Duplicate idempotency request returns 200 with existing payload");
      passed++;
    } else {
      console.error("✗ B-71 FAILED:", res2.statusCode, res2.jsonPayload);
      failed++;
    }
  }

  // 7. B-74: Client can cancel pending request
  {
    const futureDate3 = new Date(Date.now() + 86400000 * 30).toISOString().split("T")[0];
    const reqCreate = {
      user: { id: client._id.toString() },
      headers: {},
      body: {
        photographerId: photographer._id.toString(),
        eventDate: futureDate3,
        startTime: "16:00",
        eventType: "To Be Cancelled",
      },
    };
    const resCreate = mockRes();
    await bookingController.createBooking(reqCreate, resCreate);
    const cancelBookingId = resCreate.jsonPayload.data._id.toString();

    const reqCancel = {
      params: { id: cancelBookingId },
      user: { id: client._id.toString(), role: "client" },
      body: { status: "cancelled" },
    };
    const resCancel = mockRes();
    await bookingController.updateBookingStatus(reqCancel, resCancel);
    if (resCancel.statusCode === 200 && resCancel.jsonPayload.data.status === "cancelled") {
      console.log("✓ B-74 PASSED: Client successfully cancelled pending request");
      passed++;

      // 8. B-65 & B-72: Calendar slot freed upon cancellation
      const cal = await AvailabilityCalendar.findOne({ photographer: photographer._id });
      const slot = cal.dates.find(d => new Date(d.date).toISOString().split("T")[0] === futureDate3);
      if (!slot) {
        console.log("✓ B-65 & B-72 PASSED: Calendar date slot freed upon cancellation");
        passed++;
      } else {
        console.error("✗ B-65 & B-72 FAILED: Calendar slot still locked", slot);
        failed++;
      }
    } else {
      console.error("✗ B-74 FAILED:", resCancel.statusCode, resCancel.jsonPayload);
      failed++;
    }
  }

  // 9. B-76: Fetch Availability Calendar with populated booking details
  {
    const req = { params: { photographerId: photographer._id.toString() } };
    const res = mockRes();
    await photographerController.getAvailability(req, res);
    if (res.statusCode === 200 && res.jsonPayload.data.dates.some(d => d.bookingId && d.bookingId.client)) {
      console.log("✓ B-76 PASSED: Calendar returns populated booking & client details for photographer");
      passed++;
    } else {
      console.error("✗ B-76 FAILED: Calendar details not populated", res.jsonPayload);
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
