// ============================================================
// PixelMatch - Testimonial Controller (FR-12)
// Client testimonial submission, moderation, and profile display.
// ============================================================

const Testimonial = require("../models/Testimonial");
const { recomputePhotographerRating } = require("../utils/photographerRating");
const { logAdminAction } = require("../utils/auditLogger");

// ------------------------------------------------------------
// Submit Testimonial (FR-12)
// ------------------------------------------------------------
exports.submitTestimonial = async (req, res) => {
    try {
        const { photographerId, content, comment, rating, bookingId } = req.body;
        const authorId = req.user.id;
        const testimonialContent = String(content || comment || "").trim();

        if (!photographerId) {
            return res.status(400).json({ success: false, message: "Which photographer is this review for? (photographerId is required)" });
        }
        const { resolvePhotographerUserId } = require("../utils/helpers");
        const resolvedId = await resolvePhotographerUserId(photographerId);

        if (!resolvedId) {
            return res.status(404).json({ success: false, message: "Photographer not found." });
        }
        if (testimonialContent.length < 10) {
            return res.status(400).json({ success: false, message: "Please write at least a sentence (10+ characters) about your experience." });
        }
        if (String(resolvedId) === String(authorId)) {
            return res.status(400).json({ success: false, message: "You can't review your own profile." });
        }
        const stars = Number(rating ?? 5);
        if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
            return res.status(400).json({ success: false, message: "Rating must be a whole number from 1 to 5." });
        }

        // One review per person per photographer: writing again updates it.
        // Published straight away unless the author asks for moderation
        // (isApproved: false). Only admins can publish a hidden one
        // (PATCH /:id/approve); editing never re-publishes it.
        const wantsModeration = req.body.isApproved === false;
        let testimonial = await Testimonial.findOne({ client: authorId, photographer: resolvedId });
        const updated = !!testimonial;
        if (testimonial) {
            testimonial.content = testimonialContent;
            testimonial.rating = stars;
            if (bookingId) testimonial.booking = bookingId;
            await testimonial.save();
        } else {
            testimonial = await Testimonial.create({
                client: authorId,
                photographer: resolvedId,
                booking: bookingId || null,
                content: testimonialContent,
                rating: stars,
                isApproved: !wantsModeration,
                approvedAt: wantsModeration ? null : new Date(),
            });
        }

        await recomputePhotographerRating(resolvedId);
        const populated = await Testimonial.findById(testimonial._id).populate("client", "firstName lastName fullName avatar");

        return res.status(updated ? 200 : 201).json({
            success: true,
            updated,
            message: updated
                ? "Your review was updated."
                : (testimonial.isApproved ? "Thanks! Your review is now on the profile." : "Thanks! Your review will appear once it's approved."),
            data: populated,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Submit testimonial failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Approved Testimonials for Photographer (FR-12)
// ------------------------------------------------------------
exports.getPhotographerTestimonials = async (req, res) => {
    try {
        const { photographerId } = req.params;
        const { resolvePhotographerUserId } = require("../utils/helpers");
        const resolvedId = await resolvePhotographerUserId(photographerId);
        if (!resolvedId) return res.status(404).json({ success: false, message: "Photographer not found." });

        const testimonials = await Testimonial.find({ photographer: resolvedId, isApproved: true })
            .populate("client", "firstName lastName fullName avatar")
            .sort({ createdAt: -1 });

        return res.status(200).json({ success: true, count: testimonials.length, data: testimonials });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch testimonials failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Moderation: Approve / Reject Testimonial (Admin or Photographer) FR-12
// ------------------------------------------------------------
exports.toggleApproveTestimonial = async (req, res) => {
    try {
        const { id } = req.params;
        const { isApproved } = req.body;

        const testimonial = await Testimonial.findByIdAndUpdate(
            id,
            { isApproved: isApproved !== undefined ? isApproved : true },
            { new: true }
        );

        if (!testimonial) {
            return res.status(404).json({ success: false, message: "Testimonial not found." });
        }
        // Hiding or re-publishing a review changes the photographer's rating.
        await recomputePhotographerRating(testimonial.photographer);

        if (req.user && (req.user.role === "admin" || req.user.role === "ADMIN")) {
            await logAdminAction({
                action: testimonial.isApproved ? "ADMIN_APPROVE_TESTIMONIAL" : "ADMIN_UNAPPROVE_TESTIMONIAL",
                entityId: testimonial._id,
                entityModel: "Testimonial",
                actorId: req.user._id || req.user.id,
                changes: { isApproved: testimonial.isApproved },
            });
        }

        return res.status(200).json({
            success: true,
            message: `Testimonial ${testimonial.isApproved ? 'approved' : 'unapproved'}.`,
            data: testimonial,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Testimonial moderation failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Approved Testimonials (FR-12 Public Landing)
// ------------------------------------------------------------
exports.getApprovedTestimonials = async (req, res) => {
    try {
        const testimonials = await Testimonial.find({ isApproved: true })
            .populate("client", "firstName lastName fullName avatar")
            .populate("photographer", "name businessName avatar")
            .sort({ createdAt: -1 })
            .limit(10);
        return res.status(200).json({ success: true, count: testimonials.length, data: testimonials });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch approved testimonials failed. " + error.message });
    }
};

