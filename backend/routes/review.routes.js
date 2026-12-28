// ============================================================
// PixelMatch - Review Routes (FR-9)
// Client & Contractor ratings & reviews after booking completion.
// ============================================================

const express = require("express");
const router = express.Router();
const reviewController = require("../controllers/review.controller");
const { authenticate } = require("../middleware/auth.middleware");

router.post("/", authenticate, reviewController.createReview);
router.get("/my", authenticate, reviewController.getMyReviews);
router.get("/booking/:bookingId", authenticate, reviewController.getBookingReview);
router.get("/photographer/:photographerId", reviewController.getPhotographerReviews);

module.exports = router;
