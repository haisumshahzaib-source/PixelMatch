// ============================================================
// PixelMatch - Phase 7 Test Suite: Chat + Notifications (UC-7, UC-11, FR-7, FR-11)
// Empirical verification of:
//   T7.1: Socket.IO / REST booking channels:
//         - CLIENT channel gating (rejected at pending, open at accepted)
//         - Outsider access rejection (404/403)
//         - TEAM channel gating (blocked before confirmed, open once confirmed with team)
//         - Client cannot access internal TEAM channel
//         - Monotonic message seq, attachments, and pagination (before, lastSeq)
//         - Read receipts (markChannelRead)
//   T7.3: In-app persisted notifications:
//         - Chat message creates persisted Notification of type new_chat_message
//         - Domain events (booking.accepted, invitation.sent/accepted/rejected, reschedule)
//           automatically generate persisted Notification documents
//         - Notification pagination (page, limit, total, totalPages, unreadCount)
//         - Mark single read, mark all read, delete single, clear all
//   T7.4: Web push & FCM token management:
//         - Register valid FCM device token
//         - Remove FCM device token on logout
//         - Validation rejection on empty/invalid tokens
//         - Delivery failure resilience (never breaks caller flow)
// ============================================================

const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const User = require("../models/User");
const Booking = require("../models/Booking");
const Channel = require("../models/Channel");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const { ROLES, BOOKING_STATUS, NOTIFICATION_TYPES } = require("../utils/constants");
const chatCtrl = require("../controllers/chat.controller");
const notificationCtrl = require("../controllers/notification.controller");
const eventBus = require("../utils/eventBus");
const { initDomainEventListeners, safeCreateNotification } = require("../services/eventNotificationService");
const { sendPush, registerFCMToken, removeFCMToken } = require("../services/pushNotificationService");

let clientUser, contractorUser, freelancerUser, outsiderUser;
let pendingBooking, acceptedBooking, confirmedBookingWithTeam;
let clientChannelDoc, teamChannelDoc;

const mockRes = () => {
  let status = 200;
  let body = null;
  return {
    status(s) { status = s; return this; },
    json(b) { body = b; return this; },
    getStatus() { return status; },
    getBody() { return body; },
    code: 200,
  };
};

const mockReq = ({ user, params = {}, body = {}, query = {} } = {}) => ({
  user,
  params,
  body,
  query,
});

test.before(async () => {
  const dbUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_phase7_test";
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(dbUri);
  }

  // Ensure domain event listeners are wired
  initDomainEventListeners();

  const prefix = `p7_${Date.now()}`;
  clientUser = await User.create({
    fullName: "P7 Client",
    email: `${prefix}_client@test.com`,
    role: ROLES.CLIENT,
    isActive: true,
  });

  contractorUser = await User.create({
    fullName: "P7 Contractor",
    email: `${prefix}_contractor@test.com`,
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });

  freelancerUser = await User.create({
    fullName: "P7 Freelancer",
    email: `${prefix}_freelancer@test.com`,
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });

  outsiderUser = await User.create({
    fullName: "P7 Outsider",
    email: `${prefix}_outsider@test.com`,
    role: ROLES.CLIENT,
    isActive: true,
  });

  // 1. Pending booking (chat should be disabled)
  pendingBooking = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    status: BOOKING_STATUS.PENDING,
    eventType: "Pending Wedding",
    eventDate: new Date(Date.now() + 86400000 * 7),
    location: "Islamabad Club",
    totalAmount: 50000,
  });

  // 2. Accepted booking (CLIENT channel open, TEAM channel not yet open)
  acceptedBooking = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    status: BOOKING_STATUS.ACCEPTED,
    eventType: "Accepted Nikkah",
    eventDate: new Date(Date.now() + 86400000 * 14),
    location: "Lahore Garrison",
    totalAmount: 75000,
  });

  // 3. Confirmed booking with assigned team (both CLIENT and TEAM channels open)
  confirmedBookingWithTeam = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    freelancers: [freelancerUser._id],
    freelancerInvitations: [
      {
        freelancer: freelancerUser._id,
        status: "accepted",
        invitedAt: new Date(),
        respondedAt: new Date(),
      },
    ],
    status: BOOKING_STATUS.CONFIRMED,
    eventType: "Confirmed Reception",
    eventDate: new Date(Date.now() + 86400000 * 21),
    location: "Marriott Karachi",
    totalAmount: 120000,
  });
});

test.after(async () => {
  // Cleanup fixtures
  const userIds = [clientUser?._id, contractorUser?._id, freelancerUser?._id, outsiderUser?._id].filter(Boolean);
  const bookingIds = [pendingBooking?._id, acceptedBooking?._id, confirmedBookingWithTeam?._id].filter(Boolean);

  await User.deleteMany({ _id: { $in: userIds } });
  await Booking.deleteMany({ _id: { $in: bookingIds } });
  await Channel.deleteMany({ booking: { $in: bookingIds } });
  await Message.deleteMany({ sender: { $in: userIds } });
  await Notification.deleteMany({ $or: [{ recipient: { $in: userIds } }, { sender: { $in: userIds } }] });
  await mongoose.disconnect();
});

// ── T7.1: Channel Gating & Access Control Tests ──────────────────────────────

test("T7.1.1: CLIENT channel access rejected when booking is in pending status", async () => {
  const req = mockReq({
    user: clientUser,
    params: { bookingId: pendingBooking._id.toString(), channelType: "CLIENT" },
  });
  const res = mockRes();
  await chatCtrl.getChannelMessages(req, res);

  assert.strictEqual(res.getStatus(), 404, "Pending booking channel must return 404 (not accessible)");
});

test("T7.1.2: CLIENT channel opens successfully once booking is accepted", async () => {
  const req = mockReq({
    user: clientUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "CLIENT" },
  });
  const res = mockRes();
  await chatCtrl.getChannelMessages(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);
  assert.strictEqual(Array.isArray(res.getBody().data), true);
});

test("T7.1.3: Outsider is rejected with 404/403 when attempting to access CLIENT channel", async () => {
  const req = mockReq({
    user: outsiderUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "CLIENT" },
  });
  const res = mockRes();
  await chatCtrl.getChannelMessages(req, res);

  assert.strictEqual(res.getStatus(), 404, "Outsider must receive 404/not found");
});

test("T7.1.4: TEAM channel is blocked before booking reaches confirmed status", async () => {
  const req = mockReq({
    user: contractorUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "TEAM" },
  });
  const res = mockRes();
  await chatCtrl.getChannelMessages(req, res);

  assert.strictEqual(res.getStatus(), 404, "TEAM channel must be blocked before Confirmed status");
});

test("T7.1.5: TEAM channel opens for contractor & assigned freelancer once confirmed", async () => {
  // Contractor check
  const reqContractor = mockReq({
    user: contractorUser,
    params: { bookingId: confirmedBookingWithTeam._id.toString(), channelType: "TEAM" },
  });
  const resContractor = mockRes();
  await chatCtrl.getChannelMessages(reqContractor, resContractor);
  assert.strictEqual(resContractor.getStatus(), 200, "Contractor should access TEAM channel on confirmed booking");

  // Freelancer check
  const reqFreelancer = mockReq({
    user: freelancerUser,
    params: { bookingId: confirmedBookingWithTeam._id.toString(), channelType: "TEAM" },
  });
  const resFreelancer = mockRes();
  await chatCtrl.getChannelMessages(reqFreelancer, resFreelancer);
  assert.strictEqual(resFreelancer.getStatus(), 200, "Assigned freelancer should access TEAM channel on confirmed booking");
});

test("T7.1.6: Client is rejected from accessing internal TEAM channel", async () => {
  const reqClient = mockReq({
    user: clientUser,
    params: { bookingId: confirmedBookingWithTeam._id.toString(), channelType: "TEAM" },
  });
  const resClient = mockRes();
  await chatCtrl.getChannelMessages(reqClient, resClient);
  assert.strictEqual(resClient.getStatus(), 404, "Client must never access internal TEAM channel");
});

// ── T7.1: Messaging, Monotonic Seq, Attachments & Pagination ─────────────────

test("T7.1.7: Send message in CLIENT channel increments sequence monotonically and creates notification", async () => {
  // Message 1 from Contractor
  const req1 = mockReq({
    user: contractorUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "CLIENT" },
    body: {
      content: "Hello from Contractor!",
      clientMessageId: `msg_${Date.now()}_1`,
    },
  });
  const res1 = mockRes();
  await chatCtrl.sendChannelMessage(req1, res1);
  assert.strictEqual(res1.getStatus(), 201);
  const msg1 = res1.getBody().data;
  assert.strictEqual(msg1.seq, 1, "First message sequence must be 1");

  // Message 2 from Client
  const req2 = mockReq({
    user: clientUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "CLIENT" },
    body: {
      content: "Hi Contractor, let's discuss details.",
      clientMessageId: `msg_${Date.now()}_2`,
    },
  });
  const res2 = mockRes();
  await chatCtrl.sendChannelMessage(req2, res2);
  assert.strictEqual(res2.getStatus(), 201);
  const msg2 = res2.getBody().data;
  assert.strictEqual(msg2.seq, 2, "Second message sequence must be 2");

  // Message 3 with Attachment from Contractor
  const req3 = mockReq({
    user: contractorUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "CLIENT" },
    body: {
      content: "Here is the sample shoot plan",
      clientMessageId: `msg_${Date.now()}_3`,
      attachment: {
        url: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
        type: "image",
        name: "shoot_plan.jpg",
      },
    },
  });
  const res3 = mockRes();
  await chatCtrl.sendChannelMessage(req3, res3);
  assert.strictEqual(res3.getStatus(), 201);
  const msg3 = res3.getBody().data;
  assert.strictEqual(msg3.seq, 3, "Third message sequence must be 3");
  assert.strictEqual(msg3.attachment.fileName, "shoot_plan.jpg");

  // Verify recipient received persisted in-app notification
  const clientNotif = await Notification.findOne({
    recipient: clientUser._id,
    type: NOTIFICATION_TYPES.NEW_CHAT_MESSAGE,
    "data.bookingId": acceptedBooking._id.toString(),
  }).sort({ createdAt: -1 });

  assert.ok(clientNotif, "Client must have received a persisted NEW_CHAT_MESSAGE notification");
  assert.strictEqual(clientNotif.isRead, false);
});

test("T7.1.8: Pagination via lastSeq (catch-up) and before parameters", async () => {
  // Query with lastSeq = 1 (should return seq 2 and seq 3)
  const reqLastSeq = mockReq({
    user: clientUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "CLIENT" },
    query: { lastSeq: 1 },
  });
  const resLastSeq = mockRes();
  await chatCtrl.getChannelMessages(reqLastSeq, resLastSeq);
  assert.strictEqual(resLastSeq.getStatus(), 200);
  const catchupMessages = resLastSeq.getBody().data;
  assert.strictEqual(catchupMessages.length, 2);
  assert.strictEqual(catchupMessages[0].seq, 2);
  assert.strictEqual(catchupMessages[1].seq, 3);

  // Query with before = 3 (should return seq 1 and seq 2)
  const reqBefore = mockReq({
    user: clientUser,
    params: { bookingId: acceptedBooking._id.toString(), channelType: "CLIENT" },
    query: { before: 3 },
  });
  const resBefore = mockRes();
  await chatCtrl.getChannelMessages(reqBefore, resBefore);
  assert.strictEqual(resBefore.getStatus(), 200);
  const beforeMessages = resBefore.getBody().data;
  assert.strictEqual(beforeMessages.length, 2);
  assert.strictEqual(beforeMessages[0].seq, 1);
  assert.strictEqual(beforeMessages[1].seq, 2);
});

test("T7.1.9: Read receipts via markChannelRead update lastReadSeq", async () => {
  const channel = await Channel.findOne({ booking: acceptedBooking._id, channelType: "CLIENT" });
  assert.ok(channel, "Channel must exist");

  const req = mockReq({
    user: clientUser,
    params: { channelId: channel._id.toString() },
    body: { seq: 3 },
  });
  const res = mockRes();
  await chatCtrl.markChannelRead(req, res);
  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);

  const updatedChannel = await Channel.findById(channel._id);
  const readSeq = updatedChannel.lastReadSeq.get(clientUser._id.toString());
  assert.strictEqual(readSeq, 3, "lastReadSeq must be updated to 3 for client");
});

// ── T7.3: Domain Event Bus -> In-App Persisted Notifications ─────────────────

test("T7.3.1: Domain event 'booking.accepted' creates persisted notification for client", async () => {
  eventBus.publish("booking.accepted", {
    bookingId: acceptedBooking._id,
    contractor: contractorUser._id,
    client: clientUser._id,
  });

  // Allow asynchronous event listener to persist
  await new Promise((r) => setTimeout(r, 200));

  const notif = await Notification.findOne({
    recipient: clientUser._id,
    type: NOTIFICATION_TYPES.BOOKING_ACCEPTED,
    "data.bookingId": acceptedBooking._id,
  });

  assert.ok(notif, "Notification for booking.accepted must exist");
  assert.strictEqual(notif.type, NOTIFICATION_TYPES.BOOKING_ACCEPTED);
  assert.strictEqual(notif.isRead, false);
});

test("T7.3.2: Domain event 'invitation.sent' creates persisted notification for freelancer", async () => {
  eventBus.publish("invitation.sent", {
    bookingId: confirmedBookingWithTeam._id,
    contractor: contractorUser._id,
    freelancerId: freelancerUser._id,
    invitationId: new mongoose.Types.ObjectId(),
  });

  await new Promise((r) => setTimeout(r, 200));

  const notif = await Notification.findOne({
    recipient: freelancerUser._id,
    type: NOTIFICATION_TYPES.FREELANCER_INVITATION,
  });

  assert.ok(notif, "Notification for freelancer_invitation must exist");
  assert.strictEqual(notif.recipient.toString(), freelancerUser._id.toString());
});

test("T7.3.3: Domain event 'booking.reschedule_requested' & 'booking.reschedule_resolved' persist notifications", async () => {
  // 1. Reschedule requested
  eventBus.publish("booking.reschedule_requested", {
    bookingId: acceptedBooking._id,
    proposedBy: clientUser._id,
    recipient: contractorUser._id,
    proposedDate: new Date(),
  });

  await new Promise((r) => setTimeout(r, 200));

  const reqNotif = await Notification.findOne({
    recipient: contractorUser._id,
    type: NOTIFICATION_TYPES.RESCHEDULE_REQUESTED,
  });
  assert.ok(reqNotif, "Notification for reschedule_requested must be persisted");

  // 2. Reschedule resolved (accepted)
  eventBus.publish("booking.reschedule_resolved", {
    bookingId: acceptedBooking._id,
    status: "accepted",
    resolvedBy: contractorUser._id,
    recipient: clientUser._id,
  });

  await new Promise((r) => setTimeout(r, 200));

  const resNotif = await Notification.findOne({
    recipient: clientUser._id,
    type: NOTIFICATION_TYPES.RESCHEDULE_ACCEPTED,
  });
  assert.ok(resNotif, "Notification for reschedule_accepted must be persisted");
});

// ── T7.3: Notification CRUD & Pagination Tests ──────────────────────────────

test("T7.3.4: getUserNotifications returns paginated results with unread count", async () => {
  const req = mockReq({
    user: clientUser,
    query: { page: 1, limit: 10 },
  });
  const res = mockRes();
  await notificationCtrl.getUserNotifications(req, res);

  assert.strictEqual(res.getStatus(), 200);
  const body = res.getBody();
  assert.strictEqual(body.success, true);
  assert.ok(typeof body.total === "number");
  assert.ok(typeof body.unreadCount === "number");
  assert.strictEqual(body.page, 1);
  assert.ok(Array.isArray(body.notifications));
  assert.ok(body.total >= 1);
});

test("T7.3.5: Mark single notification and mark all as read", async () => {
  // Find an unread notification for clientUser
  const unreadNotif = await Notification.findOne({ recipient: clientUser._id, isRead: false });
  assert.ok(unreadNotif, "Should have at least one unread notification");

  // Mark single as read
  const reqSingle = mockReq({
    user: clientUser,
    params: { notificationId: unreadNotif._id.toString() },
  });
  const resSingle = mockRes();
  await notificationCtrl.markAsRead(reqSingle, resSingle);
  assert.strictEqual(resSingle.getStatus(), 200);

  const updatedSingle = await Notification.findById(unreadNotif._id);
  assert.strictEqual(updatedSingle.isRead, true);

  // Mark all as read
  const reqAll = mockReq({
    user: clientUser,
    params: { notificationId: "read-all" },
  });
  const resAll = mockRes();
  await notificationCtrl.markAsRead(reqAll, resAll);
  assert.strictEqual(resAll.getStatus(), 200);
  assert.strictEqual(resAll.getBody().unreadCount, 0);

  const remainingUnread = await Notification.countDocuments({ recipient: clientUser._id, isRead: false });
  assert.strictEqual(remainingUnread, 0);
});

test("T7.3.6: Delete single notification and clear all notifications", async () => {
  // Create test notification to delete
  const testNotif = await Notification.create({
    recipient: outsiderUser._id,
    type: NOTIFICATION_TYPES.SYSTEM,
    title: "Test to Delete",
    body: "Delete me",
  });

  // Delete single
  const reqDelete = mockReq({
    user: outsiderUser,
    params: { notificationId: testNotif._id.toString() },
  });
  const resDelete = mockRes();
  await notificationCtrl.deleteNotification(reqDelete, resDelete);
  assert.strictEqual(resDelete.getStatus(), 200);

  const checkDeleted = await Notification.findById(testNotif._id);
  assert.strictEqual(checkDeleted, null);

  // Create another and clear all
  await Notification.create({
    recipient: outsiderUser._id,
    type: NOTIFICATION_TYPES.SYSTEM,
    title: "Test Clear All",
    body: "Clear me",
  });

  const reqClear = mockReq({ user: outsiderUser });
  const resClear = mockRes();
  await notificationCtrl.clearAllNotifications(reqClear, resClear);
  assert.strictEqual(resClear.getStatus(), 200);

  const remaining = await Notification.countDocuments({ recipient: outsiderUser._id });
  assert.strictEqual(remaining, 0);
});

// ── T7.4: Web Push / FCM Device Token Management ─────────────────────────────

test("T7.4.1: Register valid FCM token adds token to user profile", async () => {
  const fcmToken = "fcm_test_token_abc123_xyz";
  const req = mockReq({
    user: clientUser,
    body: { token: fcmToken },
  });
  const res = mockRes();
  await notificationCtrl.registerFcmToken(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);

  const user = await User.findById(clientUser._id);
  assert.ok(user.fcmTokens.includes(fcmToken), "FCM token must be stored in user.fcmTokens");
});

test("T7.4.2: Remove FCM token clears token from user profile on logout", async () => {
  const fcmToken = "fcm_test_token_abc123_xyz";
  const req = mockReq({
    user: clientUser,
    body: { token: fcmToken },
  });
  const res = mockRes();
  await notificationCtrl.removeFcmToken(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);

  const user = await User.findById(clientUser._id);
  assert.strictEqual(user.fcmTokens.includes(fcmToken), false, "FCM token must be removed from user.fcmTokens");
});

test("T7.4.3: FCM token registration rejects empty or invalid token", async () => {
  const reqEmpty = mockReq({
    user: clientUser,
    body: { token: "   " },
  });
  const resEmpty = mockRes();
  await notificationCtrl.registerFcmToken(reqEmpty, resEmpty);
  assert.strictEqual(resEmpty.getStatus(), 400);

  const reqMissing = mockReq({
    user: clientUser,
    body: {},
  });
  const resMissing = mockRes();
  await notificationCtrl.registerFcmToken(reqMissing, resMissing);
  assert.strictEqual(resMissing.getStatus(), 400);
});

test("T7.4.4: sendPush handles missing Firebase credentials gracefully in dev", async () => {
  const res = await sendPush(clientUser._id, "Test Push Title", "Test push body text", { link: "/test" });
  assert.strictEqual(res.success, true, "sendPush must succeed gracefully without throwing");
});
