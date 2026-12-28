// ============================================================
// PixelMatch - Freelancer Controller (FR-14, FR-7)
// Contractor invitation workflow, freelancer job feed, and response handlers.
// ============================================================

const FreelancerInvitation = require("../models/FreelancerInvitation");
const { bookingDayStrings, utcDayBounds, eventDaysTouch } = require("../utils/bookingTime");
const Booking = require("../models/Booking");
const User = require("../models/User");
const Notification = require("../models/Notification");
const mailSender = require("../utils/mailSender");
const { INVITATION_STATUS, NOTIFICATION_TYPES, ROLES, BOOKING_STATUS } = require("../utils/constants");
const eventBus = require("../utils/eventBus");

// ------------------------------------------------------------
// Invite Freelancer to Project (Contractor FR-14)
// ------------------------------------------------------------
exports.inviteFreelancer = async (req, res) => {
    try {
        const contractorId = req.user.id;
        const { freelancerId, bookingId, message } = req.body;

        if (!freelancerId || !bookingId) {
            return res.status(400).json({ success: false, message: "Freelancer and booking are required." });
        }

        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        // T5.4 Availability check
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

        // T5.4 Overlap check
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

        const existingInvitation = await FreelancerInvitation.findOne({
            booking: bookingId,
            freelancer: freelancerId,
            status: INVITATION_STATUS.PENDING,
        });

        if (existingInvitation) {
            return res.status(400).json({ success: false, message: "Invitation already sent to this freelancer for this booking." });
        }

        const invitation = await FreelancerInvitation.create({
            booking: bookingId,
            contractor: contractorId,
            freelancer: freelancerId,
            message: message || "",
            status: INVITATION_STATUS.PENDING,
        });

        // Notify Freelancer
        const freelancerUser = await User.findById(freelancerId);
        if (freelancerUser && freelancerUser.email) {
            const contractorUser = await User.findById(contractorId);
            const cName = contractorUser ? contractorUser.fullName : "A contractor";
            
            await mailSender(
                freelancerUser.email,
                "New Project Invitation - PixelMatch",
                `<h3>You have a new project invitation!</h3>
                 <p>${cName} has invited you to collaborate on a project.</p>
                 <p>Message: ${message || "No message provided."}</p>
                 <p>Log in to your PixelMatch account to view and respond.</p>`
            ).catch(err => console.log("Email send error:", err.message));
        }

        await Notification.create({
            recipient: freelancerId,
            sender: contractorId,
            type: NOTIFICATION_TYPES.FREELANCER_INVITATION || "freelancer_invitation",
            title: "New Team Project Invitation",
            message: `You have received a team invitation for a photography project.`,
            link: `/freelancer/invitations`,
        }).catch((err) => console.log("Notification notice:", err.message));

        eventBus.publish("invitation.sent", {
            bookingId,
            contractor: contractorId,
            freelancer: freelancerId,
            invitationId: invitation._id,
        });

        return res.status(201).json({
            success: true,
            message: "Project invitation sent to freelancer successfully.",
            data: invitation,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Invite freelancer failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Freelancer Invitations (FR-14)
// ------------------------------------------------------------
exports.getFreelancerInvitations = async (req, res) => {
    try {
        const invitations = await FreelancerInvitation.find({ freelancer: req.user.id })
            .populate("contractor", "fullName email avatar phone")
            .populate("booking")
            .sort({ createdAt: -1 });

        return res.status(200).json({ success: true, count: invitations.length, data: invitations });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch invitations failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Respond to Invitation (Accept / Reject) FR-14
// ------------------------------------------------------------
exports.respondToInvitation = async (req, res) => {
    try {
        const { invitationId } = req.params;
        const { status, responseMessage } = req.body;

        const validStatuses = [INVITATION_STATUS.ACCEPTED, INVITATION_STATUS.REJECTED, "accepted", "rejected"];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: "Status must be accepted or rejected." });
        }

        const invitation = await FreelancerInvitation.findById(invitationId);
        if (!invitation) {
            return res.status(404).json({ success: false, message: "Invitation not found." });
        }

        if (invitation.freelancer.toString() !== req.user.id) {
            return res.status(403).json({ success: false, message: "Unauthorized to respond to this invitation." });
        }

        if (invitation.status && invitation.status !== "pending") {
            return res.status(409).json({
                success: false,
                message: `You have already ${invitation.status} this invitation.`,
            });
        }

        invitation.status = status.toLowerCase();
        invitation.responseMessage = responseMessage || "";
        invitation.respondedAt = new Date();
        await invitation.save();

        // If ACCEPTED, check for conflicting bookings and add freelancer to booking
        if (status.toLowerCase() === "accepted") {
            const booking = await Booking.findById(invitation.booking);
            if (booking) {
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
            }

            await Booking.findByIdAndUpdate(invitation.booking, {
                $addToSet: { freelancers: req.user.id },
            });
        }

        eventBus.publish(status.toLowerCase() === "accepted" ? "invitation.accepted" : "invitation.rejected", {
            invitationId: invitation._id,
            bookingId: invitation.booking,
            contractor: invitation.contractor,
            freelancer: req.user.id,
            status: status.toLowerCase(),
        });

        // Notify Contractor
        await Notification.create({
            recipient: invitation.contractor,
            sender: req.user.id,
            type: NOTIFICATION_TYPES.INVITATION_ACCEPTED || "invitation_accepted",
            title: `Team Invitation ${status}`,
            message: `Freelancer has ${status.toLowerCase()} your project team invitation.`,
            link: `/bookings/${invitation.booking}`,
        }).catch((err) => console.log("Notification notice:", err.message));

        return res.status(200).json({
            success: true,
            message: `Invitation ${status.toLowerCase()} successfully.`,
            data: invitation,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Invitation response failed. " + error.message });
    }
};

exports.searchFreelancers = async (req, res) => {
    try {
        const { eventDate, date, startTime, duration, category, city, maxRate, maxPrice, eventDays } = req.query;
        const targetDate = eventDate || date;
        const PhotographerProfile = require("../models/PhotographerProfile");
        const User = require("../models/User");

        // 1. Build profile query for verified photographers who can act as freelancers (T4.3)
        const profileQuery = {
            verificationStatus: "VERIFIED",
        };
        if (category && category !== "All") {
            const cleanCat = category.trim().replace(/s$/i, '');
            profileQuery.categories = { $regex: new RegExp(`^${cleanCat}s?$`, "i") };
        }
        if (city && city !== "All") {
            profileQuery["location.city"] = new RegExp(city, "i");
        }
        const rateLimit = Number(maxPrice || maxRate);
        if (!isNaN(rateLimit) && rateLimit > 0) {
            profileQuery.basePrice = { $lte: rateLimit };
        }

        // Fetch verified profiles with active user accounts
        let profiles = await PhotographerProfile.find(profileQuery)
            .populate({
                path: "user",
                select: "fullName email avatar phone location rating isActive role activeRole isSuspended isBlocked",
                match: { isActive: { $ne: false }, isSuspended: { $ne: true }, isBlocked: { $ne: true } },
            });

        // Filter out null/inactive users
        profiles = profiles.filter((p) => p.user !== null);

        // Filter for freelancers: currentRole is "freelancer" or "both", or activeRole is "freelancer",
        // with fallback to all verified photographers if none have specific freelancer role set yet.
        const freelancerSpecific = profiles.filter((p) => {
            const role = (p.currentRole || "").toLowerCase();
            const userRole = (p.user?.activeRole || "").toLowerCase();
            return role === "freelancer" || role === "both" || userRole === "freelancer" || userRole === "both";
        });
        if (freelancerSpecific.length > 0) {
            profiles = freelancerSpecific;
        }

        // 2. Filter by project window & availability (T4.3)
        if (targetDate) {
            const { batchCheckAvailability } = require("../services/availability.service");
            const photoUserIds = profiles.map((p) => p.user?._id).filter(Boolean);
            const availableUserIds = await batchCheckAvailability({
                photographerIds: photoUserIds,
                date: targetDate,
                startTime: startTime || undefined,
                duration: duration ? Number(duration) : undefined,
                days: eventDays ? Number(eventDays) : 1, // multi-day event: free on every day
            });
            profiles = profiles.filter((p) => availableUserIds.has(String(p.user?._id)));
        }

        return res.status(200).json({ success: true, count: profiles.length, data: profiles });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Search freelancers failed. " + error.message });
    }
};
