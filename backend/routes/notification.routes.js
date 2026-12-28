// ============================================================
// PixelMatch - Notification Routes (FR-11)
// In-app notifications CRUD operations & read receipts.
// ============================================================

const express = require("express");
const router = express.Router();
const notificationController = require("../controllers/notification.controller");
const { authenticate } = require("../middleware/auth.middleware");

router.use(authenticate);

// ── CRUD Routes ──────────────────────────────────────────────
router.get("/", notificationController.getUserNotifications);
router.post("/", notificationController.createNotification);
router.post("/fcm-token", notificationController.registerFcmToken);
router.delete("/fcm-token", notificationController.removeFcmToken);
router.patch("/read-all", notificationController.markAsRead);
router.patch("/:notificationId/read", notificationController.markAsRead);
router.delete("/clear-all", notificationController.clearAllNotifications);
router.delete("/:notificationId", notificationController.deleteNotification);

module.exports = router;
