// ============================================================
// PixelMatch - Push Notification Service (Firebase Cloud Messaging)
// Initializes firebase-admin and sends multicast/push notifications.
// Gracefully handles missing service account credentials in dev.
// ============================================================

const { initializeApp, cert, applicationDefault } = require("firebase-admin/app");
const { getMessaging } = require("firebase-admin/messaging");
const User = require("../models/User");
const fs = require("fs");
const path = require("path");

let isInitialized = false;

function initFirebase() {
    if (isInitialized) return true;
    try {
        const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
        const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

        let credential = null;

        if (serviceAccountJson) {
            const parsed = JSON.parse(serviceAccountJson);
            credential = cert(parsed);
        } else if (serviceAccountPath && fs.existsSync(path.resolve(serviceAccountPath))) {
            const resolved = path.resolve(serviceAccountPath);
            credential = cert(require(resolved));
        } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
            credential = applicationDefault();
        }

        if (credential) {
            initializeApp({ credential });
            isInitialized = true;
            console.log("✓ [Firebase Admin] Initialized successfully for Push Notifications.");
            return true;
        } else {
            const message = "Firebase credentials are required for push notifications.";
            if (process.env.NODE_ENV === "production") throw new Error(message);
            console.warn(`[Firebase Admin] Notice: ${message} Push notifications will be logged to console in dev mode.`);
            return false;
        }
    } catch (err) {
        if (process.env.NODE_ENV === "production") throw err;
        console.warn("[Firebase Admin] Initialization notice:", err.message);
        return false;
    }
}

// Attempt initialization on module load
initFirebase();

/**
 * Send a push notification to all registered devices of a user.
 * 
 * @param {string|mongoose.Types.ObjectId} userId - Target user ID
 * @param {string} title - Notification title
 * @param {string} body - Notification body text
 * @param {Object} [data] - Optional string key-value payload
 * @returns {Promise<Object>} Delivery summary
 */
async function sendPush(userId, title, body, data = {}) {
    try {
        if (!userId) return { success: false, reason: "Missing userId" };

        const user = await User.findById(userId).select("fcmTokens fullName email");
        if (!user) return { success: false, reason: "User not found" };

        const tokens = (user.fcmTokens || []).filter(Boolean);
        if (tokens.length === 0) {
            console.log(`[Push Notification] User ${user.email || userId} has no registered FCM tokens. (Skipped push)`);
            return { success: true, delivered: 0, reason: "No tokens registered" };
        }

        const stringData = {};
        for (const [k, v] of Object.entries(data)) {
            stringData[k] = String(v);
        }

        if (!isInitialized) {
            const ok = initFirebase();
            if (!ok && process.env.NODE_ENV !== "production") {
                console.log(`[Push Notification (Dev Simulation)] To: ${user.email} | Title: "${title}" | Body: "${body}" | Tokens: ${tokens.length}`);
                return { success: true, simulated: true, count: tokens.length };
            }
            if (!ok) return { success: false, reason: "Firebase Admin is not configured" };
        }

        const message = {
            notification: { title, body },
            data: stringData,
            tokens,
            android: {
                priority: "high",
                notification: {
                    channelId: "pixelmatch_alerts",
                    sound: "default",
                    clickAction: "FLUTTER_NOTIFICATION_CLICK",
                },
            },
        };

        const response = await getMessaging().sendEachForMulticast(message);
        console.log(`[Push Notification] Multicast to ${user.email}: ${response.successCount} succeeded, ${response.failureCount} failed.`);

        // Clean up invalid or expired tokens automatically
        if (response.failureCount > 0) {
            const badTokens = [];
            response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                    const errCode = resp.error?.code;
                    if (
                        errCode === "messaging/invalid-registration-token" ||
                        errCode === "messaging/registration-token-not-registered"
                    ) {
                        badTokens.push(tokens[idx]);
                    }
                }
            });

            if (badTokens.length > 0) {
                await User.updateOne(
                    { _id: user._id },
                    { $pull: { fcmTokens: { $in: badTokens } } }
                );
                console.log(`[Push Notification] Cleaned up ${badTokens.length} stale FCM token(s) for user ${user.email}`);
            }
        }

        return {
            success: true,
            successCount: response.successCount,
            failureCount: response.failureCount,
        };
    } catch (error) {
        console.error(`[Push Notification] sendPush error for user ${userId}:`, error.message);
        return { success: false, error: error.message };
    }
}

/**
 * Register or update an FCM token for a user.
 */
async function registerFCMToken(userId, fcmToken) {
    if (!userId || !fcmToken) return;
    try {
        await User.findByIdAndUpdate(userId, {
            $addToSet: { fcmTokens: fcmToken.trim() },
        });
        console.log(`[FCM] Registered device token for user ${userId}`);
    } catch (err) {
        console.warn("[FCM] Failed to save device token:", err.message);
    }
}

/**
 * Remove an FCM token on logout.
 */
async function removeFCMToken(userId, fcmToken) {
    if (!userId || !fcmToken) return;
    try {
        await User.findByIdAndUpdate(userId, {
            $pull: { fcmTokens: fcmToken.trim() },
        });
        console.log(`[FCM] Removed device token for user ${userId}`);
    } catch (err) {
        console.warn("[FCM] Failed to remove device token:", err.message);
    }
}

module.exports = {
    sendPush,
    registerFCMToken,
    removeFCMToken,
};
