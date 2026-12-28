// ============================================================
// PixelMatch - Freelancer Routes
// Contractor project invitations, responses, and contractor freelancer search.
// ============================================================

const express = require("express");
const router = express.Router();
const freelancerController = require("../controllers/freelancer.controller");
const { authenticate, isPhotographer } = require("../middleware/auth.middleware");

router.post("/invite", authenticate, isPhotographer, freelancerController.inviteFreelancer);
router.get("/invitations", authenticate, isPhotographer, freelancerController.getFreelancerInvitations);
router.patch("/invitations/:invitationId", authenticate, isPhotographer, freelancerController.respondToInvitation);
router.post("/invitations/:invitationId/respond", authenticate, isPhotographer, freelancerController.respondToInvitation);
router.get("/search", authenticate, isPhotographer, freelancerController.searchFreelancers);

module.exports = router;
