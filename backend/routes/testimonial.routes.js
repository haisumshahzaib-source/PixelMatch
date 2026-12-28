// ============================================================
// PixelMatch - Testimonial Routes
// Client testimonial submission, profile display, moderation.
// ============================================================

const express = require("express");
const router = express.Router();
const testimonialController = require("../controllers/testimonial.controller");
const { authenticate, isAdmin } = require("../middleware/auth.middleware");

router.get("/", testimonialController.getApprovedTestimonials);
// Any signed-in person may review a photographer (not themselves); see controller.
router.post("/", authenticate, testimonialController.submitTestimonial);
router.get("/photographer/:photographerId", testimonialController.getPhotographerTestimonials);
router.patch("/:id/approve", authenticate, isAdmin, testimonialController.toggleApproveTestimonial);

module.exports = router;
