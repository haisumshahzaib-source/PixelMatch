// ============================================================
// PixelMatch - Admin Routes
// Admin metrics, user list, user blocking, photographer verification.
// ============================================================

const express = require("express");
const router = express.Router();
const adminController = require("../controllers/admin.controller");
const { authenticate, isAdmin } = require("../middleware/auth.middleware");

router.get("/dashboard-stats", authenticate, isAdmin, adminController.getDashboardStats);
router.get("/analytics", authenticate, isAdmin, adminController.getAnalyticsReport);
router.get("/analytics/export", authenticate, isAdmin, adminController.exportAnalyticsCsv);
router.get("/users", authenticate, isAdmin, adminController.getAllUsers);
router.post("/users", authenticate, isAdmin, adminController.createUser);
router.get("/users/:userId", authenticate, isAdmin, adminController.getUserById);
router.patch("/users/:userId", authenticate, isAdmin, adminController.updateUser);
router.delete("/users/:userId", authenticate, isAdmin, adminController.deleteUser);
router.patch("/users/:userId/block", authenticate, isAdmin, adminController.toggleUserBlock);
router.patch("/users/:userId/suspend", authenticate, isAdmin, adminController.toggleUserSuspend);
router.post("/users/:userId/force-logout", authenticate, isAdmin, adminController.forceLogoutUser);
router.get("/photographers", authenticate, isAdmin, adminController.getPhotographerProfiles);
router.get("/photographers/:photographerProfileId", authenticate, isAdmin, adminController.getPhotographerProfileDetail);
router.patch("/photographers/:photographerProfileId/verify", authenticate, isAdmin, adminController.verifyPhotographer);
router.get("/bookings", authenticate, isAdmin, adminController.getAllBookings);
router.patch("/bookings/:bookingId/status", authenticate, isAdmin, adminController.updateBookingStatusByAdmin);
router.get("/payments", authenticate, isAdmin, adminController.getAllPayments);
router.get("/ai-monitor", authenticate, isAdmin, adminController.getAiMonitor);

module.exports = router;
