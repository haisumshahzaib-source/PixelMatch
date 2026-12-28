// ============================================================
// PixelMatch - Payment Routes (FR-10)
// ============================================================

const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/payment.controller");
const { authenticate, isClient, isAdmin } = require("../middleware/auth.middleware");
const { upload, verifyMagicBytes, handleUploadError } = require("../middleware/upload.middleware");
const { validate, createPaymentSchema } = require("../middleware/validate.middleware");

// ── CREATE ──
// POST /payments/create — Create real Stripe PaymentIntent & order
router.post("/create", authenticate, isClient, validate(createPaymentSchema), paymentController.createPaymentOrder);

// POST /payments/intent — Backward-compatible alias for create
router.post("/intent", authenticate, isClient, validate(createPaymentSchema), paymentController.createPaymentIntent);

// POST /payments/webhook — Stripe Webhook (No auth middleware: verified via stripe signature)
router.post("/webhook", paymentController.stripeWebhook);

// POST /payments/:paymentId/demo-confirm — Demo card charge (PAYMENTS_MODE=demo only)
router.post("/:paymentId/demo-confirm", authenticate, paymentController.confirmDemoPayment);

// GET /payments/status/:paymentId — Check / poll order status
router.get("/status/:paymentId", authenticate, paymentController.getPaymentStatus);

// POST /payments/direct — Direct payment / contractor payout record
router.post("/direct", authenticate, paymentController.createDirectPayment);

// ── READ ──
// GET /payments/history — EasyKhata-style ledger for logged-in user
router.get("/history", authenticate, paymentController.getPaymentHistory);

// GET /payments/booking/:bookingId — Payments for a specific booking
router.get("/booking/:bookingId", authenticate, paymentController.getPaymentsByBooking);

// GET /payments/:paymentId/proof — Payer + Admin access to uploaded proof
router.get("/:paymentId/proof", authenticate, paymentController.getPaymentProof);

// GET /payments/:paymentId — Single payment detail
router.get("/:paymentId", authenticate, paymentController.getPaymentDetail);

// ── UPDATE ──
// POST /payments/:paymentId/release — Release escrow to photographer
router.post("/:paymentId/release", authenticate, paymentController.releaseEscrow);

// POST /payments/:paymentId/refund — Refund escrow to client
router.post("/:paymentId/refund", authenticate, paymentController.refundEscrow);

// ── CONTROLLED PAYMENT TRANSITIONS ──
// POST /payments/:paymentId/proof — Upload manual transfer proof receipt
router.post(
  "/:paymentId/proof",
  authenticate,
  upload.single("image"),
  verifyMagicBytes,
  handleUploadError,
  paymentController.uploadPaymentProof
);

// PATCH /payments/:paymentId/confirm-proof — Admin confirms proof and transitions to escrow
router.patch(
  "/:paymentId/confirm-proof",
  authenticate,
  isAdmin,
  paymentController.confirmPaymentProof
);

// PATCH /payments/:paymentId/reject-proof — Admin rejects proof and reverts to unpaid
router.patch(
  "/:paymentId/reject-proof",
  authenticate,
  isAdmin,
  paymentController.rejectPaymentProof
);

// POST /payments/freelancer-payout — Contractor pays team freelancer (T8.2)
router.post(
  "/freelancer-payout",
  authenticate,
  paymentController.createFreelancerPayout
);

// ── DEC-13: Deprecated Mutation & Deletion Routes ────────────────────────────
router.put("/:paymentId", paymentController.updatePayment);
router.delete("/:paymentId", paymentController.deletePayment);

module.exports = router;

