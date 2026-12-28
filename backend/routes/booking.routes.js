// ============================================================
// PixelMatch - Booking Routes
// Booking creation, status workflow, client/photographer booking lists.
// ============================================================

const express = require("express");
const router = express.Router();
const bookingController = require("../controllers/booking.controller");
const { authenticate, isClient, isPhotographer } = require("../middleware/auth.middleware");

const albumController = require("../controllers/album.controller");
const { upload, handleUploadError } = require("../middleware/upload.middleware");

router.post("/", authenticate, bookingController.createBooking);           // Any authenticated user can book
router.get("/time-options", bookingController.getTimeOptions);           // Morning/noon/evening/night slots
router.get("/client", authenticate, bookingController.getClientBookings);
router.get("/photographer", authenticate, isPhotographer, bookingController.getPhotographerBookings);
router.get("/:id", authenticate, bookingController.getBookingById);
router.patch("/:id/status", authenticate, bookingController.updateBookingStatus);
router.post("/:id/invite-freelancer", authenticate, isPhotographer, bookingController.inviteFreelancer);
router.patch("/:id/freelancer-response", authenticate, isPhotographer, bookingController.respondToFreelancerInvitation);
router.put("/:id/assign-freelancers", authenticate, isPhotographer, bookingController.assignFreelancersToBooking);
router.post("/:id/reschedule", authenticate, bookingController.requestReschedule);
router.patch("/:id/reschedule/respond", authenticate, bookingController.respondToReschedule);
router.get("/:id/album", authenticate, (req, res, next) => { req.params.bookingId = req.params.id; return albumController.getAlbum(req, res, next); });
router.post("/:id/album/photos", authenticate, upload.array("photos", 50), handleUploadError, (req, res, next) => { req.params.bookingId = req.params.id; return albumController.uploadPhotos(req, res, next); });

module.exports = router;
