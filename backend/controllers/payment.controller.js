// ============================================================
// PixelMatch - Payment & Escrow Controller (FR-10)
// EasyKhata-style ledger: escrow deposit, direct payments, release,
// refund, update, delete with real-time Socket.IO notifications.
// ============================================================

const mongoose = require("mongoose");
const Payment = require("../models/Payment");
const Booking = require("../models/Booking");
const Notification = require("../models/Notification");
const { PAYMENT_STATUS, BOOKING_STATUS, NOTIFICATION_TYPES } = require("../utils/constants");
const { streamUploadToCloudinary } = require("../utils/cloudinaryUploader");
const { logAdminAction } = require("../utils/auditLogger");

// Helper: emit socket event + create DB notification to both recipient & sender
const notifyUser = async (io, { recipientId, senderId, type, title, message, link, extraPayload }) => {
    if (recipientId) {
        await Notification.create({
            recipient: recipientId,
            type,
            title,
            body: message,          // schema uses `body`, not `message`
            data: { link, ...extraPayload },
        }).catch((e) => console.warn("[Payment Notify] DB Notification error:", e.message));
    }

    // Real-time socket event
    if (io) {
        if (recipientId) {
            io.to(`user:${recipientId}`).emit("payment_update", {
                type,
                title,
                message,
                ...extraPayload,
            });
        }
        if (senderId && String(senderId) !== String(recipientId)) {
            io.to(`user:${senderId}`).emit("payment_update", {
                type,
                title,
                message,
                ...extraPayload,
            });
        }
    }
};

const stripeService = require("../services/stripeService");
const { notifySuccessfulPayment } = require("../services/eventNotificationService");

// Card payments are always charged in the platform currency, never one chosen by the app:
// booking prices are in PKR, so charging "usd" would multiply the price.
const paymentCurrency = () => String(process.env.PAYMENTS_CURRENCY || "pkr").toLowerCase();

/**
 * Mark an order paid (held in escrow) after Stripe confirms its PaymentIntent.
 * Shared by the webhook and the status check; safe to call more than once.
 * Returns null when the PaymentIntent does not match the order (amount/currency).
 */
const markStripePaymentSucceeded = async (paymentId, paymentIntent, io) => {
    const order = await Payment.findById(paymentId);
    if (!order) return null;
    const expected = stripeService.toUnitAmount(order.amount, order.currency);
    const amountOk = paymentIntent.amount === expected
        && (paymentIntent.amount_received === undefined || paymentIntent.amount_received >= expected);
    const currencyOk = String(paymentIntent.currency).toLowerCase() === String(order.currency).toLowerCase();
    if (!amountOk || !currencyOk) {
        console.error(`[Stripe] PaymentIntent ${paymentIntent.id} does not match order ${order._id} (amount/currency); not marking paid.`);
        return null;
    }

    // Atomic pending -> held_in_escrow, so concurrent webhook + status checks process it once.
    const payment = await Payment.findOneAndUpdate(
        { _id: order._id, status: { $in: ["pending", PAYMENT_STATUS.UNPAID] } },
        { $set: { status: PAYMENT_STATUS.HELD_IN_ESCROW, gatewayTransactionId: paymentIntent.id, paidAt: new Date() } },
        { new: true }
    ).populate("payer").populate("payee").populate("booking");
    if (!payment) return Payment.findById(order._id); // already processed

    if (payment.booking?._id) {
        await Booking.findByIdAndUpdate(payment.booking._id, { status: BOOKING_STATUS.CONFIRMED });
    }
    if (io) {
        const payload = {
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "💳 Payment Confirmed",
            message: `Rs. ${payment.amount} secured in escrow.`,
            paymentId: String(payment._id),
            status: payment.status,
            amount: payment.amount,
        };
        if (payment.payer?._id) io.to(`user:${payment.payer._id}`).emit("payment_update", payload);
        if (payment.payee?._id) io.to(`user:${payment.payee._id}`).emit("payment_update", payload);
    }
    await notifySuccessfulPayment({ payment, payer: payment.payer, payee: payment.payee, booking: payment.booking })
        .catch((e) => console.warn("[Stripe] Receipt notification error:", e.message));
    const LedgerEntry = require("../models/LedgerEntry");
    await LedgerEntry.create({
        booking: payment.booking || null,
        payment: payment._id,
        fromUser: payment.payer?._id || payment.payer,
        toUser: payment.payee?._id || payment.payee,
        amount: payment.amount,
        currency: payment.currency,
        type: "escrow_deposit",
        status: "posted",
        description: `Stripe PaymentIntent ${paymentIntent.id} confirmed`,
        reference: paymentIntent.id,
    }).catch((err) => console.warn("[Ledger] Stripe deposit entry error:", err.message));
    console.log(`✓ [Stripe] Payment ${payment._id} held in escrow (PaymentIntent: ${paymentIntent.id})`);
    return payment;
};

// ------------------------------------------------------------
// POST /payments/create (and /payments/intent) — Create Stripe Payment Session [CREATE]
// ------------------------------------------------------------
exports.createPaymentOrder = async (req, res) => {
    try {
        const { bookingId, amount, notes, metadata = {}, installment = false } = req.body;
        const currency = paymentCurrency();
        const clientId = req.user.id;

        if (!amount || Number(amount) <= 0) {
            return res.status(400).json({ success: false, message: "Valid payment amount is required." });
        }
        if (!bookingId) {
            return res.status(400).json({ success: false, message: "Booking ID is required for an escrow payment." });
        }

        let payeeId = null;
        let booking = null;
        let finalAmount = Number(amount);

        if (bookingId) {
            booking = await Booking.findById(bookingId).populate("contractor", "fullName email");
            if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });
            if (String(booking.client) !== String(clientId) && req.user.role !== "admin") {
                return res.status(403).json({ success: false, message: "Only the booking client can initiate payment." });
            }

            // Server-side amount enforcement: clients may pay in installments,
            // but never more than what is still owed on the agreed price.
            const { computeBookingBalance } = require("../utils/bookingBalance");
            const balance = await computeBookingBalance(booking);
            if (balance.agreed > 0) {
                if (balance.remaining <= 0) {
                    return res.status(409).json({
                        success: false,
                        message: "This booking is already fully paid.",
                        data: { balance },
                    });
                }
                // Default: pay everything still owed, whatever amount the app sends
                // (a tampered app can't confirm a booking for Rs 1). A partial payment
                // must be asked for explicitly and be at least 10% of the agreed price.
                finalAmount = balance.remaining;
                if (installment === true || installment === "true") {
                    const minInstallment = Math.min(balance.remaining, Math.ceil(balance.agreed * 0.1));
                    const requested = Number(amount);
                    if (requested < minInstallment) {
                        return res.status(400).json({
                            success: false,
                            message: `A part payment must be at least Rs ${minInstallment}.`,
                            data: { balance, minInstallment },
                        });
                    }
                    finalAmount = Math.min(requested, balance.remaining);
                }
            }

            payeeId = booking.contractor?._id || booking.contractor;
        }

        if (!finalAmount || finalAmount <= 0) {
            return res.status(400).json({ success: false, message: "Valid payment amount is required." });
        }

        // 1. DEF-02: Reuse existing unpaid/pending Payment record or create new one
        let payment = bookingId ? await Payment.findOne({
            booking: bookingId,
            status: { $in: [PAYMENT_STATUS.UNPAID, "pending"] },
        }) : null;

        if (payment) {
            payment.amount = finalAmount;
            payment.currency = (currency || "usd").toLowerCase();
            payment.status = "pending";
            payment.payer = clientId;
            payment.userId = clientId;
            payment.payee = payeeId;
            if (notes) payment.notes = notes;
            if (metadata) payment.metadata = metadata;
            await payment.save();
        } else {
            payment = await Payment.create({
                booking: bookingId || null,
                userId: clientId,
                payer: clientId,
                payee: payeeId,
                paymentType: "client_to_contractor",
                amount: finalAmount,
                currency: (currency || "usd").toLowerCase(),
                status: "pending",
                notes: notes || (booking ? `Escrow deposit for ${booking.eventType}` : "Marketplace Payment"),
                metadata,
            });
        }

        // 2. Initialize real Stripe PaymentIntent (secret key stays on backend only)
        let stripeResult;
        try {
            stripeResult = await stripeService.createPaymentIntent({
                amount: finalAmount,
                currency: (currency || "usd").toLowerCase(),
                orderId: payment._id,
                metadata: {
                    orderId: String(payment._id),
                    bookingId: bookingId ? String(bookingId) : "",
                    payerId: String(clientId),
                },
                customerEmail: req.user.email,
            });
        } catch (stripeErr) {
            // Delete pending record if gateway rejected creation
            await Payment.deleteOne({ _id: payment._id });
            console.error("[Stripe] Failed to create PaymentIntent:", stripeErr.message);
            return res.status(500).json({
                success: false,
                message: `Stripe initialization failed: ${stripeErr.message}`,
            });
        }

        // 3. Save gatewayTransactionId on order
        payment.gatewayTransactionId = stripeResult.id;
        payment.stripeClientSecret = stripeResult.clientSecret;
        await payment.save();

        return res.status(201).json({
            success: true,
            message: "Payment session initialized successfully.",
            data: {
                paymentId: payment._id,
                orderId: payment._id,
                clientSecret: stripeResult.clientSecret,
                paymentIntentId: stripeResult.id,
                amount: payment.amount,
                currency: payment.currency,
                status: payment.status,
                publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || "",
                // "demo": the app shows the built-in card form and confirms via /payments/:id/demo-confirm.
                mode: stripeService.getPaymentsMode(),
            },
        });
    } catch (error) {
        console.error("[Payment] createPaymentOrder error:", error.message);
        return res.status(500).json({ success: false, message: "Payment creation failed: " + error.message });
    }
};

exports.createPaymentIntent = exports.createPaymentOrder;

// ------------------------------------------------------------
// POST /payments/:paymentId/demo-confirm — Demo card charge (PAYMENTS_MODE=demo)
// Body: { cardNumber, expMonth, expYear, cvc }. Only Stripe test cards are
// accepted; the card number is never stored or logged.
// ------------------------------------------------------------
exports.confirmDemoPayment = async (req, res) => {
    try {
        if (stripeService.getPaymentsMode() !== "demo") {
            return res.status(404).json({ success: false, message: "Demo payments are not enabled." });
        }
        const payment = await Payment.findById(req.params.paymentId);
        if (!payment) return res.status(404).json({ success: false, message: "Payment order not found." });
        const userId = String(req.user.id || req.user._id);
        if (String(payment.payer) !== userId) {
            return res.status(403).json({ success: false, message: "Only the payer can complete this payment." });
        }
        if (!stripeService.isDemoIntent(payment.gatewayTransactionId)) {
            return res.status(409).json({ success: false, message: "This payment is not a demo payment." });
        }
        if (payment.status !== "pending") {
            return res.status(409).json({ success: false, message: `This payment is already ${payment.status}.`, data: { status: payment.status } });
        }

        const { evaluateDemoCard } = require("../services/demoCardPayments");
        const result = evaluateDemoCard(req.body || {});
        if (!result.ok) {
            // Like Stripe: a declined attempt leaves the payment open so the client can try another card.
            return res.status(402).json({ success: false, code: result.code, message: result.message, data: { status: "pending" } });
        }

        const intent = {
            id: payment.gatewayTransactionId,
            amount: stripeService.toUnitAmount(payment.amount, payment.currency),
            amount_received: stripeService.toUnitAmount(payment.amount, payment.currency),
            currency: payment.currency,
        };
        await Payment.updateOne({ _id: payment._id }, {
            $set: { "metadata.demo": true, "metadata.cardBrand": result.brand, "metadata.cardLast4": result.last4 },
        });
        const paid = await markStripePaymentSucceeded(payment._id, intent, req.app.get("io"));
        if (!paid) return res.status(500).json({ success: false, message: "Payment could not be recorded." });
        return res.status(200).json({
            success: true,
            message: "Payment succeeded (demo, no real charge).",
            data: { paymentId: paid._id, status: paid.status, amount: paid.amount, currency: paid.currency, cardBrand: result.brand, cardLast4: result.last4, demo: true },
        });
    } catch (error) {
        console.error("[Payment] confirmDemoPayment error:", error.message);
        return res.status(500).json({ success: false, message: "Payment failed. Please try again." });
    }
};

// ------------------------------------------------------------
// POST /payments/webhook — Stripe Webhook with Signature Verification
// Idempotently marks orders paid and notifies client + photographer
// ------------------------------------------------------------
exports.stripeWebhook = async (req, res) => {
    const sig = req.headers["stripe-signature"];
    let event;

    try {
        const rawBody = req.rawBody || req.body;
        if (!sig && process.env.NODE_ENV === "test") {
            // Automated tests only. Any other environment requires a valid Stripe
            // signature, otherwise anyone could post a fake "payment succeeded" event.
            event = req.body;
        } else {
            event = stripeService.constructWebhookEvent(rawBody, sig);
        }
    } catch (err) {
        console.error("[Stripe Webhook] Signature verification failed:", err.message);
        return res.status(400).send(`Webhook Signature Error: ${err.message}`);
    }

    console.log(`[Stripe Webhook] Received verified event: ${event.type}`);

    try {
        if (event.type === "payment_intent.succeeded") {
            const paymentIntent = event.data.object;
            const orderId = paymentIntent.metadata?.orderId;
            const order = await Payment.findOne({
                $or: [
                    ...(orderId && mongoose.Types.ObjectId.isValid(orderId) ? [{ _id: orderId }] : []),
                    { gatewayTransactionId: paymentIntent.id },
                ],
            }, { _id: 1 });
            if (!order) {
                console.warn(`[Stripe Webhook] Payment not found for intent: ${paymentIntent.id}`);
                return res.json({ received: true });
            }
            await markStripePaymentSucceeded(order._id, paymentIntent, req.app.get("io"));
        } else if (event.type === "payment_intent.payment_failed") {
            const paymentIntent = event.data.object;
            const txId = paymentIntent.id;
            const failureReason = paymentIntent.last_payment_error?.message || "Payment attempt failed.";

            const payment = await Payment.findOne({ gatewayTransactionId: txId });
            if (payment && payment.status === "pending") {
                payment.status = "failed";
                payment.notes = (payment.notes ? payment.notes + " | " : "") + failureReason;
                await payment.save();
                console.log(`[Stripe Webhook] Payment failed for ${payment._id}: ${failureReason}`);
            }
        } else if (event.type === "payment_intent.canceled") {
            const paymentIntent = event.data.object;
            const txId = paymentIntent.id;

            const payment = await Payment.findOne({ gatewayTransactionId: txId });
            if (payment && payment.status === "pending") {
                payment.status = "cancelled";
                await payment.save();
                console.log(`[Stripe Webhook] Payment cancelled for ${payment._id}`);
            }
        }

        return res.status(200).json({ received: true });
    } catch (error) {
        console.error("[Stripe Webhook] Handler error:", error.message);
        return res.status(500).json({ error: "Webhook handler failed: " + error.message });
    }
};

// ------------------------------------------------------------
// GET /payments/status/:paymentId — Poll / Verify Order Status
// Used by Flutter app after Payment Sheet dismissal
// ------------------------------------------------------------
exports.getPaymentStatus = async (req, res) => {
    try {
        const { paymentId } = req.params;

        const payment = await Payment.findById(paymentId)
            .populate("booking", "eventType eventDate location status")
            .populate("payer", "fullName email")
            .populate("payee", "fullName email");

        if (!payment) {
            return res.status(404).json({ success: false, message: "Payment order not found." });
        }

        const userId = req.user.id || req.user._id;
        const canView = String(payment.payer?._id || payment.payer) === String(userId) ||
                        String(payment.payee?._id || payment.payee) === String(userId) ||
                        req.user.role === "admin";
        if (!canView) {
            return res.status(403).json({ success: false, message: "Access denied. You are not a party to this payment." });
        }

        // The app checks right after the payment sheet closes; confirm with Stripe
        // directly so it works even before (or without) the webhook arriving.
        let current = payment;
        if (payment.status === "pending" && payment.gatewayTransactionId) {
            try {
                const pi = await stripeService.retrievePaymentIntent(payment.gatewayTransactionId);
                if (pi.status === "succeeded") {
                    current = (await markStripePaymentSucceeded(payment._id, pi, req.app.get("io"))) || payment;
                } else if (pi.status === "canceled") {
                    current = await Payment.findOneAndUpdate({ _id: payment._id, status: "pending" }, { $set: { status: "cancelled" } }, { new: true }) || payment;
                }
            } catch (stripeCheckErr) {
                console.warn("[Payment Status] Stripe check notice:", stripeCheckErr.message);
            }
        }

        return res.status(200).json({
            success: true,
            data: {
                id: payment._id,
                paymentId: payment._id,
                status: current.status,
                amount: payment.amount,
                currency: payment.currency,
                gatewayTransactionId: payment.gatewayTransactionId,
                paidAt: current.paidAt,
                booking: payment.booking,
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch payment status: " + error.message });
    }
};

// ------------------------------------------------------------
// POST /payments/direct  — Record Direct Payment [CREATE]
// ------------------------------------------------------------
exports.createDirectPayment = async (req, res) => {
    try {
        const { bookingId, payeeId, amount, paymentType, notes, status } = req.body;
        const payerId = req.user.id;

        if (!amount || amount <= 0) return res.status(400).json({ success: false, message: "Valid amount is required." });

        let payee = payeeId;
        let pType = paymentType || "client_to_contractor";
        let bookingDoc = null;

        if (bookingId) {
            bookingDoc = await Booking.findById(bookingId);
            if (!bookingDoc) return res.status(404).json({ success: false, message: "Booking not found." });
            if (!payee) {
                payee = String(bookingDoc.client) === String(payerId) ? bookingDoc.contractor : bookingDoc.client;
            }
        }

        if (!payee) return res.status(400).json({ success: false, message: "Payee user ID is required." });

        const payment = await Payment.create({
            booking: bookingId || null,
            userId: payerId,
            payer: payerId,
            payee,
            paymentType: pType,
            amount,
            status: status || PAYMENT_STATUS.RELEASED,
            paidAt: (status || PAYMENT_STATUS.RELEASED) === PAYMENT_STATUS.RELEASED ? new Date() : null,
            notes: notes || "Direct Payment Record",
        });

        // Record in immutable ledger
        const LedgerEntry = require("../models/LedgerEntry");
        await LedgerEntry.create({
            booking: bookingId || null,
            payment: payment._id,
            fromUser: payerId,
            toUser: payee,
            amount: Number(amount),
            currency: "usd",
            type: "direct_payment",
            status: "posted",
            description: notes || "Direct payment recorded",
            reference: `direct_${payment._id}`,
        }).catch((err) => console.warn("[Ledger] Direct entry error:", err.message));

        const io = req.app.get("io");
        await notifyUser(io, {
            recipientId: String(payee),
            senderId: payerId,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "💸 Direct Payment Recorded",
            message: `A payment of Rs. ${amount} was recorded.`,
            link: bookingId ? `/bookings/${bookingId}` : "/payments",
            extraPayload: { paymentId: String(payment._id), status: payment.status, amount },
        });

        const populated = await Payment.findById(payment._id)
            .populate("payer", "fullName email avatar")
            .populate("payee", "fullName email avatar")
            .populate("booking", "eventType eventDate location");

        return res.status(201).json({ success: true, message: "Payment record created.", data: populated });
    } catch (error) {
        console.error("[Payment] createDirectPayment error:", error.message);
        return res.status(500).json({ success: false, message: "Direct payment failed: " + error.message });
    }
};

// ------------------------------------------------------------
// POST /payments/:paymentId/release  — Release Escrow [UPDATE]
// ------------------------------------------------------------
exports.releaseEscrow = async (req, res) => {
    try {
        const { paymentId } = req.params;
        const userId = req.user.id;

        const payment = await Payment.findById(paymentId)
            .populate("booking")
            .populate("payer", "fullName email avatar")
            .populate("payee", "fullName email avatar");

        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });

        // Only the payer (client) or admin can release escrow
        if (String(payment.payer._id || payment.payer) !== String(userId) && req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "Only the payer can release escrow funds." });
        }

        if (payment.status !== PAYMENT_STATUS.HELD_IN_ESCROW) {
            return res.status(400).json({ success: false, message: `Cannot release — payment is currently '${payment.status}'.` });
        }

        payment.status = PAYMENT_STATUS.RELEASED;
        payment.paidAt = new Date();
        await payment.save();

        // Record in immutable ledger
        const LedgerEntry = require("../models/LedgerEntry");
        await LedgerEntry.create({
            booking: payment.booking?._id || payment.booking || null,
            payment: payment._id,
            fromUser: payment.payer._id || payment.payer,
            toUser: payment.payee._id || payment.payee,
            amount: Number(payment.amount),
            currency: payment.currency || "usd",
            type: "escrow_release",
            status: "posted",
            description: `Escrow released to photographer`,
            reference: `release_${payment._id}`,
        }).catch((err) => console.warn("[Ledger] Release error:", err.message));

        // Complete the booking only once it is fully paid and nothing is left in escrow
        let bookingCompleted = false;
        if (payment.booking?._id) {
            const { computeBookingBalance } = require("../utils/bookingBalance");
            const balance = await computeBookingBalance(payment.booking);
            if (balance.isFullyPaid && balance.inEscrow <= 0) {
                await Booking.findByIdAndUpdate(payment.booking._id, { status: BOOKING_STATUS.COMPLETED, completedAt: new Date() });
                bookingCompleted = true;
            }
        }

        const io = req.app.get("io");

        await notifyUser(io, {
            recipientId: String(payment.payee._id || payment.payee),
            senderId: userId,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "✅ Escrow Released!",
            message: `Rs. ${payment.amount} has been released to you for "${payment.booking?.eventType || 'Booking'}".${bookingCompleted ? " Booking marked as completed." : ""}`,
            link: `/bookings/${payment.booking?._id}`,
            extraPayload: { paymentId, status: PAYMENT_STATUS.RELEASED, amount: payment.amount },
        });

        return res.status(200).json({ success: true, message: "Escrow released to photographer.", data: payment });
    } catch (error) {
        console.error("[Payment] releaseEscrow error:", error.message);
        return res.status(500).json({ success: false, message: "Escrow release failed: " + error.message });
    }
};

// ------------------------------------------------------------
// POST /payments/:paymentId/refund  — Refund Escrow [UPDATE]
// ------------------------------------------------------------
exports.refundEscrow = async (req, res) => {
    try {
        const { paymentId } = req.params;
        const userId = req.user.id;

        const payment = await Payment.findById(paymentId)
            .populate("booking")
            .populate("payer", "fullName email avatar")
            .populate("payee", "fullName email avatar");

        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });

        const isPayer = String(payment.payer?._id || payment.payer) === String(userId);
        const isAdmin = req.user.role === "admin";
        if (!isPayer && !isAdmin) {
            return res.status(403).json({ success: false, message: "Only the payer or admin can refund escrow." });
        }

        if (payment.status !== PAYMENT_STATUS.HELD_IN_ESCROW) {
            return res.status(400).json({ success: false, message: `Cannot refund — payment is currently '${payment.status}'.` });
        }

        // If paid through Stripe, issue refund via Stripe API
        if (payment.gatewayTransactionId && payment.gatewayTransactionId.startsWith("pi_")) {
            try {
                await stripeService.createRefund({ paymentIntentId: payment.gatewayTransactionId });
                console.log(`[Stripe Refund] Issued refund for payment intent ${payment.gatewayTransactionId}`);
            } catch (stripeRefundErr) {
                console.warn("[Stripe Refund] Notice:", stripeRefundErr.message);
            }
        }

        payment.status = PAYMENT_STATUS.REFUNDED;
        await payment.save();

        // Record in immutable ledger
        const LedgerEntry = require("../models/LedgerEntry");
        await LedgerEntry.create({
            booking: payment.booking?._id || payment.booking || null,
            payment: payment._id,
            fromUser: payment.payee?._id || payment.payee || req.user.id,
            toUser: payment.payer?._id || payment.payer,
            amount: Number(payment.amount),
            currency: payment.currency || "usd",
            type: "escrow_refund",
            status: "posted",
            description: `Escrow refunded to client`,
            reference: `refund_${payment._id}`,
        }).catch((err) => console.warn("[Ledger] Refund error:", err.message));

        // Cancel the booking only if this refund leaves no paid money on it
        if (payment.booking?._id) {
            const { computeBookingBalance } = require("../utils/bookingBalance");
            const balance = await computeBookingBalance(payment.booking);
            if (balance.paid <= 0) {
                await Booking.findByIdAndUpdate(payment.booking._id, { status: BOOKING_STATUS.CANCELLED });
            }
        }

        const io = req.app.get("io");
        await notifyUser(io, {
            recipientId: String(payment.payee._id || payment.payee),
            senderId: userId,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "↩️ Escrow Refunded",
            message: `Escrow funds of Rs. ${payment.amount} for "${payment.booking?.eventType || 'Booking'}" have been refunded.`,
            link: payment.booking?._id ? `/bookings/${payment.booking._id}` : "/payments",
            extraPayload: { paymentId, status: PAYMENT_STATUS.REFUNDED, amount: payment.amount },
        });

        return res.status(200).json({ success: true, message: "Escrow refunded.", data: payment });
    } catch (error) {
        console.error("[Payment] refundEscrow error:", error.message);
        return res.status(500).json({ success: false, message: "Refund failed: " + error.message });
    }
};

// ------------------------------------------------------------
// GET /payments/history  — Ledger view (EasyKhata-style) [READ]
// ------------------------------------------------------------
exports.getPaymentHistory = async (req, res) => {
    try {
        const userId = req.user.id;

        const payments = await Payment.find({ $or: [{ payer: userId }, { payee: userId }] })
            .populate("payer", "fullName email avatar")
            .populate("payee", "fullName email avatar")
            .populate("booking", "eventType eventDate location status agreedPrice")
            .sort({ createdAt: -1 });

        // Legacy totals (kept for older clients): everything incoming/outgoing.
        let toReceive = 0;
        let toSend = 0;
        // Accurate money states:
        //   inEscrow = held for me (client paid, not yet released)
        //   received = released to me
        //   paid     = what I paid that is held or released
        //   owed     = what I still owe on my active bookings
        let inEscrow = 0;
        let received = 0;
        let paid = 0;
        let refunded = 0;
        for (const p of payments) {
            const amIPayer = String(p.payer?._id || p.payer) === String(userId);
            const st = String(p.status).toLowerCase();
            const amt = Number(p.amount || 0);
            if (st !== "failed" && st !== "cancelled") {
                if (amIPayer) toSend += amt; else toReceive += amt;
            }
            if (amIPayer) {
                if ([PAYMENT_STATUS.HELD_IN_ESCROW, PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.PAID].includes(st)) paid += amt;
                if (st === PAYMENT_STATUS.REFUNDED) refunded += amt;
            } else {
                if (st === PAYMENT_STATUS.HELD_IN_ESCROW) inEscrow += amt;
                if ([PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.PAID].includes(st)) received += amt;
            }
        }

        const { computeBookingBalance } = require("../utils/bookingBalance");
        const owing = await Booking.find({
            client: userId,
            status: { $in: [BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.CONFIRMED, "accepted", "confirmed", "in_progress", "delivered"] },
        }).select("agreedPrice totalAmount").lean();
        let owed = 0;
        for (const b of owing) {
            const bal = await computeBookingBalance(b, payments.filter((p) => String(p.booking?._id || p.booking) === String(b._id)));
            owed += bal.remaining;
        }

        return res.status(200).json({
            success: true,
            count: payments.length,
            summary: { toReceive, toSend, inEscrow, received, paid, refunded, owed },
            data: payments,
        });
    } catch (error) {
        console.error("[Payment] getPaymentHistory error:", error.message);
        return res.status(500).json({ success: false, message: "Failed to fetch payment history: " + error.message });
    }
};

// ------------------------------------------------------------
// GET /payments/booking/:bookingId — Payments by Booking [READ]
// ------------------------------------------------------------
exports.getPaymentsByBooking = async (req, res) => {
    try {
        const { bookingId } = req.params;
        const userId = req.user.id;

        const booking = await Booking.findById(bookingId);
        if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });

        const isMember = String(booking.client) === String(userId) ||
                         String(booking.contractor) === String(userId) ||
                         req.user.role === "admin";
        if (!isMember) return res.status(403).json({ success: false, message: "Access denied." });

        const payments = await Payment.find({ booking: bookingId })
            .populate("payer", "fullName email avatar")
            .populate("payee", "fullName email avatar")
            .sort({ createdAt: -1 });

        const { computeBookingBalance } = require("../utils/bookingBalance");
        const balance = await computeBookingBalance(booking, payments);
        return res.status(200).json({ success: true, count: payments.length, balance, data: payments });
    } catch (error) {
        console.error("[Payment] getPaymentsByBooking error:", error.message);
        return res.status(500).json({ success: false, message: "Failed to fetch booking payments: " + error.message });
    }
};

// ------------------------------------------------------------
// GET /payments/:paymentId  — Single payment detail [READ]
// ------------------------------------------------------------
exports.getPaymentDetail = async (req, res) => {
    try {
        const { paymentId } = req.params;
        const userId = req.user.id;

        const payment = await Payment.findById(paymentId)
            .populate("payer", "fullName email avatar")
            .populate("payee", "fullName email avatar")
            .populate("booking", "eventType eventDate location status agreedPrice");

        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });

        const canView = String(payment.payer?._id || payment.payer) === String(userId) ||
                        String(payment.payee?._id || payment.payee) === String(userId) ||
                        req.user.role === "admin";
        if (!canView) return res.status(403).json({ success: false, message: "Access denied." });

        return res.status(200).json({ success: true, data: payment });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch payment detail: " + error.message });
    }
};

// ------------------------------------------------------------
// POST /payments/:paymentId/proof — Upload manual payment transfer proof
// ------------------------------------------------------------
exports.uploadPaymentProof = async (req, res) => {
    try {
        const { paymentId } = req.params;
        const userId = req.user.id;

        let payment = await Payment.findById(paymentId);
        if (!payment && mongoose.Types.ObjectId.isValid(paymentId)) {
            payment = await Payment.findOne({ booking: paymentId });
        }
        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });

        const isPayer = String(payment.payer) === String(userId);
        const isAdmin = req.user.role === "admin";
        if (!isPayer && !isAdmin) {
            return res.status(403).json({ success: false, message: "Only the payer or an administrator can upload payment proof." });
        }

        let proofUrl = req.body?.proofUrl;
        if (req.file) {
            const uploadResult = await streamUploadToCloudinary(req.file.buffer, "pixelmatch/payment_proofs");
            proofUrl = uploadResult.secure_url || uploadResult.url;
        }

        if (!proofUrl) {
            return res.status(400).json({ success: false, message: "Payment proof image or URL is required." });
        }

        payment.proofUrl = proofUrl;
        payment.proofUploadedAt = new Date();
        payment.status = "processing";
        payment.rejectionReason = null;
        if (req.body?.notes) payment.notes = req.body.notes;

        await payment.save();

        const io = req.app?.get?.("io");
        await notifyUser(io, {
            recipientId: String(payment.payee || ""),
            senderId: userId,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "🧾 Payment Proof Uploaded",
            message: `A payment proof of Rs. ${payment.amount} has been uploaded and is under verification.`,
            link: payment.booking ? `/bookings/${payment.booking}` : "/payments",
            extraPayload: { paymentId: String(payment._id), status: payment.status, amount: payment.amount, proofUrl },
        });

        return res.status(200).json({
            success: true,
            message: "Payment proof uploaded successfully and queued for review.",
            data: payment,
        });
    } catch (error) {
        console.error("[Payment] uploadPaymentProof error:", error.message);
        return res.status(500).json({ success: false, message: "Proof upload failed: " + error.message });
    }
};

// ------------------------------------------------------------
// PATCH /payments/:paymentId/confirm-proof — Admin confirms payment proof
// ------------------------------------------------------------
exports.confirmPaymentProof = async (req, res) => {
    try {
        const { paymentId } = req.params;
        if (req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "Only administrators can confirm payment proofs." });
        }

        const payment = await Payment.findById(paymentId);
        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });

        if (payment.status === PAYMENT_STATUS.HELD_IN_ESCROW || payment.status === PAYMENT_STATUS.RELEASED) {
            return res.status(400).json({
                success: false,
                message: `Payment proof is already confirmed (current status: ${payment.status}). Cannot re-confirm.`,
            });
        }

        payment.status = PAYMENT_STATUS.HELD_IN_ESCROW;
        payment.paidAt = new Date();
        payment.rejectionReason = null;
        await payment.save();

        // Record in immutable ledger
        const LedgerEntry = require("../models/LedgerEntry");
        await LedgerEntry.create({
            booking: payment.booking || null,
            payment: payment._id,
            fromUser: payment.payer,
            toUser: payment.payee || null,
            amount: Number(payment.amount),
            currency: payment.currency || "usd",
            type: "escrow_deposit",
            status: "posted",
            description: `Manual proof confirmed for payment ${payment._id}`,
            reference: `proof_${payment._id}`,
        }).catch((err) => console.warn("[Ledger] Proof deposit error:", err.message));

        if (payment.booking) {
            await Booking.findByIdAndUpdate(payment.booking, { paymentStatus: "paid" });
        }

        const io = req.app?.get?.("io");
        await notifyUser(io, {
            recipientId: String(payment.payer),
            senderId: req.user.id,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "✅ Payment Proof Confirmed",
            message: `Your payment of Rs. ${payment.amount} has been confirmed and placed in escrow.`,
            link: payment.booking ? `/bookings/${payment.booking}` : "/payments",
            extraPayload: { paymentId: String(payment._id), status: payment.status, amount: payment.amount },
        });

        await logAdminAction({
            action: "ADMIN_CONFIRM_PAYMENT_PROOF",
            entityId: payment._id,
            entityModel: "Payment",
            actorId: req.user._id || req.user.id,
            changes: { status: payment.status, amount: payment.amount },
        });

        return res.status(200).json({
            success: true,
            message: "Payment proof confirmed and funds held in escrow.",
            data: payment,
        });
    } catch (error) {
        console.error("[Payment] confirmPaymentProof error:", error.message);
        return res.status(500).json({ success: false, message: "Confirmation failed: " + error.message });
    }
};

// ------------------------------------------------------------
// PATCH /payments/:paymentId/reject-proof — Admin rejects payment proof
// ------------------------------------------------------------
exports.rejectPaymentProof = async (req, res) => {
    try {
        const { paymentId } = req.params;
        if (req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "Only administrators can reject payment proofs." });
        }

        const payment = await Payment.findById(paymentId);
        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });

        if (payment.status === PAYMENT_STATUS.RELEASED) {
            return res.status(400).json({
                success: false,
                message: "Cannot reject proof for a released escrow payment.",
            });
        }

        const rejectionReason = req.body?.rejectionReason || "Payment proof was rejected by admin.";
        payment.status = PAYMENT_STATUS.UNPAID;
        payment.rejectionReason = rejectionReason;
        await payment.save();

        const io = req.app?.get?.("io");
        await notifyUser(io, {
            recipientId: String(payment.payer),
            senderId: req.user.id,
            type: NOTIFICATION_TYPES.PAYMENT_UPDATE,
            title: "❌ Payment Proof Rejected",
            message: `Your payment proof for Rs. ${payment.amount} was rejected: ${rejectionReason}`,
            link: payment.booking ? `/bookings/${payment.booking}` : "/payments",
            extraPayload: { paymentId: String(payment._id), status: payment.status, rejectionReason },
        });

        await logAdminAction({
            action: "ADMIN_REJECT_PAYMENT_PROOF",
            entityId: payment._id,
            entityModel: "Payment",
            actorId: req.user._id || req.user.id,
            changes: { status: payment.status, rejectionReason },
        });

        return res.status(200).json({
            success: true,
            message: "Payment proof rejected and status reverted to unpaid.",
            data: payment,
        });
    } catch (error) {
        console.error("[Payment] rejectPaymentProof error:", error.message);
        return res.status(500).json({ success: false, message: "Rejection failed: " + error.message });
    }
};

// ------------------------------------------------------------
// GET /payments/:paymentId/proof — Fetch payment proof URL (Payer + Admin only)
// ------------------------------------------------------------
exports.getPaymentProof = async (req, res) => {
    try {
        const { paymentId } = req.params;
        const userId = req.user.id || req.user._id;

        const payment = await Payment.findById(paymentId);
        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });

        const isPayer = String(payment.payer) === String(userId);
        const isAdmin = req.user.role === "admin";
        if (!isPayer && !isAdmin) {
            return res.status(403).json({
                success: false,
                message: "Access denied. Only the payer and administrators can access the payment proof file.",
            });
        }

        if (!payment.proofUrl) {
            return res.status(404).json({ success: false, message: "No payment proof uploaded for this record." });
        }

        return res.status(200).json({
            success: true,
            data: {
                paymentId: payment._id,
                proofUrl: payment.proofUrl,
                proofUploadedAt: payment.proofUploadedAt,
                status: payment.status,
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch proof: " + error.message });
    }
};

// Legacy stubs kept for backwards compatibility
exports.updatePayment = async (req, res) => {
    return res.status(405).json({
        success: false,
        message: "Direct PUT is disabled. Use /payments/:paymentId/proof or admin confirm/reject endpoints.",
    });
};

// ------------------------------------------------------------
// DELETE /payments/:paymentId — PERMANENTLY REMOVED
// ------------------------------------------------------------
exports.deletePayment = async (req, res) => {
    return res.status(405).json({
        success: false,
        message: "Financial records cannot be deleted. Payment DELETE endpoint has been permanently removed.",
    });
};

// ------------------------------------------------------------
// POST /payments/freelancer-payout — Contractor pays team freelancer (T8.2)
// ------------------------------------------------------------
exports.createFreelancerPayout = async (req, res) => {
    try {
        const { bookingId, freelancerId, amount, notes } = req.body;
        const contractorId = req.user.id || req.user._id;

        if (!bookingId || !freelancerId || !amount || Number(amount) <= 0) {
            return res.status(400).json({ success: false, message: "Valid bookingId, freelancerId, and positive amount are required." });
        }

        const Booking = require("../models/Booking");
        const booking = await Booking.findById(bookingId);
        if (!booking) return res.status(404).json({ success: false, message: "Booking not found." });

        if (String(booking.contractor) !== String(contractorId) && req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "Only the contractor can disburse freelancer payouts." });
        }

        const FreelancerPayout = require("../models/FreelancerPayout");
        const payout = await FreelancerPayout.create({
            booking: bookingId,
            contractor: contractorId,
            freelancer: freelancerId,
            amount: Number(amount),
            currency: "usd",
            status: "paid",
            paidAt: new Date(),
            notes: notes || "Team shoot disbursement",
        });

        const LedgerEntry = require("../models/LedgerEntry");
        await LedgerEntry.create({
            booking: bookingId,
            fromUser: contractorId,
            toUser: freelancerId,
            amount: Number(amount),
            currency: "usd",
            type: "freelancer_payout",
            status: "posted",
            description: `Freelancer payout for booking ${bookingId}`,
            reference: `payout_${payout._id}`,
        }).catch((err) => console.warn("[Ledger] Freelancer payout entry error:", err.message));

        return res.status(201).json({ success: true, message: "Freelancer payout recorded.", data: payout });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Freelancer payout failed: " + error.message });
    }
};

