// ============================================================
// PixelMatch - DEC-09 Chat Activation & Contractor Review Test
// Verifies:
// 1. CLIENT chat rejected at Pending, opens at Accepted.
// 2. TEAM chat rejected before Confirmed, requires assigned freelancers.
// 3. Contractor-rates-freelancer review path updates rating.
// ============================================================

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const dns = require("dns");
try { dns.setServers(["8.8.8.8", "1.1.1.1"]); } catch (e) {}
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const User = require("../models/User");
const Booking = require("../models/Booking");
const FreelancerInvitation = require("../models/FreelancerInvitation");
const PhotographerProfile = require("../models/PhotographerProfile");
const Review = require("../models/Review");
const { getBookingMembership, canAccessChannel } = require("../utils/chatMembership");
const reviewController = require("../controllers/review.controller");

test("DEC-09 Suite: Chat Lifecycle & Contractor Review Path", async (t) => {
  const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch";
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(mongoUri);
  }

  const ts = Date.now();
  const client = await User.create({
    fullName: "Chat Client",
    email: `chat_client_${ts}@test.com`,
    password: "password123",
    role: "client",
    isEmailVerified: true,
  });

  const contractor = await User.create({
    fullName: "Chat Contractor",
    email: `chat_contractor_${ts}@test.com`,
    password: "password123",
    role: "photographer",
    isEmailVerified: true,
  });

  const freelancer = await User.create({
    fullName: "Chat Freelancer",
    email: `chat_freelancer_${ts}@test.com`,
    password: "password123",
    role: "photographer",
    activeRole: "freelancer",
    isEmailVerified: true,
  });

  await PhotographerProfile.create({
    user: freelancer._id,
    bio: "Freelance Assistant",
    categories: ["Weddings", "Portraits"],
    averageRating: 0,
    totalReviews: 0,
  });

  let pendingBooking;
  let acceptedBooking;
  let confirmedBookingWithTeam;

  t.after(async () => {
    await User.deleteMany({ _id: { $in: [client._id, contractor._id, freelancer._id] } });
    await PhotographerProfile.deleteMany({ user: freelancer._id });
    if (pendingBooking) await Booking.findByIdAndDelete(pendingBooking._id);
    if (acceptedBooking) await Booking.findByIdAndDelete(acceptedBooking._id);
    if (confirmedBookingWithTeam) {
      await Booking.findByIdAndDelete(confirmedBookingWithTeam._id);
      await Review.deleteMany({ booking: confirmedBookingWithTeam._id });
      await FreelancerInvitation.deleteMany({ booking: confirmedBookingWithTeam._id });
    }
    await mongoose.disconnect();
  });

  await t.test("DEC-09: CLIENT chat is REJECTED when booking is pending", async () => {
    pendingBooking = await Booking.create({
      client: client._id,
      contractor: contractor._id,
      eventDate: new Date(Date.now() + 86400000),
      eventType: "Wedding",
      location: "Lahore",
      status: "pending",
      agreedPrice: 20000,
    });

    const { membership, booking } = await getBookingMembership(client._id, pendingBooking._id);
    assert.strictEqual(membership, "client");

    const canAccess = canAccessChannel(membership, "CLIENT", booking);
    assert.strictEqual(canAccess, false, "CLIENT chat must be rejected when booking is pending");
  });

  await t.test("DEC-09: CLIENT chat is ALLOWED when booking is accepted", async () => {
    acceptedBooking = await Booking.create({
      client: client._id,
      contractor: contractor._id,
      eventDate: new Date(Date.now() + 86400000 * 2),
      eventType: "Corporate",
      location: "Islamabad",
      status: "accepted",
      agreedPrice: 25000,
    });

    const clientRes = await getBookingMembership(client._id, acceptedBooking._id);
    assert.strictEqual(canAccessChannel(clientRes.membership, "CLIENT", clientRes.booking), true);

    const contractorRes = await getBookingMembership(contractor._id, acceptedBooking._id);
    assert.strictEqual(canAccessChannel(contractorRes.membership, "CLIENT", contractorRes.booking), true);
  });

  await t.test("DEC-09: TEAM chat is REJECTED when booking is only accepted", async () => {
    const contractorRes = await getBookingMembership(contractor._id, acceptedBooking._id);
    const canAccessTeam = canAccessChannel(contractorRes.membership, "TEAM", acceptedBooking);
    assert.strictEqual(canAccessTeam, false, "TEAM chat must be rejected before Confirmed status");
  });

  await t.test("DEC-09: TEAM chat is ALLOWED when booking is confirmed with freelancers", async () => {
    confirmedBookingWithTeam = await Booking.create({
      client: client._id,
      contractor: contractor._id,
      freelancers: [freelancer._id],
      eventDate: new Date(Date.now() + 86400000 * 3),
      eventType: "Cinematography",
      location: "Karachi",
      status: "confirmed",
      agreedPrice: 50000,
    });

    const contractorRes = await getBookingMembership(contractor._id, confirmedBookingWithTeam._id);
    assert.strictEqual(canAccessChannel(contractorRes.membership, "TEAM", confirmedBookingWithTeam), true);

    const freelancerRes = await getBookingMembership(freelancer._id, confirmedBookingWithTeam._id);
    assert.strictEqual(freelancerRes.membership, "freelancer");
    assert.strictEqual(canAccessChannel(freelancerRes.membership, "TEAM", confirmedBookingWithTeam), true);
  });

  await t.test("Contractor-rates-freelancer review path works upon completion", async () => {
    confirmedBookingWithTeam.status = "completed";
    await confirmedBookingWithTeam.save();

    await FreelancerInvitation.create({
      booking: confirmedBookingWithTeam._id,
      contractor: contractor._id,
      freelancer: freelancer._id,
      status: "accepted",
    });

    const mockReq = {
      user: { id: contractor._id.toString() },
      body: {
        bookingId: confirmedBookingWithTeam._id.toString(),
        targetId: freelancer._id.toString(),
        targetType: "freelancer",
        rating: 5,
        comment: "Outstanding second shooter work!",
      },
    };

    let statusCode = 0;
    let jsonBody = null;
    const mockRes = {
      status(c) { statusCode = c; return this; },
      json(b) { jsonBody = b; return this; },
    };

    await reviewController.createReview(mockReq, mockRes);
    assert.strictEqual(statusCode, 201, "Contractor review of freelancer must succeed with 201");
    assert.strictEqual(jsonBody.data.targetType, "freelancer");

    const profile = await PhotographerProfile.findOne({ user: freelancer._id });
    assert.strictEqual(profile.averageRating, 5);
    assert.strictEqual(profile.totalReviews, 1);
  });
});
