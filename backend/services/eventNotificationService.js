// ============================================================
// PixelMatch - Event Notification Orchestrator
// Coordinates Push Notifications + Transactional HTML Emails for:
// 1. Welcome on Signup
// 2. Password Changed
// 3. Successful Payment (Receipt)
// ============================================================

const { sendEmail } = require("./emailService");
const { sendPush } = require("./pushNotificationService");
const Notification = require("../models/Notification");
const { NOTIFICATION_TYPES } = require("../utils/constants");

/**
 * 1. Welcome notification on signup
 */
async function notifyWelcomeOnSignup(user) {
    if (!user || !user.email) return;

    const name = user.firstName || user.fullName || "Creator";

    // 1. In-app DB Notification
    await Notification.create({
        recipient: user._id,
        type: NOTIFICATION_TYPES.SYSTEM,
        title: "Welcome to PixelMatch! 🎉",
        body: `Welcome ${name}! Discover top verified photographers, hire talent, or showcase your portfolio.`,
        data: { link: "/explore" },
    }).catch((e) => console.warn("[Notify Signup] DB notice error:", e.message));

    // 2. Push Notification
    sendPush(
        user._id,
        "Welcome to PixelMatch! 🎉",
        `Hi ${name}, your account is all set! Start exploring top photography talent now.`,
        { type: "welcome", link: "/explore" }
    ).catch((e) => console.warn("[Notify Signup] Push error:", e.message));

    // 3. Welcome HTML Email
    const html = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b0f19; color: #f1f5f9; padding: 40px 15px; margin: 0; }
        .box { max-width: 540px; margin: 0 auto; background: #151d2f; border-radius: 16px; padding: 36px; border: 1px solid #1e293b; }
        .logo { font-size: 24px; font-weight: 800; color: #38bdf8; margin-bottom: 20px; }
        h1 { font-size: 22px; color: #f8fafc; margin-bottom: 12px; }
        p { font-size: 15px; color: #94a3b8; line-height: 1.6; margin-bottom: 20px; }
        .highlight { background: #0f172a; padding: 16px; border-radius: 10px; border-left: 4px solid #38bdf8; margin: 20px 0; }
        .footer { font-size: 12px; color: #64748b; margin-top: 30px; border-top: 1px solid #1e293b; padding-top: 16px; }
    </style></head>
    <body>
        <div class="box">
            <div class="logo">PixelMatch</div>
            <h1>Welcome to PixelMatch, ${name}!</h1>
            <p>We are thrilled to welcome you to Pakistan's premier marketplace for photography and creative talent.</p>
            <div class="highlight">
                <strong style="color: #38bdf8;">Your account role: ${user.role || "Client"}</strong><br>
                <span style="font-size: 13px; color: #cbd5e1;">Book verified photographers with escrow-secured payments and real-time chat.</span>
            </div>
            <p>If you have questions or need assistance finding the perfect photographer for your event, our team is always here to help.</p>
            <div class="footer">&copy; ${new Date().getFullYear()} PixelMatch Platform. All rights reserved.</div>
        </div>
    </body>
    </html>`;

    sendEmail({
        to: user.email,
        subject: "Welcome to PixelMatch! 🎉",
        html,
    }).catch((e) => console.warn("[Notify Signup] Welcome email error:", e.message));
}

/**
 * 2. Password changed notification
 */
async function notifyPasswordChanged(user) {
    if (!user || !user.email) return;

    const name = user.firstName || user.fullName || "User";

    // 1. In-app DB Notification
    await Notification.create({
        recipient: user._id,
        type: NOTIFICATION_TYPES.SECURITY_ALERT || NOTIFICATION_TYPES.SYSTEM,
        title: "Security Alert: Password Changed 🔒",
        body: "Your PixelMatch password was successfully changed.",
        data: { link: "/profile" },
    }).catch((e) => console.warn("[Notify Pwd] DB notice error:", e.message));

    // 2. Push Notification
    sendPush(
        user._id,
        "Security Alert: Password Changed 🔒",
        "Your account password was just updated. If this wasn't you, secure your account immediately.",
        { type: "security_alert" }
    ).catch((e) => console.warn("[Notify Pwd] Push error:", e.message));

    // 3. Security Email
    const html = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b0f19; color: #f1f5f9; padding: 40px 15px; margin: 0; }
        .box { max-width: 540px; margin: 0 auto; background: #151d2f; border-radius: 16px; padding: 36px; border: 1px solid #1e293b; }
        .logo { font-size: 24px; font-weight: 800; color: #38bdf8; margin-bottom: 20px; }
        h1 { font-size: 20px; color: #f8fafc; margin-bottom: 12px; }
        p { font-size: 15px; color: #94a3b8; line-height: 1.6; margin-bottom: 20px; }
        .alert { background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 10px; padding: 16px; color: #fca5a5; font-size: 14px; margin: 20px 0; }
        .footer { font-size: 12px; color: #64748b; margin-top: 30px; border-top: 1px solid #1e293b; padding-top: 16px; }
    </style></head>
    <body>
        <div class="box">
            <div class="logo">PixelMatch</div>
            <h1>Your Password Was Changed</h1>
            <p>Hi ${name}, this email confirms that the password for your PixelMatch account (<strong>${user.email}</strong>) was successfully updated on ${new Date().toUTCString()}.</p>
            <div class="alert">
                ⚠️ <strong>Didn't make this change?</strong><br>
                If you did not authorize this change, please reset your password immediately or contact our support team.
            </div>
            <div class="footer">&copy; ${new Date().getFullYear()} PixelMatch Security Team.</div>
        </div>
    </body>
    </html>`;

    sendEmail({
        to: user.email,
        subject: "Security Alert: PixelMatch Password Changed 🔒",
        html,
    }).catch((e) => console.warn("[Notify Pwd] Email error:", e.message));
}

/**
 * 3. Successful payment receipt (Payer + Payee)
 */
async function notifySuccessfulPayment({ payment, payer, payee, booking }) {
    if (!payment) return;

    const amountFormatted = `${payment.currency ? payment.currency.toUpperCase() : "USD"} ${payment.amount}`;
    const eventName = booking?.eventType || "Photography Booking";

    // ── Notify Payer (Client) ────────────────────────────────────────────────
    if (payer) {
        // DB Notification
        await Notification.create({
            recipient: payer._id,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "Payment Receipt 🧾",
            body: `Your payment of ${amountFormatted} has been confirmed and secured in escrow for "${eventName}".`,
            data: { link: `/bookings/${booking?._id || ""}`, paymentId: payment._id },
        }).catch((e) => console.warn("[Payment Notify] Payer DB notice error:", e.message));

        // Push Notification
        sendPush(
            payer._id,
            "Payment Confirmed 💳",
            `Payment of ${amountFormatted} received for "${eventName}". Funds are protected in escrow.`,
            { type: "payment_receipt", paymentId: String(payment._id) }
        ).catch((e) => console.warn("[Payment Notify] Payer push error:", e.message));

        // Receipt Email
        if (payer.email) {
            const payerHtml = `
            <!DOCTYPE html>
            <html>
            <head><meta charset="utf-8"><style>
                body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b0f19; color: #f1f5f9; padding: 40px 15px; margin: 0; }
                .box { max-width: 540px; margin: 0 auto; background: #151d2f; border-radius: 16px; padding: 36px; border: 1px solid #1e293b; }
                .logo { font-size: 24px; font-weight: 800; color: #38bdf8; margin-bottom: 20px; }
                .badge { display: inline-block; background: #059669; color: #fff; padding: 4px 12px; border-radius: 20px; font-size: 13px; font-weight: 600; margin-bottom: 16px; }
                .receipt-table { width: 100%; border-collapse: collapse; margin: 24px 0; }
                .receipt-table td { padding: 12px 0; border-bottom: 1px solid #1e293b; font-size: 14px; }
                .receipt-table td:last-child { text-align: right; font-weight: 600; color: #f8fafc; }
                .total { font-size: 18px; color: #38bdf8 !important; }
                .footer { font-size: 12px; color: #64748b; margin-top: 30px; border-top: 1px solid #1e293b; padding-top: 16px; }
            </style></head>
            <body>
                <div class="box">
                    <div class="logo">PixelMatch</div>
                    <div class="badge">✓ Payment Confirmed</div>
                    <h1 style="font-size: 22px; margin: 0 0 10px 0;">Official Payment Receipt</h1>
                    <p style="color: #94a3b8; font-size: 14px; margin-bottom: 20px;">
                        Thank you for your payment. Your funds are secured in PixelMatch Escrow and will be released upon satisfactory project completion.
                    </p>
                    <table class="receipt-table">
                        <tr><td>Transaction ID</td><td>${payment.gatewayTransactionId || payment.transactionId || payment._id}</td></tr>
                        <tr><td>Service / Event</td><td>${eventName}</td></tr>
                        <tr><td>Date & Time</td><td>${new Date().toUTCString()}</td></tr>
                        <tr><td>Payment Method</td><td>${payment.paymentMethod || "Credit / Debit Card"}</td></tr>
                        <tr><td>Status</td><td style="color: #34d399;">Paid (Secured in Escrow)</td></tr>
                        <tr><td class="total">Total Amount</td><td class="total">${amountFormatted}</td></tr>
                    </table>
                    <div class="footer">&copy; ${new Date().getFullYear()} PixelMatch Platform. All rights reserved.</div>
                </div>
            </body>
            </html>`;

            sendEmail({
                to: payer.email,
                subject: `Payment Receipt: ${amountFormatted} for ${eventName} 🧾`,
                html: payerHtml,
            }).catch((e) => console.warn("[Payment Notify] Payer receipt email error:", e.message));
        }
    }

    // ── Notify Payee (Photographer) ──────────────────────────────────────────
    if (payee) {
        // DB Notification
        await Notification.create({
            recipient: payee._id,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "Funds Held in Escrow 💰",
            body: `Client has deposited ${amountFormatted} in escrow for "${eventName}". You can now proceed with confidence!`,
            data: { link: `/bookings/${booking?._id || ""}`, paymentId: payment._id },
        }).catch((e) => console.warn("[Payment Notify] Payee DB notice error:", e.message));

        // Push Notification
        sendPush(
            payee._id,
            "Funds Held in Escrow 💰",
            `Client deposited ${amountFormatted} in escrow for "${eventName}". Proceed with the shoot!`,
            { type: "escrow_deposit", paymentId: String(payment._id) }
        ).catch((e) => console.warn("[Payment Notify] Payee push error:", e.message));
    }
}

/**
 * Helper to safely create an in-app notification with idempotency check
 * and fire-and-forget push notification.
 */
async function safeCreateNotification({ recipient, sender, type, title, body, data }) {
    if (!recipient) return null;
    try {
        const timeCutoff = new Date(Date.now() - 3000);
        const existing = await Notification.findOne({
            recipient,
            type,
            createdAt: { $gte: timeCutoff },
        });
        if (existing) return existing;

        const notif = await Notification.create({
            recipient,
            sender: sender || null,
            type,
            title,
            body,
            data: data || {},
        });

        // Fire and forget push notification
        sendPush(recipient, title, body, data || {}).catch((err) =>
            console.warn("[Push] Error sending push:", err.message)
        );

        return notif;
    } catch (err) {
        console.warn("[Event Notification] Failed to create notification:", err.message);
        return null;
    }
}

let isListenersInitialized = false;

/**
 * Initializes listeners on the DomainEventBus to translate domain events into
 * persisted in-app notifications and web/mobile push alerts.
 */
function initDomainEventListeners() {
    if (isListenersInitialized) return;
    isListenersInitialized = true;

    const eventBus = require("../utils/eventBus");

    eventBus.on("booking.created", async (record) => {
        const payload = record.payload || {};
        if (payload.contractorId || payload.contractor) {
            await safeCreateNotification({
                recipient: payload.contractorId || payload.contractor,
                sender: payload.clientId || payload.client,
                type: NOTIFICATION_TYPES.BOOKING_REQUEST,
                title: "New Booking Request 📅",
                body: "You have received a new booking request.",
                data: { bookingId: payload.bookingId },
            });
        }
    });

    eventBus.on("booking.accepted", async (record) => {
        const payload = record.payload || {};
        if (payload.client) {
            await safeCreateNotification({
                recipient: payload.client,
                sender: payload.contractor,
                type: NOTIFICATION_TYPES.BOOKING_ACCEPTED,
                title: "Booking Accepted! 🎉",
                body: "Your booking request has been accepted by the contractor.",
                data: { bookingId: payload.bookingId },
            });
        }
    });

    eventBus.on("booking.rejected", async (record) => {
        const payload = record.payload || {};
        if (payload.client) {
            await safeCreateNotification({
                recipient: payload.client,
                sender: payload.contractor,
                type: NOTIFICATION_TYPES.BOOKING_REJECTED,
                title: "Booking Request Declined",
                body: "Your booking request was declined.",
                data: { bookingId: payload.bookingId },
            });
        }
    });

    eventBus.on("booking.completed", async (record) => {
        const payload = record.payload || {};
        if (payload.client) {
            await safeCreateNotification({
                recipient: payload.client,
                sender: payload.contractor,
                type: NOTIFICATION_TYPES.BOOKING_COMPLETED,
                title: "Booking Completed 🏁",
                body: "Your booking has been marked as completed.",
                data: { bookingId: payload.bookingId },
            });
        }
        if (payload.contractor) {
            await safeCreateNotification({
                recipient: payload.contractor,
                sender: payload.client,
                type: NOTIFICATION_TYPES.BOOKING_COMPLETED,
                title: "Booking Completed 🏁",
                body: "Your booking has been marked as completed.",
                data: { bookingId: payload.bookingId },
            });
        }
    });

    eventBus.on("booking.cancelled", async (record) => {
        const payload = record.payload || {};
        const recipient = payload.recipient || (payload.cancelledBy === String(payload.client) ? payload.contractor : payload.client);
        if (recipient) {
            await safeCreateNotification({
                recipient,
                sender: payload.cancelledBy,
                type: NOTIFICATION_TYPES.BOOKING_CANCELLED,
                title: "Booking Cancelled ⚠️",
                body: "A booking was cancelled.",
                data: { bookingId: payload.bookingId },
            });
        }
    });

    eventBus.on("invitation.sent", async (record) => {
        const payload = record.payload || {};
        const target = payload.freelancer || payload.freelancerId;
        if (target) {
            await safeCreateNotification({
                recipient: target,
                sender: payload.contractor || payload.inviterId,
                type: NOTIFICATION_TYPES.FREELANCER_INVITATION,
                title: "Project Participation Invitation 🤝",
                body: "You have been invited to join a shoot team.",
                data: { bookingId: payload.bookingId, invitationId: payload.invitationId },
            });
        }
    });

    eventBus.on("invitation.accepted", async (record) => {
        const payload = record.payload || {};
        if (payload.contractor) {
            await safeCreateNotification({
                recipient: payload.contractor,
                sender: payload.freelancer,
                type: NOTIFICATION_TYPES.INVITATION_ACCEPTED,
                title: "Team Invitation Accepted ✅",
                body: "A freelancer has accepted your team invitation.",
                data: { bookingId: payload.bookingId, invitationId: payload.invitationId },
            });
        }
    });

    eventBus.on("invitation.rejected", async (record) => {
        const payload = record.payload || {};
        if (payload.contractor) {
            await safeCreateNotification({
                recipient: payload.contractor,
                sender: payload.freelancer,
                type: NOTIFICATION_TYPES.INVITATION_REJECTED,
                title: "Team Invitation Declined ❌",
                body: "A freelancer declined your team invitation.",
                data: { bookingId: payload.bookingId, invitationId: payload.invitationId },
            });
        }
    });

    eventBus.on("booking.reschedule_requested", async (record) => {
        const payload = record.payload || {};
        if (payload.recipient) {
            await safeCreateNotification({
                recipient: payload.recipient,
                sender: payload.proposedBy,
                type: NOTIFICATION_TYPES.RESCHEDULE_REQUESTED,
                title: "Booking Reschedule Request 📅",
                body: "A date/time change has been requested for your booking.",
                data: { bookingId: payload.bookingId },
            });
        }
    });

    eventBus.on("booking.reschedule_resolved", async (record) => {
        const payload = record.payload || {};
        if (payload.recipient) {
            const notifType = payload.status === "accepted" ? NOTIFICATION_TYPES.RESCHEDULE_ACCEPTED : NOTIFICATION_TYPES.RESCHEDULE_REJECTED;
            await safeCreateNotification({
                recipient: payload.recipient,
                sender: payload.resolvedBy,
                type: notifType,
                title: payload.status === "accepted" ? "Reschedule Accepted ✅" : "Reschedule Declined ❌",
                body: `Your reschedule request was ${payload.status}.`,
                data: { bookingId: payload.bookingId },
            });
        }
    });

    eventBus.on("payment.successful", async (record) => {
        const payload = record.payload || {};
        await notifySuccessfulPayment(payload).catch((err) =>
            console.warn("[Event Notification] Payment notification error:", err.message)
        );
    });
}

// Automatically bind listeners on load
initDomainEventListeners();

module.exports = {
    notifyWelcomeOnSignup,
    notifyPasswordChanged,
    notifySuccessfulPayment,
    safeCreateNotification,
    initDomainEventListeners,
};
