// ============================================================
// PixelMatch - Review Controller (FR-9)
// Client and Contractor ratings & reviews after booking completion.
// ============================================================

const Review = require("../models/Review");
const User = require("../models/User");
const Booking = require("../models/Booking");
const FreelancerInvitation = require("../models/FreelancerInvitation");
const Notification = require("../models/Notification");
const { NOTIFICATION_TYPES } = require("../utils/constants");

// ------------------------------------------------------------
// Create Review (FR-9 — Client & Contractor)
// ------------------------------------------------------------
exports.createReview = async (req, res) => {
    try {
        const { bookingId, targetId, targetType, rating, comment } = req.body;
        const reviewerId = req.user.id;

        if (!bookingId || !rating || !comment) {
            return res.status(400).json({
                success: false,
                message: "Booking ID, rating (1-5), and comment are required.",
            });
        }

        const numericRating = Number(rating);
        if (numericRating < 1 || numericRating > 5) {
            return res.status(400).json({
                success: false,
                message: "Rating must be between 1 and 5 stars.",
            });
        }

        // Verify booking exists
        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        // FR-9 Rule: Only after successful completion of a booking
        if (booking.status !== "completed") {
            return res.status(400).json({
                success: false,
                message: "Reviews can only be submitted after the successful completion of a booking.",
            });
        }

        const { resolvePhotographerUserId } = require("../utils/helpers");

        // Determine target and review authorization
        let resolvedTargetId = await resolvePhotographerUserId(targetId) || targetId;
        let resolvedTargetType = targetType || "photographer";

        const targetUser = booking.contractor || booking.photographer;
        const isClient = booking.client.toString() === reviewerId;
        const isContractor = targetUser ? targetUser.toString() === reviewerId : false;

        if (isClient) {
            resolvedTargetId = resolvedTargetId || (targetUser ? targetUser.toString() : null);
            resolvedTargetType = "photographer";
        } else if (isContractor) {
            // Contractor reviewing a freelancer or photographer partner
            if (!resolvedTargetId) {
                // Check if freelancer invitation exists for this booking
                const invitation = await FreelancerInvitation.findOne({
                    booking: bookingId,
                    contractor: reviewerId,
                    status: "accepted",
                });
                if (invitation) {
                    resolvedTargetId = invitation.freelancer.toString();
                } else if (booking.freelancers && booking.freelancers.length > 0) {
                    resolvedTargetId = booking.freelancers[0].toString();
                }
            }
            resolvedTargetType = targetType || "freelancer";
            if (!resolvedTargetId) {
                return res.status(400).json({
                    success: false,
                    message: "Target freelancer or photographer ID is required for contractor reviews.",
                });
            }
        } else {
            return res.status(403).json({
                success: false,
                message: "You are not authorized to review this booking.",
            });
        }

        // Prevent duplicate reviews for the same booking + reviewer + target
        const existingReview = await Review.findOne({
            booking: bookingId,
            reviewer: reviewerId,
            target: resolvedTargetId,
        });

        if (existingReview) {
            return res.status(400).json({
                success: false,
                message: "You have already submitted a review for this booking.",
            });
        }

        const review = await Review.create({
            booking:    bookingId,
            reviewer:   reviewerId,
            target:     resolvedTargetId,
            targetType: resolvedTargetType,
            rating:     numericRating,
            comment:    comment.trim(),
        });

        // Recalculate the target's rating (booking reviews + testimonials)
        await require("../utils/photographerRating").recomputePhotographerRating(resolvedTargetId);

        // Fetch reviewer name for notification
        const reviewerUser = await User.findById(reviewerId).select("fullName");
        const reviewerName = reviewerUser ? reviewerUser.fullName : "A user";

        // Notify recipient (Photographer / Freelancer) about the new review
        await Notification.create({
            recipient: resolvedTargetId,
            type:      NOTIFICATION_TYPES.REVIEW_RECEIVED,
            title:     "New Review Received! ⭐",
            body:      `${reviewerName} gave you a ${numericRating}-star rating for your completed shoot.`,
            data:      { bookingId, reviewId: review._id },
        });

        return res.status(201).json({
            success: true,
            message: "Review submitted successfully.",
            data: review,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Create review failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Review for a Specific Booking (FR-9)
// ------------------------------------------------------------
exports.getBookingReview = async (req, res) => {
    try {
        const { bookingId } = req.params;
        const userId = req.user.id || req.user._id;

        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ success: false, message: "Booking not found." });
        }

        const targetUser = booking.contractor || booking.photographer;
        const isClient = booking.client.toString() === String(userId);
        const isContractor = targetUser ? targetUser.toString() === String(userId) : false;
        const isAdmin = req.user.role === "admin";

        if (!isClient && !isContractor && !isAdmin) {
            return res.status(403).json({ success: false, message: "Access denied. You are not a participant in this booking." });
        }

        // The booking's review is the client's review of the photographer.
        // (A contractor may also review a freelancer on the same booking;
        // that one must not show up as "the client's review".)
        const review = await Review.findOne({ booking: bookingId, reviewer: booking.client })
            .populate("reviewer", "fullName avatar")
            .populate("target", "fullName avatar");

        return res.status(200).json({
            success: true,
            data: review || null,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch booking review failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Reviews for Photographer (FR-9)
// ------------------------------------------------------------
exports.getPhotographerReviews = async (req, res) => {
    try {
        const { photographerId } = req.params;
        const { resolvePhotographerUserId } = require("../utils/helpers");
        const resolvedId = await resolvePhotographerUserId(photographerId);
        if (!resolvedId) return res.status(404).json({ success: false, message: "Photographer not found." });

        const reviews = await Review.find({ target: resolvedId })
            .populate("reviewer", "fullName avatar")
            .populate("booking", "eventType eventDate")
            .sort({ createdAt: -1 });

        return res.status(200).json({ success: true, count: reviews.length, data: reviews });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch reviews failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Reviews Received by Logged-In Photographer / User (FR-9)
// ------------------------------------------------------------
exports.getMyReviews = async (req, res) => {
    try {
        const reviews = await Review.find({ target: req.user.id })
            .populate("reviewer", "fullName avatar")
            .populate("booking", "eventType eventDate")
            .sort({ createdAt: -1 });

        return res.status(200).json({ success: true, count: reviews.length, data: reviews });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch my reviews failed. " + error.message });
    }
};

