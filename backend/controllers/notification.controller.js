// ============================================================
// PixelMatch - Notification Controller (FR-11)
// In-app user notifications, CRUD management, and read receipts.
// ============================================================

const Notification = require("../models/Notification");
const { NOTIFICATION_TYPES } = require("../utils/constants");

// ------------------------------------------------------------
// Get User Notifications (FR-11)
// ------------------------------------------------------------
exports.getUserNotifications = async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
        const skip = (page - 1) * limit;

        const [notifications, total, unreadCount] = await Promise.all([
            Notification.find({ recipient: req.user.id })
                .populate("sender", "firstName lastName fullName avatar")
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit),
            Notification.countDocuments({ recipient: req.user.id }),
            Notification.countDocuments({ recipient: req.user.id, isRead: false }),
        ]);

        return res.status(200).json({
            success: true,
            unreadCount,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            notifications,
            data: notifications,
        });

    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch notifications failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Create Custom Notification (CRUD Create)
// ------------------------------------------------------------
exports.createNotification = async (req, res) => {
    try {
        const { recipientId, type, title, body, data } = req.body;
        const senderId = req.user.id;

        if (!recipientId || !title || !body) {
            return res.status(400).json({
                success: false,
                message: "Recipient ID, title, and body are required.",
            });
        }

        const validTypes = Object.values(NOTIFICATION_TYPES);
        const notifType = validTypes.includes(type) ? type : NOTIFICATION_TYPES.BOOKING_REQUEST;

        const notification = await Notification.create({
            recipient: recipientId,
            sender: senderId,
            type: notifType,
            title: title.trim(),
            body: body.trim(),
            data: data || {},
            isRead: false,
            readAt: null,
        });

        const populated = await Notification.findById(notification._id)
            .populate("sender", "firstName lastName fullName avatar");

        return res.status(201).json({
            success: true,
            message: "Notification created successfully.",
            data: populated,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Create notification failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Mark Notification(s) as Read (CRUD Update)
// ------------------------------------------------------------
exports.markAsRead = async (req, res) => {
    try {
        const { notificationId } = req.params;

        if (notificationId === "all" || notificationId === "read-all") {
            await Notification.updateMany(
                { recipient: req.user.id, isRead: false },
                { isRead: true, readAt: new Date() }
            );
        } else {
            await Notification.findOneAndUpdate(
                { _id: notificationId, recipient: req.user.id },
                { isRead: true, readAt: new Date() }
            );
        }

        const unreadCount = await Notification.countDocuments({ recipient: req.user.id, isRead: false });

        return res.status(200).json({
            success: true,
            message: "Notification(s) marked as read.",
            unreadCount,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Mark as read failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Delete Single Notification (CRUD Delete)
// ------------------------------------------------------------
exports.deleteNotification = async (req, res) => {
    try {
        const { notificationId } = req.params;

        const deleted = await Notification.findOneAndDelete({
            _id: notificationId,
            recipient: req.user.id,
        });

        if (!deleted) {
            return res.status(404).json({ success: false, message: "Notification not found." });
        }

        const unreadCount = await Notification.countDocuments({ recipient: req.user.id, isRead: false });

        return res.status(200).json({
            success: true,
            message: "Notification deleted successfully.",
            unreadCount,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Delete notification failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Delete All Notifications (CRUD Clear All)
// ------------------------------------------------------------
exports.clearAllNotifications = async (req, res) => {
    try {
        await Notification.deleteMany({ recipient: req.user.id });

        return res.status(200).json({
            success: true,
            message: "All notifications cleared successfully.",
            unreadCount: 0,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Clear all notifications failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Register FCM Token for Web / Mobile Push (FR-11, T7.4)
// ------------------------------------------------------------
exports.registerFcmToken = async (req, res) => {
    try {
        const { token } = req.body;
        if (!token || typeof token !== "string" || !token.trim()) {
            return res.status(400).json({ success: false, message: "Valid FCM token is required." });
        }
        const { registerFCMToken } = require("../services/pushNotificationService");
        await registerFCMToken(req.user.id || req.user._id, token.trim());
        return res.status(200).json({ success: true, message: "FCM token registered successfully." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to register FCM token: " + error.message });
    }
};

// ------------------------------------------------------------
// Remove FCM Token on Logout (FR-11, T7.4)
// ------------------------------------------------------------
exports.removeFcmToken = async (req, res) => {
    try {
        const { token } = req.body;
        if (!token || typeof token !== "string" || !token.trim()) {
            return res.status(400).json({ success: false, message: "Valid FCM token is required." });
        }
        const { removeFCMToken } = require("../services/pushNotificationService");
        await removeFCMToken(req.user.id || req.user._id, token.trim());
        return res.status(200).json({ success: true, message: "FCM token removed successfully." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to remove FCM token: " + error.message });
    }
};
