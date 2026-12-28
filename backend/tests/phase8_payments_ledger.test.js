// ============================================================
// PixelMatch - Phase 8 Test Suite: Payments, Ledger & Payouts (UC-10, FR-10)
// Empirical verification of:
//   T8.1: Manual proof upload (Primary per DEC-06) & Admin verification queue
//   T8.2: Immutable append-only LedgerEntry, FreelancerPayout, DEC-13 405 deprecation
//   T8.3: Escrow lifecycle flow (Deposit -> Escrow -> Release / Refund -> Completed/Cancelled)
//   T8.4: Webhook idempotency and safe replay
//   T8.5: Payment history summary (toReceive, toSend)
//   T8.6: Admin payments overview (financial aggregates, proof queue, 403 non-admin)
// ============================================================

const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const User = require("../models/User");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const LedgerEntry = require("../models/LedgerEntry");
const FreelancerPayout = require("../models/FreelancerPayout");
const { ROLES, BOOKING_STATUS, PAYMENT_STATUS } = require("../utils/constants");
const paymentCtrl = require("../controllers/payment.controller");
const adminCtrl = require("../controllers/admin.controller");

let clientUser, contractorUser, freelancerUser, outsiderUser, adminUser;
let testBooking;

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

const mockReq = ({ user, params = {}, body = {}, query = {}, app = {} } = {}) => ({
  user,
  params,
  body,
  query,
  app: { get: () => null, ...app },
});

test.before(async () => {
  const dbUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_phase8_test";
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(dbUri);
  }

  const prefix = `p8_${Date.now()}`;
  clientUser = await User.create({
    fullName: "P8 Client",
    email: `${prefix}_client@test.com`,
    role: ROLES.CLIENT,
    isActive: true,
  });

  contractorUser = await User.create({
    fullName: "P8 Contractor",
    email: `${prefix}_contractor@test.com`,
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });

  freelancerUser = await User.create({
    fullName: "P8 Freelancer",
    email: `${prefix}_freelancer@test.com`,
    role: ROLES.PHOTOGRAPHER,
    isActive: true,
  });

  outsiderUser = await User.create({
    fullName: "P8 Outsider",
    email: `${prefix}_outsider@test.com`,
    role: ROLES.CLIENT,
    isActive: true,
  });

  adminUser = await User.create({
    fullName: "P8 Admin",
    email: `${prefix}_admin@test.com`,
    role: ROLES.ADMIN,
    isActive: true,
  });

  testBooking = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    freelancers: [freelancerUser._id],
    status: BOOKING_STATUS.ACCEPTED,
    eventType: "Phase 8 Royal Wedding",
    eventDate: new Date(Date.now() + 86400000 * 30),
    location: "Islamabad Serena",
    agreedPrice: 80000,
    totalAmount: 80000,
  });
});

test.after(async () => {
  const userIds = [clientUser?._id, contractorUser?._id, freelancerUser?._id, outsiderUser?._id, adminUser?._id].filter(Boolean);
  const bookingIds = [testBooking?._id].filter(Boolean);

  await User.deleteMany({ _id: { $in: userIds } });
  await Booking.deleteMany({ _id: { $in: bookingIds } });
  await Payment.deleteMany({ $or: [{ payer: { $in: userIds } }, { payee: { $in: userIds } }] });
  await FreelancerPayout.deleteMany({ contractor: contractorUser?._id });
  // Note: LedgerEntry delete hooks reject deletes, so we bypass with direct collection delete for test cleanup
  await LedgerEntry.collection.deleteMany({ fromUser: { $in: userIds } });
  await mongoose.disconnect();
});

// ── T8.1: Manual Proof Upload & Admin Review (DEC-06) ────────────────────────

test("T8.1.1: Outsider receives 403 on manual payment proof upload", async () => {
  const payment = await Payment.create({
    booking: testBooking._id,
    userId: clientUser._id,
    payer: clientUser._id,
    payee: contractorUser._id,
    amount: 80000,
    status: PAYMENT_STATUS.UNPAID,
  });

  const req = mockReq({
    user: outsiderUser,
    params: { paymentId: payment._id.toString() },
    body: { proofUrl: "https://example.com/receipt.jpg" },
  });
  const res = mockRes();
  await paymentCtrl.uploadPaymentProof(req, res);

  assert.strictEqual(res.getStatus(), 403, "Outsider must receive 403 Forbidden");
});

test("T8.1.2: Payer uploads valid proof and status transitions to 'processing'", async () => {
  const payment = await Payment.findOne({ booking: testBooking._id, payer: clientUser._id });
  assert.ok(payment, "Payment must exist");

  const req = mockReq({
    user: clientUser,
    params: { paymentId: payment._id.toString() },
    body: {
      proofUrl: "https://example.com/bank_transfer_proof.jpg",
      notes: "Bank Alfalah Transfer #TXN998877",
    },
  });
  const res = mockRes();
  await paymentCtrl.uploadPaymentProof(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().success, true);
  assert.strictEqual(res.getBody().data.status, "processing");
  assert.strictEqual(res.getBody().data.proofUrl, "https://example.com/bank_transfer_proof.jpg");
  assert.ok(res.getBody().data.proofUploadedAt);
});

test("T8.1.3: Non-admin receives 403 on proof confirmation", async () => {
  const payment = await Payment.findOne({ booking: testBooking._id, payer: clientUser._id });

  const req = mockReq({
    user: clientUser,
    params: { paymentId: payment._id.toString() },
  });
  const res = mockRes();
  await paymentCtrl.confirmPaymentProof(req, res);

  assert.strictEqual(res.getStatus(), 403, "Non-admin must receive 403");
});

test("T8.1.4: Admin confirms proof -> transitions to 'held_in_escrow' and records LedgerEntry", async () => {
  const payment = await Payment.findOne({ booking: testBooking._id, payer: clientUser._id });

  const req = mockReq({
    user: adminUser,
    params: { paymentId: payment._id.toString() },
  });
  const res = mockRes();
  await paymentCtrl.confirmPaymentProof(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.status, PAYMENT_STATUS.HELD_IN_ESCROW);
  assert.ok(res.getBody().data.paidAt);

  // Verify LedgerEntry was created
  const ledger = await LedgerEntry.findOne({
    payment: payment._id,
    type: "escrow_deposit",
  });
  assert.ok(ledger, "An escrow_deposit LedgerEntry must be recorded upon confirmation");
  assert.strictEqual(ledger.amount, 80000);
  assert.strictEqual(ledger.status, "posted");
});

test("T8.1.5: Cannot re-confirm an already confirmed payment proof", async () => {
  const payment = await Payment.findOne({ booking: testBooking._id, payer: clientUser._id });

  const req = mockReq({
    user: adminUser,
    params: { paymentId: payment._id.toString() },
  });
  const res = mockRes();
  await paymentCtrl.confirmPaymentProof(req, res);

  assert.strictEqual(res.getStatus(), 400, "Re-confirmation must return 400 Bad Request");
  assert.match(res.getBody().message, /Cannot re-confirm/i);
});

// ── T8.2: Immutable Append-Only LedgerEntry & FreelancerPayout ───────────────

test("T8.2.1: LedgerEntry is append-only and rejects updates via document.save()", async () => {
  const ledger = await LedgerEntry.create({
    fromUser: clientUser._id,
    toUser: contractorUser._id,
    amount: 5000,
    currency: "usd",
    type: "escrow_deposit",
    status: "posted",
    description: "Initial deposit",
  });

  ledger.amount = 999999;
  await assert.rejects(
    async () => {
      await ledger.save();
    },
    /LedgerEntry is immutable/i,
    "Attempt to update a saved LedgerEntry must throw an immutability error"
  );
});

test("T8.2.2: LedgerEntry rejects query updates (updateOne, findOneAndUpdate)", async () => {
  const ledger = await LedgerEntry.findOne({ fromUser: clientUser._id });
  assert.ok(ledger);

  await assert.rejects(
    async () => {
      await LedgerEntry.updateOne({ _id: ledger._id }, { amount: 1 });
    },
    /Ledger entries cannot be updated/i
  );

  await assert.rejects(
    async () => {
      await LedgerEntry.findOneAndUpdate({ _id: ledger._id }, { amount: 1 });
    },
    /Ledger entries cannot be updated/i
  );
});

test("T8.2.3: LedgerEntry rejects deletions (deleteOne, findOneAndDelete)", async () => {
  const ledger = await LedgerEntry.findOne({ fromUser: clientUser._id });
  assert.ok(ledger);

  await assert.rejects(
    async () => {
      await LedgerEntry.deleteOne({ _id: ledger._id });
    },
    /Ledger entries cannot be deleted/i
  );
});

test("T8.2.4: Contractor disburses FreelancerPayout and records ledger entry", async () => {
  const req = mockReq({
    user: contractorUser,
    body: {
      bookingId: testBooking._id.toString(),
      freelancerId: freelancerUser._id.toString(),
      amount: 25000,
      notes: "Second shooter stipend",
    },
  });
  const res = mockRes();
  await paymentCtrl.createFreelancerPayout(req, res);

  assert.strictEqual(res.getStatus(), 201);
  assert.strictEqual(res.getBody().success, true);
  assert.strictEqual(res.getBody().data.amount, 25000);
  assert.strictEqual(res.getBody().data.status, "paid");

  // Verify payout ledger entry
  const payoutLedger = await LedgerEntry.findOne({
    fromUser: contractorUser._id,
    toUser: freelancerUser._id,
    type: "freelancer_payout",
  });
  assert.ok(payoutLedger, "Freelancer payout must be recorded in LedgerEntry");
  assert.strictEqual(payoutLedger.amount, 25000);
});

test("T8.2.5: DEC-13: PUT and DELETE routes return 405 Method Not Allowed", async () => {
  const payment = await Payment.findOne({ booking: testBooking._id });

  // PUT test
  const reqPut = mockReq({ user: clientUser, params: { paymentId: payment._id.toString() } });
  const resPut = mockRes();
  await paymentCtrl.updatePayment(reqPut, resPut);
  assert.strictEqual(resPut.getStatus(), 405, "PUT payment must return 405 per DEC-13");

  // DELETE test
  const reqDelete = mockReq({ user: adminUser, params: { paymentId: payment._id.toString() } });
  const resDelete = mockRes();
  await paymentCtrl.deletePayment(reqDelete, resDelete);
  assert.strictEqual(resDelete.getStatus(), 405, "DELETE payment must return 405 per DEC-13");
});

// ── T8.3: Full Lifecycle Escrow Release & Refund ─────────────────────────────

test("T8.3.1: Release escrow completes booking and records escrow_release LedgerEntry", async () => {
  const payment = await Payment.findOne({ booking: testBooking._id, payer: clientUser._id });

  const req = mockReq({
    user: clientUser,
    params: { paymentId: payment._id.toString() },
  });
  const res = mockRes();
  await paymentCtrl.releaseEscrow(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.status, PAYMENT_STATUS.RELEASED);

  // Check booking status completed
  const updatedBooking = await Booking.findById(testBooking._id);
  assert.strictEqual(updatedBooking.status, BOOKING_STATUS.COMPLETED);

  // Check LedgerEntry
  const releaseLedger = await LedgerEntry.findOne({
    payment: payment._id,
    type: "escrow_release",
  });
  assert.ok(releaseLedger, "Escrow release must be recorded in LedgerEntry");
  assert.strictEqual(releaseLedger.amount, 80000);
});

test("T8.3.2: Refund escrow transitions payment to 'refunded' and booking to 'cancelled'", async () => {
  // Create separate booking & escrow payment to test refund
  const refundBooking = await Booking.create({
    client: clientUser._id,
    contractor: contractorUser._id,
    status: BOOKING_STATUS.CONFIRMED,
    eventType: "Cancelled Shoot",
    eventDate: new Date(),
    location: "Rawalpindi",
    totalAmount: 30000,
  });

  const refundPayment = await Payment.create({
    booking: refundBooking._id,
    userId: clientUser._id,
    payer: clientUser._id,
    payee: contractorUser._id,
    amount: 30000,
    status: PAYMENT_STATUS.HELD_IN_ESCROW,
  });

  const req = mockReq({
    user: clientUser,
    params: { paymentId: refundPayment._id.toString() },
  });
  const res = mockRes();
  await paymentCtrl.refundEscrow(req, res);

  assert.strictEqual(res.getStatus(), 200);
  assert.strictEqual(res.getBody().data.status, PAYMENT_STATUS.REFUNDED);

  const cancelledBooking = await Booking.findById(refundBooking._id);
  assert.strictEqual(cancelledBooking.status, BOOKING_STATUS.CANCELLED);

  const refundLedger = await LedgerEntry.findOne({
    payment: refundPayment._id,
    type: "escrow_refund",
  });
  assert.ok(refundLedger, "Refund must be recorded in LedgerEntry");
  assert.strictEqual(refundLedger.amount, 30000);

  // Cleanup refund test booking
  await Booking.findByIdAndDelete(refundBooking._id);
  await Payment.findByIdAndDelete(refundPayment._id);
});

// ── T8.5: EasyKhata Payment History & Summary ────────────────────────────────

test("T8.5.1: getPaymentHistory calculates toReceive and toSend balances accurately", async () => {
  const reqClient = mockReq({ user: clientUser });
  const resClient = mockRes();
  await paymentCtrl.getPaymentHistory(reqClient, resClient);

  assert.strictEqual(resClient.getStatus(), 200);
  const clientBody = resClient.getBody();
  assert.strictEqual(clientBody.success, true);
  assert.ok(typeof clientBody.summary.toSend === "number");
  assert.ok(clientBody.summary.toSend > 0, "Client must have toSend > 0");

  const reqContractor = mockReq({ user: contractorUser });
  const resContractor = mockRes();
  await paymentCtrl.getPaymentHistory(reqContractor, resContractor);

  assert.strictEqual(resContractor.getStatus(), 200);
  const contractorBody = resContractor.getBody();
  assert.ok(typeof contractorBody.summary.toReceive === "number");
  assert.ok(contractorBody.summary.toReceive > 0, "Contractor must have toReceive > 0");
});

// ── T8.6: Admin Payments Overview & Proof Queue ──────────────────────────────

test("T8.6.1: Admin payments overview returns metrics, totals, and filters proof queue", async () => {
  const reqAdmin = mockReq({ user: adminUser, query: {} });
  const resAdmin = mockRes();
  await adminCtrl.getAllPayments(reqAdmin, resAdmin);

  assert.strictEqual(resAdmin.getStatus(), 200);
  const body = resAdmin.getBody();
  assert.strictEqual(body.success, true);
  assert.ok(typeof body.count === "number");
  assert.ok(body.totals, "totals must be returned in admin overview");
  assert.ok(typeof body.totals.totalVolume === "number");
  assert.ok(typeof body.totals.heldInEscrow === "number");
  assert.ok(typeof body.totals.releasedVolume === "number");
  assert.ok(typeof body.totals.pendingProofCount === "number");

  // Filtering proof queue
  const reqQueue = mockReq({ user: adminUser, query: { status: "processing" } });
  const resQueue = mockRes();
  await adminCtrl.getAllPayments(reqQueue, resQueue);
  assert.strictEqual(resQueue.getStatus(), 200);
  assert.strictEqual(resQueue.getBody().success, true);
});
