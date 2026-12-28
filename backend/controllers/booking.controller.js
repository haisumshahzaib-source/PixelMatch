// ============================================================
// PixelMatch - Booking Controller (FR-5, FR-8, FR-14)
// Client booking creation, contractor workflow, status transitions,
// idempotency, race condition handling, and freelancer invitations.
// ============================================================

const { resolveBookingTime, bookingInterval, overlaps, describeBookingTime, TIME_SLOTS, DEFAULT_TIME_ZONE, bookingsOverlap, bookingDayStrings, eventDaysOf, eventDaysTouch, utcDayBounds, addDaysToDateString, MAX_EVENT_DAYS } = require("../utils/bookingTime");
const Booking = require("../models/Booking");
const Notification = require("../models/Notification");
const PhotographerProfile = require("../models/PhotographerProfile");
const mailSender = require("../utils/mailSender");
const { BOOKING_STATUS, BOOKING_TRANSITIONS, NOTIFICATION_TYPES } = require("../utils/constants");
const eventBus = require("../utils/eventBus");

const getConfirmedSlotKeys = (contractorId, eventDate, startTime, duration) => {
    const date = new Date(eventDate);
    if (Number.isNaN(date.getTime())) return [];

    const [hours = 9, minutes = 0] = String(startTime || "09:00")
        .split(":")
        .map((value) => Number.parseInt(value, 10));
    const startMinute = Math.max(0, (Number.isFinite(hours) ? hours : 9) * 60 + (Number.isFinite(minutes) ? minutes : 0));
    const blockCount = Math.max(1, Math.ceil((Number(duration) || 1) * 2));
    const dateKey = date.toISOString().slice(0, 10);

    return Array.from({ length: blockCount }, (_, index) => {
        const minute = startMinute + index * 30;
        return `${String(contractorId)}|${dateKey}|${String(minute).padStart(4, "0")}`;
    });
};

// Slot keys for every day of a (multi-day) booking.
const getBookingSlotKeys = (booking) =>
    bookingDayStrings(booking).flatMap((day) =>
        getConfirmedSlotKeys(booking.contractor, `${day}T00:00:00.000Z`, booking.startTime, booking.duration));

/** " (3-day event, until Mon 22 Dec)" for multi-day bookings, "" otherwise. */
const describeEventDays = (booking) => {
    const days = bookingDayStrings(booking);
    if (days.length <= 1) return "";
    const last = new Date(`${days[days.length - 1]}T00:00:00.000Z`)
        .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    return ` (${days.length}-day event, until ${last})`;
};

// ------------------------------------------------------------
// Create Booking Request (FR-5 with Idempotency & Validation)
// ------------------------------------------------------------
exports.createBooking = async (req, res) => {
    try {
        const clientId = req.user.id;
        const { photographerId, contractorId, eventDate, eventType, location, duration, startTime, timeSlot: rawSlot, timeZone: rawTz, notes, agreedPrice, totalPrice, eventDays: rawDays } = req.body;

        const targetPhotographer = photographerId || contractorId;

        if (!targetPhotographer || !eventDate) {
            return res.status(400).json({ success: false, message: "Photographer and event date are required." });
        }

        if (String(clientId) === String(targetPhotographer)) {
            return res.status(400).json({ success: false, message: "You cannot submit a booking request to yourself." });
        }

        // B-67 + time slots: date, local start time, part of day and time zone → exact UTC start.
        // Rejects past times, unknown zones and a start time outside the chosen part of the day.
        const when = resolveBookingTime({ eventDate, startTime, timeSlot: rawSlot, timeZone: rawTz, duration, eventDays: rawDays });
        if (!when.ok) {
            return res.status(400).json({ success: false, message: when.message });
        }
        const { dateStr, startTime: timeSlotStart, timeSlot, timeZone, startsAt, durationHours, eventDays, dayStrings, intervals } = when.value;
        // Calendar day kept at UTC midnight so date-only views never shift a day.
        const bookingDate = new Date(`${dateStr}T00:00:00.000Z`);

        // Idempotency check via header or body (B-71)
        const idempotencyKey = req.headers["x-idempotency-key"] || req.body.idempotencyKey;
        if (idempotencyKey) {
            const existing = await Booking.findOne({ idempotencyKey })
                .populate("contractor", "fullName email avatar phone")
                .populate("client", "fullName email avatar phone");
            if (existing) {
                return res.status(200).json({
                    success: true,
                    message: "Idempotent response: booking request already processed.",
                    data: existing,
                });
            }
        }

        // main's slot machinery keys on the local "HH:mm" start
        const slotStart = timeSlotStart;

        // DEF-01: Atomic SlotHold management & expired hold cleanup
        const SlotHold = require("../models/SlotHold");
        const now = new Date();

        // Clean up expired holds for this slot (every day of the event) and cancel corresponding pending bookings
        const expiredHolds = await SlotHold.find({
            photographer: targetPhotographer,
            date: { $in: dayStrings },
            slot: slotStart,
            expiresAt: { $lte: now },
        });
        for (const expiredHold of expiredHolds) {
            if (expiredHold.bookingId) {
                await Booking.updateOne(
                    { _id: expiredHold.bookingId, status: BOOKING_STATUS.PENDING },
                    {
                        $set: {
                            status: BOOKING_STATUS.CANCELLED,
                            cancellationReason: "Slot hold expired before confirmation",
                        },
                    }
                );
            }
            await SlotHold.findByIdAndDelete(expiredHold._id);
        }

        // T3.3: Consolidated isAvailable service check
        // Every day of a multi-day event must be free.
        const { isAvailable } = require("../services/availability.service");
        for (const [i, day] of dayStrings.entries()) {
            const availCheck = await isAvailable({
                photographerId: targetPhotographer,
                date: new Date(`${day}T00:00:00.000Z`),
                startTime: slotStart,
                duration: durationHours,
                checkWorkingDays: false,
                checkWorkingHours: false,
            });
            if (!availCheck.available) {
                const isConflict = availCheck.reason.includes("hold") || availCheck.reason.includes("booked") || availCheck.reason.includes("booking");
                const which = dayStrings.length > 1 ? `Day ${i + 1} (${day}): ` : "";
                return res.status(isConflict ? 409 : 400).json({
                    success: false,
                    message: which + availCheck.reason,
                });
            }
        }

        // Zone-aware overlap: isAvailable compares same-day local start times only.
        // Compare real UTC intervals too, so a 4h shoot at 14:00 blocks 15:00 and a
        // booking made in another time zone (even on another calendar date) clashes.
        {
            const activeStatuses = [BOOKING_STATUS.PENDING, BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.TEAM_FORMING, BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.IN_PROGRESS]
                .filter(Boolean);
            // Wide enough to catch a long event that started before this one.
            const windowStart = new Date(startsAt.getTime() - (MAX_EVENT_DAYS + 2) * 86400000);
            const windowEnd = new Date(intervals[intervals.length - 1].end.getTime() + 2 * 86400000);
            const nearby = await Booking.find({
                contractor: targetPhotographer,
                status: { $in: activeStatuses },
                eventDate: { $gte: windowStart, $lte: windowEnd },
            }).lean();
            const clash = nearby.find((b) => {
                if (String(b.status).toLowerCase() === "pending" && b.holdUntil && new Date(b.holdUntil) <= new Date()) return false;
                return bookingsOverlap(intervals, b);
            });
            if (clash) {
                return res.status(409).json({
                    success: false,
                    message: "This photographer is already booked at that time. Please choose another time or day.",
                });
            }
        }

        const price = totalPrice || agreedPrice || 15000;
        const locStr = typeof location === 'string' ? location : (location?.city || location?.address || "Lahore, Pakistan");

        // 24-hour hold for pending requests
        const holdUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);

        // Atomically create a SlotHold per day; the unique compound index guarantees
        // exactly one request wins each day under concurrency. All or nothing.
        const slotHolds = [];
        try {
            for (const day of dayStrings) {
                slotHolds.push(await SlotHold.create({
                    photographer: targetPhotographer,
                    date: day,
                    slot: slotStart,
                    clientId: clientId,
                    expiresAt: holdUntil,
                }));
            }
        } catch (holdErr) {
            await SlotHold.deleteMany({ _id: { $in: slotHolds.map((h) => h._id) } });
            if (holdErr.code === 11000) {
                return res.status(409).json({
                    success: false,
                    message: "This photographer time slot was just held by another request.",
                });
            }
            throw holdErr;
        }

        const bookingDoc = {
            client: clientId,
            contractor: targetPhotographer,
            eventDate: bookingDate,
            startTime: timeSlotStart,
            timeSlot,
            timeZone,
            startsAt,
            eventType: eventType || "Wedding / Portrait Shoot",
            location: locStr,
            duration: durationHours,
            eventDays,
            notes: notes || "", // B-60: Preserved notes
            agreedPrice: price,
            holdUntil: holdUntil,
            status: BOOKING_STATUS.PENDING,
        };

        if (idempotencyKey) {
            bookingDoc.idempotencyKey = idempotencyKey;
        }

        let booking;
        try {
            booking = await Booking.create(bookingDoc);
            await SlotHold.updateMany({ _id: { $in: slotHolds.map((h) => h._id) } }, { $set: { bookingId: booking._id } });
        } catch (bookingErr) {
            await SlotHold.deleteMany({ _id: { $in: slotHolds.map((h) => h._id) } });
            throw bookingErr;
        }

        // B-64: Update AvailabilityCalendar to mark slot as on-hold
        const AvailabilityCalendar = require("../models/AvailabilityCalendar");
        let calendar = await AvailabilityCalendar.findOne({ photographer: targetPhotographer });
        if (!calendar) {
            calendar = new AvailabilityCalendar({ photographer: targetPhotographer, dates: [] });
        }
        calendar.dates = calendar.dates.filter((d) => !dayStrings.includes(new Date(d.date).toISOString().split("T")[0]));
        for (const day of dayStrings) {
            calendar.dates.push({ date: new Date(`${day}T00:00:00.000Z`), status: "on-hold", bookingId: booking._id });
        }
        await calendar.save();

        // Notify Photographer
        await Notification.create({
            recipient: targetPhotographer,
            sender: clientId,
            type: NOTIFICATION_TYPES.BOOKING_REQUEST,
            title: "New Booking Request",
            body: `You received a new booking request for ${describeBookingTime({ startsAt, timeZone, timeSlot })}${describeEventDays(booking)}.`,
        }).catch((err) => console.log("Notification notice:", err.message));

        eventBus.publish("booking.created", {
            bookingId: booking._id,
            clientId,
            contractorId: targetPhotographer,
            eventDate: bookingDate,
            startTime: slotStart,
            timeSlot,
            timeZone,
            startsAt,
            eventDays,
            agreedPrice: price,
        });

        const populatedBooking = await Booking.findById(booking._id)
            .populate("contractor", "fullName email avatar phone")
            .populate("client", "fullName email avatar phone");

        return res.status(201).json({
            success: true,
            message: "Booking request submitted successfully.",
            data: populatedBooking,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Create booking failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Client Bookings (FR-5)
// ------------------------------------------------------------
exports.getClientBookings = async (req, res) => {
    try {
        const bookings = await Booking.find({ client: req.user.id })
            .populate("contractor", "fullName email avatar phone")
            .populate("freelancers", "fullName email avatar phone")
            .populate("freelancerInvitations.freelancer", "fullName email avatar phone")
            .sort({ createdAt: -1 });

        return res.status(200).json({ success: true, count: bookings.length, data: bookings });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch client bookings failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Photographer (Contractor/Freelancer) Bookings (FR-5, FR-8)
// ------------------------------------------------------------
exports.getPhotographerBookings = async (req, res) => {
    try {
        const userId = req.user.id;
        const bookings = await Booking.find({
            $or: [{ contractor: userId }, { freelancers: userId }, { "freelancerInvitations.freelancer": userId }],
        })
            .populate("client", "fullName email avatar phone")
            .populate("contractor", "fullName email avatar phone")
            .populate("freelancers", "fullName email avatar phone")
            .populate("freelancerInvitations.freelancer", "fullName email avatar phone")
            .sort({ createdAt: -1 });

        return res.status(200).json({ success: true, count: bookings.length, data: bookings });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch photographer bookings failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Single Booking Details
// ------------------------------------------------------------
exports.getBookingById = async (req, res) => {
    try {
        const { id } = req.params;
        const booking = await Booking.findById(id)
            .populate("client", "fullName email avatar phone")
            .populate("contractor", "fullName email avatar phone")
            .populate("freelancers", "fullName email avatar phone")
            .populate("freelancerInvitations.freelancer", "fullName email avatar phone");

        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        // IDOR Check: Ensure user is client, contractor, assigned freelancer, or admin
        const userId = req.user.id || req.user._id;
        const isClient = String(booking.client?._id || booking.client) === String(userId);
        const isContractor = String(booking.contractor?._id || booking.contractor) === String(userId);
        const isFreelancer = (booking.freelancers || []).some(
            (f) => String(f._id || f) === String(userId)
        ) || (booking.freelancerInvitations || []).some(
            (inv) => String(inv.freelancer?._id || inv.freelancer) === String(userId)
        );
        const isAdmin = req.user.role === "admin";

        if (!isClient && !isContractor && !isFreelancer && !isAdmin) {
            return res.status(403).json({
                success: false,
                message: "Access denied. You are not authorized to view this booking.",
            });
        }

        return res.status(200).json({ success: true, data: booking });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch booking failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Update Booking Status (Accept / Reject / Complete / Cancel) FR-5, FR-8
// Includes Business Rule & Race Condition Prevention
// ------------------------------------------------------------
exports.updateBookingStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const validStatuses = Object.values(BOOKING_STATUS).map((s) => String(s).toLowerCase());
        const lowerStatus = String(status).toLowerCase();
        const recognizedStatuses = [
            ...validStatuses,
            "accepted", "confirmed", "rejected", "cancelled", "completed",
            "team_forming", "teamforming", "in_progress", "active", "delivered"
        ];
        if (!recognizedStatuses.includes(lowerStatus)) {
            return res.status(400).json({ success: false, message: "Invalid status value." });
        }

        const booking = await Booking.findById(id).populate("client", "email fullName");
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        const isClient = String(booking.client._id) === String(req.user.id);
        const isContractor = String(booking.contractor) === String(req.user.id);

        if (!isClient && !isContractor && req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "Unauthorized to update this booking status." });
        }

        // B-69: Cannot transition from pending directly to completed
        const currentLower = String(booking.status).toLowerCase();
        if (currentLower === "pending" && lowerStatus === "completed") {
            return res.status(400).json({
                success: false,
                message: "Booking must be accepted/confirmed before it can be marked as completed.",
            });
        }
        const allowedTransitions = BOOKING_TRANSITIONS[currentLower] || [];
        if (!allowedTransitions.includes(lowerStatus)) {
            // Shown to people as-is by the app, so say it in plain words.
            const NOW = {
                pending: "is still waiting for the photographer's reply",
                accepted: "has already been accepted", confirmed: "is already confirmed",
                team_forming: "is already accepted", teamforming: "is already accepted",
                in_progress: "is already in progress", active: "is already in progress",
                delivered: "has already been delivered", completed: "is already completed",
                cancelled: "has been cancelled", rejected: "was declined",
            };
            const ACTION = {
                accepted: "accepted", confirmed: "confirmed", rejected: "declined", cancelled: "cancelled",
                completed: "marked as completed", delivered: "marked as delivered", pending: "reopened",
                in_progress: "started", active: "started", team_forming: "moved to team forming",
                teamforming: "moved to team forming",
            };
            return res.status(409).json({
                success: false,
                code: "BOOKING_TRANSITION_NOT_ALLOWED",
                currentStatus: currentLower,
                message: `This booking ${NOW[currentLower] || `is ${currentLower}`}, so it can't be ${ACTION[lowerStatus] || `changed to ${lowerStatus}`}.`,
            });
        }
        // B-74: Client can cancel pending/accepted booking, or complete delivered booking
        if (isClient && !isContractor && !["cancelled", "completed"].includes(lowerStatus)) {
            return res.status(403).json({ success: false, message: "Only the photographer can do that. As the client you can cancel the request or confirm the delivery." });
        }

        const isInitialConfirmation = ["accepted", "confirmed"].includes(lowerStatus) &&
            !["accepted", "confirmed", "team_forming", "teamforming", "in_progress", "active", "delivered"].includes(currentLower);

        // T2.3 Completeness Gate: Photographer cannot accept booking if profile is explicitly incomplete
        if (isInitialConfirmation && isContractor) {
            const PhotographerProfile = require("../models/PhotographerProfile");
            const prof = await PhotographerProfile.findOne({ user: booking.contractor }).populate("user", "phone");
            if (prof) {
                const { buildBookingReadiness } = require("../utils/profileCompleteness");
                const readiness = buildBookingReadiness(prof, prof.user);
                if (prof.isProfileComplete !== true && !readiness.isComplete) {
                    const todo = readiness.steps.filter((s) => !s.done).map((s) => s.label.toLowerCase());
                    return res.status(400).json({
                        success: false,
                        code: "PROFILE_INCOMPLETE_FOR_BOOKING",
                        message: `Incomplete profile: finish it to accept bookings. Still needed: ${todo.join(", ")}.`,
                        completeness: readiness,
                    });
                }
            }
        }

        // B-61: Double booking check on initial confirmation. The database unique
        // index below is the final authority for concurrent requests.
        if (isInitialConfirmation) {
            // Real time overlap (duration + time zone aware)
            // Every day of either booking counts (multi-day events).
            const existingBookings = await Booking.find({
                contractor: booking.contractor,
                _id: { $ne: booking._id },
                status: { $in: [BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.CONFIRMED, "accepted", "confirmed"] },
            });

            const conflicting = existingBookings.find((b) => bookingsOverlap(booking, b));

            if (conflicting) {
                return res.status(409).json({
                    success: false,
                    message: "A photographer cannot have more than one confirmed booking for the same date and time.",
                });
            }
        }

        const isHeldSlot = ["accepted", "confirmed", "team_forming", "teamforming", "in_progress", "active", "delivered"].includes(lowerStatus);
        booking.status = lowerStatus;
        if (lowerStatus === "completed") {
            booking.completedAt = new Date();
        }
        booking.confirmedSlotKeys = isHeldSlot ? getBookingSlotKeys(booking) : undefined;
        try {
            await booking.save();
        } catch (error) {
            if (error?.code === 11000 && error?.keyPattern?.confirmedSlotKeys) {
                return res.status(409).json({
                    success: false,
                    message: "This photographer's time slot was just confirmed by another booking.",
                });
            }
            throw error;
        }

        // DEF-02: Create Escrow Payment record as 'unpaid' when booking is accepted
        if (["accepted", "confirmed", BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.CONFIRMED].includes(lowerStatus)) {
            const Payment = require("../models/Payment");
            const existingPayment = await Payment.findOne({ booking: booking._id, paymentType: "client_to_contractor" });
            if (!existingPayment) {
                const clientUserId = booking.client?._id || booking.client;
                const contractorUserId = booking.contractor?._id || booking.contractor;
                const newPayment = await Payment.create({
                    booking: booking._id,
                    userId: clientUserId,
                    payer: clientUserId,
                    payee: contractorUserId,
                    paymentType: "client_to_contractor",
                    amount: booking.agreedPrice || booking.totalAmount || 10000,
                    status: "unpaid",
                    notes: "Initial Deposit pending payment"
                });
                
                const io = req.app?.get?.("io");
                if (io) {
                    io.to(`user:${contractorUserId}`).emit("payment_update", { paymentId: newPayment._id, status: "unpaid" });
                    io.to(`user:${clientUserId}`).emit("payment_update", { paymentId: newPayment._id, status: "unpaid" });
                }
            }
        }

        // DEF-01: Extend / convert SlotHold on 'accepted' (no TTL gap before confirmed payment)
        if (["accepted", BOOKING_STATUS.ACCEPTED].includes(lowerStatus)) {
            const SlotHold = require("../models/SlotHold");
            const dayStrings = bookingDayStrings(booking);
            const slot = booking.startTime || "09:00";
            const extendedExpiry = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72 hours window for payment
            await SlotHold.updateMany(
                {
                    $or: [
                        { bookingId: booking._id },
                        { photographer: booking.contractor, date: { $in: dayStrings }, slot: slot },
                    ],
                },
                {
                    $set: {
                        status: "accepted",
                        expiresAt: extendedExpiry,
                    },
                }
            );
        }

        // B-62, B-65, B-72: Sync AvailabilityCalendar date status
        const AvailabilityCalendar = require("../models/AvailabilityCalendar");
        let calendar = await AvailabilityCalendar.findOne({ photographer: booking.contractor });
        if (calendar) {
            const dayStrings = bookingDayStrings(booking); // every day of a multi-day event
            if (["accepted", "confirmed", BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.CONFIRMED].includes(lowerStatus)) {
                // Update or add date entry to booked (B-62)
                calendar.dates = calendar.dates.filter((d) => !dayStrings.includes(new Date(d.date).toISOString().split("T")[0]));
                for (const day of dayStrings) {
                    calendar.dates.push({ date: new Date(`${day}T00:00:00.000Z`), status: "booked", bookingId: booking._id });
                }
                await calendar.save();
            } else if (["rejected", "cancelled", BOOKING_STATUS.REJECTED, BOOKING_STATUS.CANCELLED].includes(lowerStatus)) {
                // Free up date slot on calendar (B-65, B-72)
                calendar.dates = calendar.dates.filter((d) => {
                    const dStr = new Date(d.date).toISOString().split("T")[0];
                    if (dayStrings.includes(dStr)) {
                        return d.bookingId && String(d.bookingId) !== String(booking._id);
                    }
                    return true;
                });
                await calendar.save();
            }
        }

        // DEF-01: Release SlotHold on reject / cancel
        if (["rejected", "cancelled", BOOKING_STATUS.REJECTED, BOOKING_STATUS.CANCELLED].includes(lowerStatus)) {
            const SlotHold = require("../models/SlotHold");
            const slot = booking.startTime || "09:00";
            await SlotHold.deleteMany({
                $or: [
                    { bookingId: booking._id },
                    { photographer: booking.contractor, date: { $in: bookingDayStrings(booking) }, slot: slot },
                ],
            });
        }

        if (lowerStatus === 'completed') {
            const Payment = require("../models/Payment");
            const existingPayment = await Payment.findOne({ booking: booking._id, paymentType: "client_to_contractor" });
            if (!existingPayment) {
                await Payment.create({
                    booking: booking._id,
                    userId: booking.client._id,
                    payer: booking.client._id,
                    payee: booking.contractor,
                    paymentType: "client_to_contractor",
                    amount: booking.agreedPrice || 0,
                    status: "unpaid"
                });
            }
        }

        const notifType = (lowerStatus === 'accepted' || lowerStatus === BOOKING_STATUS.ACCEPTED)
            ? NOTIFICATION_TYPES.BOOKING_ACCEPTED
            : (lowerStatus === 'rejected' || lowerStatus === BOOKING_STATUS.REJECTED)
                ? NOTIFICATION_TYPES.BOOKING_REJECTED
                : (lowerStatus === 'completed' || lowerStatus === BOOKING_STATUS.COMPLETED)
                    ? NOTIFICATION_TYPES.BOOKING_COMPLETED
                    : NOTIFICATION_TYPES.BOOKING_REQUEST;

        // Send Notification
        const recipientId = isClient ? booking.contractor : booking.client._id;
        await Notification.create({
            recipient: recipientId,
            sender: req.user.id,
            type: notifType,
            title: `Booking Status: ${status}`,
            body: `Your booking for "${booking.eventType}" has been updated to ${status}.`,
        }).catch((err) => console.log("Notification notice:", err.message));

        eventBus.publish("booking.status_changed", {
            bookingId: booking._id,
            status: lowerStatus,
            previousStatus: currentLower,
            updatedBy: req.user.id,
        });

        if (lowerStatus === "accepted") {
            eventBus.publish("booking.accepted", { bookingId: booking._id, contractor: booking.contractor, client: booking.client });
        } else if (lowerStatus === "rejected") {
            eventBus.publish("booking.rejected", { bookingId: booking._id, contractor: booking.contractor, client: booking.client });
        } else if (lowerStatus === "cancelled") {
            eventBus.publish("booking.cancelled", { bookingId: booking._id, cancelledBy: req.user.id });
        } else if (lowerStatus === "completed") {
            eventBus.publish("booking.completed", { bookingId: booking._id });
        }

        return res.status(200).json({
            success: true,
            message: `Booking status updated to ${lowerStatus}.`,
            data: booking,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Update booking status failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Invite Freelancer to Booking (Contractor FR-5, FR-8)
// Requirement: Contractor may invite available Freelancers AFTER accepting the booking
// ------------------------------------------------------------
exports.inviteFreelancer = async (req, res) => {
    try {
        const { id } = req.params;
        const { freelancerId } = req.body;

        if (!freelancerId) {
            return res.status(400).json({ success: false, message: "Freelancer ID is required." });
        }

        const booking = await Booking.findById(id);
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        if (booking.contractor.toString() !== req.user.id) {
            return res.status(403).json({ success: false, message: "Only the primary contractor can invite freelancers." });
        }

        // FR-5 Requirement: Contractor can only invite freelancers AFTER accepting the booking
        const isAccepted = [BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.CONFIRMED, "accepted", "confirmed"]
            .includes(String(booking.status).toLowerCase());
        if (!isAccepted) {
            return res.status(400).json({
                success: false,
                message: "Contractor must accept the booking before inviting freelancers to participate.",
            });
        }

        // T5.4 Availability check: Contractor can only invite currently available freelancers
        const { isAvailable } = require("../services/availability.service");
        // The freelancer must be free on every day of the event.
        let availCheck = { available: true };
        for (const day of bookingDayStrings(booking)) {
            availCheck = await isAvailable({
                photographerId: freelancerId,
                date: new Date(`${day}T00:00:00.000Z`),
                startTime: booking.startTime || "09:00",
                duration: booking.duration || 1,
                checkWorkingDays: false,
                checkWorkingHours: false,
            });
            if (!availCheck.available) break;
        }
        if (!availCheck.available) {
            return res.status(400).json({
                success: false,
                message: `Freelancer is not available on this date: ${availCheck.reason}`,
            });
        }

        // T5.4 Overlap check: Freelancer cannot have overlapping confirmed projects on the same date
        // Every day of a multi-day event, and other events still running on them.
        const eventDayList = bookingDayStrings(booking);
        const startOfDay = utcDayBounds(eventDayList[0]).start;
        const endOfDay = utcDayBounds(eventDayList[eventDayList.length - 1]).end;

        const overlappingAssigned = await Booking.findOne({
            _id: { $ne: booking._id },
            freelancers: freelancerId,
            ...eventDaysTouch(startOfDay, endOfDay),
            status: { $in: ["accepted", "confirmed", "team_forming", "active", "in_progress", BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.CONFIRMED] },
        });
        if (overlappingAssigned) {
            return res.status(409).json({
                success: false,
                message: "Freelancer already has a conflicting project scheduled for this date.",
            });
        }

        // Check if freelancer is already invited or assigned
        const alreadyInvited = booking.freelancerInvitations.some(
            inv => inv.freelancer.toString() === freelancerId.toString()
        );
        if (alreadyInvited) {
            return res.status(400).json({ success: false, message: "Freelancer has already been invited to this project." });
        }

        booking.freelancerInvitations.push({
            freelancer: freelancerId,
            status: "invited",
            invitedAt: new Date(),
        });

        await booking.save();

        eventBus.publish("invitation.sent", {
            bookingId: booking._id,
            contractor: booking.contractor,
            freelancer: freelancerId,
            eventDate: booking.eventDate,
        });

        // Send Notification
        await Notification.create({
            recipient: freelancerId,
            sender: req.user.id,
            type: NOTIFICATION_TYPES.FREELANCER_INVITATION,
            title: "Project Participation Invitation",
            body: `You were invited to participate in booking "${booking.eventType}" on ${new Date(booking.eventDate).toLocaleDateString()}.`,
        }).catch((err) => console.log("Notification notice:", err.message));

        const updatedBooking = await Booking.findById(id)
            .populate("contractor", "fullName email avatar phone")
            .populate("freelancers", "fullName email avatar phone")
            .populate("freelancerInvitations.freelancer", "fullName email avatar phone");

        return res.status(200).json({
            success: true,
            message: "Freelancer invitation sent successfully.",
            data: updatedBooking,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Invite freelancer failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Respond to Freelancer Invitation (Accept / Reject) FR-5
// ------------------------------------------------------------
exports.respondToFreelancerInvitation = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, action } = req.body;

        const responseStatus = (status || action || "").toLowerCase();
        if (!["accepted", "rejected", "declined"].includes(responseStatus)) {
            return res.status(400).json({ success: false, message: "Invalid invitation response. Must be 'accepted' or 'rejected'." });
        }

        const booking = await Booking.findById(id);
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        const invIndex = booking.freelancerInvitations.findIndex(
            inv => inv.freelancer.toString() === req.user.id
        );

        if (invIndex === -1) {
            return res.status(404).json({ success: false, message: "No pending invitation found for this user." });
        }

        const finalStatus = (responseStatus === "accepted") ? "accepted" : "rejected";

        // T5.4 Overlap check at accept: verify freelancer hasn't taken another booking on the same date
        if (finalStatus === "accepted") {
            // Every day of a multi-day event, and other events still running on them.
            const eventDayList = bookingDayStrings(booking);
            const startOfDay = utcDayBounds(eventDayList[0]).start;
            const endOfDay = utcDayBounds(eventDayList[eventDayList.length - 1]).end;

            const conflictingProject = await Booking.findOne({
                _id: { $ne: booking._id },
                freelancers: req.user.id,
                ...eventDaysTouch(startOfDay, endOfDay),
                status: { $in: ["accepted", "confirmed", "team_forming", "active", "in_progress", BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.CONFIRMED] },
            });
            if (conflictingProject) {
                return res.status(409).json({
                    success: false,
                    message: "Cannot accept invitation: you already have an overlapping project scheduled for this date.",
                });
            }

            if (!booking.freelancers.map(f => String(f)).includes(String(req.user.id))) {
                booking.freelancers.push(req.user.id);
            }
        }

        booking.freelancerInvitations[invIndex].status = finalStatus;
        booking.freelancerInvitations[invIndex].respondedAt = new Date();

        await booking.save();

        eventBus.publish(finalStatus === "accepted" ? "invitation.accepted" : "invitation.rejected", {
            bookingId: booking._id,
            contractor: booking.contractor,
            freelancer: req.user.id,
            status: finalStatus,
        });

        const notifType = (finalStatus === "accepted")
            ? NOTIFICATION_TYPES.INVITATION_ACCEPTED
            : NOTIFICATION_TYPES.INVITATION_REJECTED;

        // Send notification to contractor
        await Notification.create({
            recipient: booking.contractor,
            sender: req.user.id,
            type: notifType,
            title: `Freelancer Invitation ${finalStatus.toUpperCase()}`,
            body: `Freelancer has ${finalStatus} your project invitation.`,
        }).catch((err) => console.log("Notification notice:", err.message));

        const updatedBooking = await Booking.findById(id)
            .populate("contractor", "fullName email avatar phone")
            .populate("freelancers", "fullName email avatar phone")
            .populate("freelancerInvitations.freelancer", "fullName email avatar phone");

        return res.status(200).json({
            success: true,
            message: `Invitation ${finalStatus} successfully.`,
            data: updatedBooking,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Response to invitation failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Assign Freelancers to Booking (Legacy Contractor FR-8, FR-14)
// ------------------------------------------------------------
exports.assignFreelancersToBooking = async (req, res) => {
    try {
        const { id } = req.params;
        const { freelancerIds } = req.body;

        const booking = await Booking.findById(id);
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        if (booking.contractor.toString() !== req.user.id) {
            return res.status(403).json({ success: false, message: "Only the primary contractor can assign freelancers." });
        }

        const oldFreelancers = (booking.freelancers || []).map((f) => f.toString());
        const newFreelancers = (freelancerIds || []).map((f) => f.toString());
        const removedFreelancers = oldFreelancers.filter((f) => !newFreelancers.includes(f));

        booking.freelancers = freelancerIds || [];
        await booking.save();

        const io = req.app?.get?.("io");
        if (io && removedFreelancers.length > 0) {
          const teamRoom = `booking:${id}:channel:TEAM`;
          const clientRoom = `booking:${id}:channel:CLIENT`;
          removedFreelancers.forEach((fId) => {
            io.in(`user:${fId}`).socketsLeave(teamRoom);
            io.in(`user:${fId}`).socketsLeave(clientRoom);
          });
        }

        const updatedBooking = await Booking.findById(id).populate("freelancers", "fullName email avatar phone");

        return res.status(200).json({
            success: true,
            message: "Freelancers assigned to booking successfully.",
            data: updatedBooking,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Assign freelancers failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Request Reschedule (Client or Contractor FR-5)
// ------------------------------------------------------------
exports.requestReschedule = async (req, res) => {
    try {
        const { id } = req.params;
        const { proposedDate, proposedStartTime, proposedDuration, reason } = req.body;

        if (!proposedDate) {
            return res.status(400).json({ success: false, message: "Proposed date is required." });
        }

        const newDate = new Date(proposedDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (isNaN(newDate.getTime()) || newDate < today) {
            return res.status(400).json({ success: false, message: "Please pick a date from today onwards." });
        }

        const booking = await Booking.findById(id).populate("client", "fullName email");
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        const isClient = String(booking.client._id || booking.client) === String(req.user.id);
        const isContractor = String(booking.contractor) === String(req.user.id);
        if (!isClient && !isContractor) {
            return res.status(403).json({ success: false, message: "Only booking client or contractor can propose a reschedule." });
        }

        // Finished or closed bookings cannot be moved (delivered = shoot done)
        const closedStates = { completed: "is already completed", delivered: "has already been delivered", rejected: "was declined", cancelled: "has been cancelled" };
        const closed = closedStates[String(booking.status).toLowerCase()];
        if (closed) {
            return res.status(409).json({
                success: false,
                message: `This booking ${closed}, so it can't be rescheduled.`,
            });
        }

        const newStartTime = proposedStartTime || booking.startTime || "09:00";
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(newStartTime))) {
            return res.status(400).json({ success: false, message: "Start time must look like 14:30." });
        }
        const newDuration = Number(proposedDuration || booking.duration || 1);
        if (!Number.isFinite(newDuration) || newDuration < 1 || newDuration > 24) {
            return res.status(400).json({ success: false, message: "Duration must be between 1 and 24 hours." });
        }

        // Verify photographer availability on every day of the moved event
        // (it keeps its number of days); the booking itself never blocks.
        const { isAvailable } = require("../services/availability.service");
        const newFirstDay = newDate.toISOString().slice(0, 10);
        const days = eventDaysOf(booking);
        for (let i = 0; i < days; i++) {
            const day = addDaysToDateString(newFirstDay, i);
            const availCheck = await isAvailable({
                photographerId: booking.contractor,
                date: new Date(`${day}T00:00:00.000Z`),
                startTime: newStartTime,
                duration: newDuration,
                excludeBookingId: booking._id,
                checkWorkingDays: false,
                checkWorkingHours: false,
            });
            if (!availCheck.available) {
                const which = days > 1 ? ` on day ${i + 1} (${day})` : "";
                return res.status(409).json({
                    success: false,
                    message: `The photographer isn't free${which} (${availCheck.reason}). Please pick another time.`,
                });
            }
        }

        booking.rescheduleRequest = {
            proposedDate: newDate,
            proposedStartTime: newStartTime,
            proposedDuration: newDuration,
            proposedBy: req.user.id,
            status: "pending",
            reason: reason || "",
            requestedAt: new Date(),
            respondedAt: null,
        };

        await booking.save();

        // Emit domain event and notification
        const otherUserId = isClient ? booking.contractor : (booking.client._id || booking.client);
        eventBus.publish("booking.reschedule_requested", {
            bookingId: booking._id,
            proposedBy: req.user.id,
            recipient: otherUserId,
            proposedDate: newDate,
            proposedStartTime: newStartTime,
        });

        await Notification.create({
            recipient: otherUserId,
            sender: req.user.id,
            type: NOTIFICATION_TYPES.RESCHEDULE_REQUESTED,
            title: "Booking Reschedule Proposed",
            body: `A new shoot date has been proposed for booking: ${newDate.toISOString().split("T")[0]} at ${newStartTime}.`,
            data: { link: `/bookings/${booking._id}` },
        }).catch((err) => console.log("Notification notice:", err.message));

        return res.status(200).json({
            success: true,
            message: "Reschedule request sent. The booking keeps its current time until the other person accepts.",
            data: booking,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Request reschedule failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Respond to Reschedule (Accept / Reject) FR-5
// ------------------------------------------------------------
exports.respondToReschedule = async (req, res) => {
    try {
        const { id } = req.params;
        const { action } = req.body;

        const actionLower = (action || "").toLowerCase();
        if (!["accept", "accepted", "reject", "rejected"].includes(actionLower)) {
            return res.status(400).json({ success: false, message: "Action must be 'accept' or 'reject'." });
        }

        const booking = await Booking.findById(id).populate("client", "fullName email");
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        if (!booking.rescheduleRequest || booking.rescheduleRequest.status !== "pending") {
            return res.status(400).json({ success: false, message: "There's no reschedule request waiting for a reply (it may have been answered already)." });
        }

        const isProposer = String(booking.rescheduleRequest.proposedBy) === String(req.user.id);
        const isClient = String(booking.client._id || booking.client) === String(req.user.id);
        const isContractor = String(booking.contractor) === String(req.user.id);

        if (!isClient && !isContractor) {
            return res.status(403).json({ success: false, message: "Unauthorized to respond to this reschedule request." });
        }

        if (isProposer) {
            return res.status(400).json({ success: false, message: "You proposed this change, so the other person needs to respond." });
        }

        const isAccepting = actionLower === "accept" || actionLower === "accepted";
        const finalStatus = isAccepting ? "accepted" : "rejected";

        if (isAccepting) {
            const proposedDate = booking.rescheduleRequest.proposedDate;
            const proposedStartTime = booking.rescheduleRequest.proposedStartTime || booking.startTime || "09:00";
            const proposedDuration = booking.rescheduleRequest.proposedDuration || booking.duration || 1;

            // Verify availability one more time, on every day of the moved event
            const { isAvailable } = require("../services/availability.service");
            const newDays = bookingDayStrings({ eventDate: proposedDate, eventDays: booking.eventDays });
            for (const [i, day] of newDays.entries()) {
                const availCheck = await isAvailable({
                    photographerId: booking.contractor,
                    date: new Date(`${day}T00:00:00.000Z`),
                    startTime: proposedStartTime,
                    duration: proposedDuration,
                    excludeBookingId: booking._id,
                    checkWorkingDays: false,
                    checkWorkingHours: false,
                });
                if (!availCheck.available) {
                    const which = newDays.length > 1 ? ` on day ${i + 1} (${day})` : "";
                    return res.status(409).json({
                        success: false,
                        message: `That new time is no longer free${which} (${availCheck.reason}). Ask for a different time.`,
                    });
                }
            }

            // Free previous date on AvailabilityCalendar
            const AvailabilityCalendar = require("../models/AvailabilityCalendar");
            const calendar = await AvailabilityCalendar.findOne({ photographer: booking.contractor });
            const oldDays = bookingDayStrings(booking);

            if (calendar) {
                calendar.dates = calendar.dates.filter((d) => {
                    const dStr = new Date(d.date).toISOString().split("T")[0];
                    if (oldDays.includes(dStr) && d.bookingId && String(d.bookingId) === String(booking._id)) {
                        return false;
                    }
                    return true;
                });
                // Add new dates as booked if booking was already confirmed/accepted
                if (["accepted", "confirmed", "team_forming", "active", "in_progress"].includes(String(booking.status).toLowerCase())) {
                    for (const day of newDays) {
                        calendar.dates.push({ date: new Date(`${day}T00:00:00.000Z`), status: "booked", bookingId: booking._id });
                    }
                }
                await calendar.save();
            }

            // Update SlotHolds (one per day)
            const SlotHold = require("../models/SlotHold");
            await SlotHold.deleteMany({ bookingId: booking._id });
            for (const day of newDays) {
                await SlotHold.create({
                    photographer: booking.contractor,
                    date: day,
                    slot: proposedStartTime,
                    clientId: booking.client._id || booking.client,
                    bookingId: booking._id,
                    // SlotHold.status only allows held/released (the booking's own
                    // status here made every save fail silently, losing the hold).
                    status: "held",
                    expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
                }).catch((err) => console.warn("[reschedule] could not hold", day, err.message));
            }

            // Update confirmedSlotKeys
            booking.eventDate = proposedDate;
            booking.startTime = proposedStartTime;
            if (booking.rescheduleRequest.proposedDuration) {
                booking.duration = booking.rescheduleRequest.proposedDuration;
            }
            // Keep the zone-aware fields in step with the new date/time
            {
                const { toDateString, isValidTime, isValidTimeZone, zonedTimeToUtc, slotForTime } = require("../utils/bookingTime");
                const day = toDateString(proposedDate);
                if (day && isValidTime(proposedStartTime)) {
                    const tz = isValidTimeZone(booking.timeZone) ? booking.timeZone : DEFAULT_TIME_ZONE;
                    booking.startsAt = zonedTimeToUtc(day, proposedStartTime, tz);
                    booking.timeSlot = slotForTime(proposedStartTime);
                }
            }
            if (["accepted", "confirmed", "team_forming", "active", "in_progress"].includes(String(booking.status).toLowerCase())) {
                booking.confirmedSlotKeys = getBookingSlotKeys(booking);
            }
        }

        // Archive into history and update request status
        booking.rescheduleHistory.push({
            proposedDate: booking.rescheduleRequest.proposedDate,
            proposedStartTime: booking.rescheduleRequest.proposedStartTime,
            proposedBy: booking.rescheduleRequest.proposedBy,
            status: finalStatus,
            reason: booking.rescheduleRequest.reason,
            resolvedAt: new Date(),
        });

        booking.rescheduleRequest.status = finalStatus;
        booking.rescheduleRequest.respondedAt = new Date();

        await booking.save();

        eventBus.publish("booking.reschedule_resolved", {
            bookingId: booking._id,
            status: finalStatus,
            resolvedBy: req.user.id,
            eventDate: booking.eventDate,
            startTime: booking.startTime,
        });

        return res.status(200).json({
            success: true,
            message: isAccepting ? "New time accepted. The booking has been moved." : "Reschedule request declined. The booking keeps its current time.",
            data: booking,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Respond to reschedule failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Booking time options (time-of-day slots + default zone)
// ------------------------------------------------------------
exports.getTimeOptions = (req, res) => {
    const slots = Object.entries(TIME_SLOTS).map(([key, s]) => ({ key, ...s }));
    return res.status(200).json({ success: true, data: { slots, defaultTimeZone: DEFAULT_TIME_ZONE } });
};
