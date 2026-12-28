// ============================================================
// PixelMatch - Complaint Controller (FR-15)
// Dispute resolution, complaint submission, and admin workflow.
// ============================================================

const Complaint = require("../models/Complaint");
const User = require("../models/User");
const Notification = require("../models/Notification");
const { COMPLAINT_STATUS, NOTIFICATION_TYPES } = require("../utils/constants");
const { logAdminAction } = require("../utils/auditLogger");

// ------------------------------------------------------------
// Submit Complaint (FR-15)
// End Users and Photographers can submit complaints or report accounts
// ------------------------------------------------------------
exports.submitComplaint = async (req, res) => {
  try {
    const { targetUser, target, booking, bookingReference, category, subject, reason, description } = req.body;
    const reporterId = req.user.id;

    const finalSubject = subject || reason;
    if (!finalSubject || !description) {
      return res.status(400).json({
        success: false,
        message: "Subject/Reason and description are required.",
      });
    }

    const isValidObjectId = (val) =>
      typeof val === "string" && /^[0-9a-fA-F]{24}$/.test(val.trim());

    // Safely resolve target user
    let rawTarget = targetUser || target || null;
    let targetId = null;
    if (rawTarget && isValidObjectId(String(rawTarget))) {
      targetId = String(rawTarget).trim();
    }

    // Safely resolve booking and bookingReference
    let validBookingId = null;
    let refString = bookingReference ? String(bookingReference).trim() : null;

    if (booking) {
      const trimmedBooking = String(booking).trim();
      if (isValidObjectId(trimmedBooking)) {
        validBookingId = trimmedBooking;
        if (!refString) refString = trimmedBooking;
      } else {
        // Not a 24-char ObjectId (e.g. short ID "455554" or custom ticket)
        if (!refString) refString = trimmedBooking;

        // Try to locate a booking whose _id ends with this reference
        try {
          const Booking = require("../models/Booking");
          const hexOnly = trimmedBooking.replace(/[^0-9a-fA-F]/g, "");
          if (hexOnly.length >= 4) {
            const matched = await Booking.findOne({
              $expr: {
                $regexMatch: {
                  input: { $toString: "$_id" },
                  regex: hexOnly + "$",
                  options: "i",
                },
              },
            }).select("_id");
            if (matched) {
              validBookingId = matched._id;
            }
          }
        } catch (_) {
          // Fall back gracefully to storing reference string
        }
      }
    }

    const rawEvidence = req.body.evidence || [];
    const normalizedEvidence = [];
    if (Array.isArray(rawEvidence)) {
      for (const item of rawEvidence) {
        if (typeof item === "string") {
          normalizedEvidence.push({ url: item });
        } else if (item && item.url) {
          normalizedEvidence.push({
            url: item.url,
            publicId: item.publicId || "",
            fileName: item.fileName || "",
            fileSize: item.fileSize || 0,
          });
        }
      }
    }

    const complaint = await Complaint.create({
      reporter: reporterId,
      submittedBy: reporterId,
      targetUser: targetId,
      target: targetId,
      booking: validBookingId,
      bookingReference: refString,
      category: category || "SERVICE_QUALITY",
      subject: finalSubject,
      reason: finalSubject,
      description,
      evidence: normalizedEvidence,
      status: COMPLAINT_STATUS.OPEN,
    });

    // Populate for response
    if (complaint.targetUser || complaint.booking) {
      await complaint.populate([
        { path: "targetUser", select: "firstName lastName email avatar role" },
        { path: "booking", select: "eventType eventDate status location agreedPrice" },
      ]);
    }

    return res.status(201).json({
      success: true,
      message: "Complaint ticket created successfully.",
      data: complaint,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Submit complaint failed. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Get User Complaints (FR-15)
// ------------------------------------------------------------
exports.getUserComplaints = async (req, res) => {
  try {
    const userId = req.user.id;
    const complaints = await Complaint.find({
      $or: [{ reporter: userId }, { submittedBy: userId }],
    })
      .populate("targetUser target", "firstName lastName email avatar role")
      .populate("booking", "eventType eventDate status totalAmount agreedPrice location")
      .populate("resolvedBy", "firstName lastName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: complaints.length,
      data: complaints,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Fetch user complaints failed. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Admin: Get All Complaints (FR-15 & FR-16)
// ------------------------------------------------------------
exports.getAllComplaints = async (req, res) => {
  try {
    const { status, category } = req.query;
    const query = {};
    if (status) query.status = status;
    if (category) query.category = category;

    const complaints = await Complaint.find(query)
      .populate("reporter submittedBy", "firstName lastName email avatar role")
      .populate("targetUser target", "firstName lastName email avatar role isBlocked isSuspended")
      .populate("booking", "title eventDate status totalAmount")
      .populate("resolvedBy", "firstName lastName")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: complaints.length,
      data: complaints,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Fetch admin complaints failed. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Admin: Resolve Complaint Ticket (FR-15)
// Business Rule: Every complaint shall be reviewed by Admin before taking action against user
// ------------------------------------------------------------
exports.resolveComplaint = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, resolutionNotes, resolution, adminNotes, adminActionTaken, reviewId } = req.body;

    const validStatuses = Object.values(COMPLAINT_STATUS);
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status value." });
    }

    const complaint = await Complaint.findById(id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint ticket not found." });
    }

    const finalNotes = resolutionNotes || resolution || complaint.resolutionNotes;
    const newStatus = status || COMPLAINT_STATUS.RESOLVED;

    complaint.status = newStatus;
    complaint.resolutionNotes = finalNotes;
    complaint.resolution = finalNotes;
    complaint.adminNotes = adminNotes || complaint.adminNotes;
    complaint.resolvedBy = req.user.id;
    complaint.resolvedAt = new Date();

    if (adminActionTaken) {
      complaint.adminActionTaken = adminActionTaken;

      const targetUserId = complaint.targetUser || complaint.target;

      // 1. Warn user
      if (adminActionTaken === "ACCOUNT_WARNED" && targetUserId) {
        await Notification.create({
          recipient: targetUserId,
          sender: req.user.id,
          type: NOTIFICATION_TYPES.COMPLAINT_STATUS_UPDATE,
          title: "Formal Account Warning",
          body: `Following administrative review of complaint ${complaint.ticketId}, you have been issued an official warning regarding platform conduct.`,
        }).catch((err) => console.log("Notification notice:", err.message));
      }

      // 2. Suspend user
      if (adminActionTaken === "ACCOUNT_SUSPENDED" && targetUserId) {
        await User.findByIdAndUpdate(targetUserId, {
          isSuspended: true,
          suspensionReason: finalNotes || `Suspended following complaint ${complaint.ticketId}`,
          $unset: { refreshToken: 1 },
        });

        await Notification.create({
          recipient: targetUserId,
          sender: req.user.id,
          type: NOTIFICATION_TYPES.COMPLAINT_STATUS_UPDATE,
          title: "Account Suspended",
          body: `Following review of complaint ticket ${complaint.ticketId}, your account has been suspended.`,
        }).catch((err) => console.log("Notification notice:", err.message));
      }

      // 3. Block user
      if (adminActionTaken === "ACCOUNT_BLOCKED" && targetUserId) {
        await User.findByIdAndUpdate(targetUserId, {
          isBlocked: true,
          $unset: { refreshToken: 1 },
        });

        await Notification.create({
          recipient: targetUserId,
          sender: req.user.id,
          type: NOTIFICATION_TYPES.COMPLAINT_STATUS_UPDATE,
          title: "Account Moderation Notice",
          body: `Following administrative review of ticket ${complaint.ticketId}, your account has been blocked.`,
        }).catch((err) => console.log("Notification notice:", err.message));
      }

      // 4. Remove offending review
      if (adminActionTaken === "REMOVE_REVIEW" && (reviewId || complaint.booking)) {
        const Review = require("../models/Review");
        const PhotographerProfile = require("../models/PhotographerProfile");
        const targetRev = reviewId
          ? await Review.findById(reviewId)
          : await Review.findOne({ booking: complaint.booking });

        if (targetRev) {
          const revTarget = targetRev.target;
          await targetRev.deleteOne();

          // Recalculate target profile rating
          const remainingReviews = await Review.find({ target: revTarget });
          const totalRating = remainingReviews.reduce((sum, r) => sum + r.rating, 0);
          const avgRating = remainingReviews.length > 0
            ? Number((totalRating / remainingReviews.length).toFixed(1))
            : 0;

          await PhotographerProfile.findOneAndUpdate(
            { user: revTarget },
            { averageRating: avgRating, totalReviews: remainingReviews.length }
          );
        }
      }
    }

    await complaint.save();

    // Notify reporter of ticket resolution
    const reporterUserId = complaint.reporter || complaint.submittedBy;
    if (reporterUserId) {
      await Notification.create({
        recipient: reporterUserId,
        sender: req.user.id,
        type: NOTIFICATION_TYPES.COMPLAINT_STATUS_UPDATE,
        title: `Complaint Ticket ${complaint.ticketId} Updated`,
        body: `Your complaint status has been set to '${newStatus}'. Resolution notes: ${finalNotes || 'None'}`,
        data: { link: `/complaints` },
      }).catch((err) => console.log("Notification notice:", err.message));
    }

    await logAdminAction({
      action: "ADMIN_RESOLVE_COMPLAINT",
      entityId: complaint._id,
      entityModel: "Complaint",
      actorId: req.user._id || req.user.id,
      changes: { status: newStatus, resolutionNotes: finalNotes, adminActionTaken },
    });

    return res.status(200).json({
      success: true,
      message: `Complaint ticket updated to '${newStatus}'.`,
      data: complaint,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Resolve complaint failed. " + error.message,
    });
  }
};
