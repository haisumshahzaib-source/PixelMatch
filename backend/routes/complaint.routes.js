// ============================================================
// PixelMatch - Complaint Routes
// Dispute submissions, user complaint history, admin moderation.
// ============================================================

const express = require("express");
const router = express.Router();
const complaintController = require("../controllers/complaint.controller");
const { authenticate, isAdmin } = require("../middleware/auth.middleware");

router.post("/", authenticate, complaintController.submitComplaint);
router.get("/user", authenticate, complaintController.getUserComplaints);
router.get("/admin/all", authenticate, isAdmin, complaintController.getAllComplaints);
router.patch("/admin/:id/resolve", authenticate, isAdmin, complaintController.resolveComplaint);

module.exports = router;
