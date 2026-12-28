// ============================================================
// PixelMatch - Admin Controller (FR-13, FR-15, FR-16)
// Platform metrics, user moderation, photographer verification,
// and system-wide analytics and reports.
// ============================================================

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const Complaint = require("../models/Complaint");
const Review = require("../models/Review");
const Notification = require("../models/Notification");
const { ROLES, PAYMENT_STATUS, COMPLAINT_STATUS, BOOKING_STATUS, NOTIFICATION_TYPES } = require("../utils/constants");
const { logAdminAction } = require("../utils/auditLogger");

// ------------------------------------------------------------
// Admin Dashboard Stats (FR-13)
// ------------------------------------------------------------
exports.getDashboardStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalClients = await User.countDocuments({ role: ROLES.CLIENT });
    const totalPhotographers = await User.countDocuments({ role: ROLES.PHOTOGRAPHER });
    const totalBookings = await Booking.countDocuments();
    
    // Count open or pending complaints
    const pendingComplaints = await Complaint.countDocuments({
      status: { $in: [COMPLAINT_STATUS.OPEN, COMPLAINT_STATUS.PENDING, COMPLAINT_STATUS.UNDER_REVIEW, "open", "pending", "under_review"] },
    });
    
    const unverifiedPhotographers = await PhotographerProfile.countDocuments({ verificationStatus: "PENDING" });

    // Calculate total revenue from released payments
    const releasedPayments = await Payment.find({
      status: { $in: [PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.PAID, "released", "paid"] },
    });
    const totalRevenue = releasedPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    return res.status(200).json({
      success: true,
      data: {
        totalUsers,
        totalClients,
        totalPhotographers,
        totalBookings,
        pendingComplaints,
        unverifiedPhotographers,
        totalRevenue,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Dashboard analytics failed. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Admin Detailed Analytics & Reports (FR-16)
// ------------------------------------------------------------
exports.getAnalyticsReport = async (req, res) => {
  try {
    // 1. User breakdown
    const totalUsers = await User.countDocuments();
    const clientsCount = await User.countDocuments({ role: ROLES.CLIENT });
    const photographersCount = await User.countDocuments({ role: ROLES.PHOTOGRAPHER });
    const blockedUsersCount = await User.countDocuments({ isBlocked: true });

    const ThirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const newUsersLast30Days = await User.countDocuments({ createdAt: { $gte: ThirtyDaysAgo } });

    // 2. Booking breakdown
    const totalBookings = await Booking.countDocuments();
    const pendingBookings = await Booking.countDocuments({ status: BOOKING_STATUS.PENDING || "pending" });
    const acceptedBookings = await Booking.countDocuments({ status: BOOKING_STATUS.ACCEPTED || "accepted" });
    const completedBookings = await Booking.countDocuments({ status: BOOKING_STATUS.COMPLETED || "completed" });
    const cancelledBookings = await Booking.countDocuments({ status: BOOKING_STATUS.CANCELLED || "cancelled" });

    const completionRate = totalBookings > 0
      ? Math.round((completedBookings / totalBookings) * 100)
      : 0;

    // Revenue calculation
    const allPayments = await Payment.find();
    const totalRevenue = allPayments
      .filter((p) => [PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.PAID, "released", "paid"].includes(p.status))
      .reduce((sum, p) => sum + (p.amount || 0), 0);

    const escrowRevenue = allPayments
      .filter((p) => [PAYMENT_STATUS.HELD_IN_ESCROW, "held_in_escrow"].includes(p.status))
      .reduce((sum, p) => sum + (p.amount || 0), 0);

    // 3. Photographer Performance & Ratings
    const totalPhotographerProfiles = await PhotographerProfile.countDocuments();
    const verifiedProfilesCount = await PhotographerProfile.countDocuments({ verificationStatus: "VERIFIED" });
    
    // Average platform rating
    const ratingAggregate = await Review.aggregate([
      { $group: { _id: null, avgRating: { $avg: "$rating" }, totalReviews: { $sum: 1 } } },
    ]);
    const averageRating = ratingAggregate.length > 0 ? Number(ratingAggregate[0].avgRating.toFixed(2)) : 5.0;
    const totalReviews = ratingAggregate.length > 0 ? ratingAggregate[0].totalReviews : 0;

    // Top photographers
    const topPhotographers = await PhotographerProfile.find({ verificationStatus: "VERIFIED" })
      .populate("user", "firstName lastName email avatar rating")
      .sort({ rating: -1, completedJobs: -1 })
      .limit(5)
      .lean();

    // 4. Complaint Analytics
    const totalComplaints = await Complaint.countDocuments();
    const openComplaints = await Complaint.countDocuments({ status: { $in: ["open", "pending", COMPLAINT_STATUS.OPEN] } });
    const underReviewComplaints = await Complaint.countDocuments({ status: { $in: ["under_review", COMPLAINT_STATUS.UNDER_REVIEW] } });
    const resolvedComplaints = await Complaint.countDocuments({ status: { $in: ["resolved", COMPLAINT_STATUS.RESOLVED] } });
    const dismissedComplaints = await Complaint.countDocuments({ status: { $in: ["dismissed", COMPLAINT_STATUS.DISMISSED] } });

    // Category breakdown
    const complaintsByCategory = await Complaint.aggregate([
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]);

    // 5. Monthly Revenue Trend (Last 6 Months)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    sixMonthsAgo.setDate(1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const monthlyPayments = await Payment.aggregate([
      {
        $match: {
          createdAt: { $gte: sixMonthsAgo },
          status: { $in: [PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.PAID, "released", "paid"] },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: "$createdAt" },
            month: { $month: "$createdAt" },
          },
          revenue: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);

    return res.status(200).json({
      success: true,
      data: {
        users: {
          totalUsers,
          clientsCount,
          photographersCount,
          blockedUsersCount,
          newUsersLast30Days,
        },
        bookings: {
          totalBookings,
          pendingBookings,
          acceptedBookings,
          completedBookings,
          cancelledBookings,
          completionRate,
        },
        financials: {
          totalRevenue,
          escrowRevenue,
        },
        photographers: {
          totalPhotographers: totalPhotographerProfiles,
          verifiedPhotographers: verifiedProfilesCount,
          averageRating,
          totalReviews,
          topPhotographers,
        },
        complaints: {
          totalComplaints,
          openComplaints,
          underReviewComplaints,
          resolvedComplaints,
          dismissedComplaints,
          byCategory: complaintsByCategory,
        },
        monthlyPayments,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Analytics report generation failed. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Admin User Listing & Filtering (FR-13)
// ------------------------------------------------------------
exports.getAllUsers = async (req, res) => {
  try {
    const { role, isBlocked, search } = req.query;
    let query = {};
    if (role) query.role = role;
    if (isBlocked !== undefined) query.isBlocked = isBlocked === "true";
    if (search && search.trim()) {
      const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [{ email: rx }, { firstName: rx }, { lastName: rx }, { fullName: rx }, { phone: rx }];
    }

    const users = await User.find(query).select("-password").sort({ createdAt: -1 });

    return res.status(200).json({ success: true, count: users.length, data: users });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Fetch users failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Admin User Management — full CRUD over the users collection
// ------------------------------------------------------------

// Fields an admin may never write directly. `password` is allowed but goes
// through doc.save() so the pre-save hook hashes it.
const USER_PROTECTED_FIELDS = new Set(["_id", "__v", "id", "createdAt", "updatedAt", "refreshToken", "isSeedAccount"]);

// Keep only real schema fields (top-level) that aren't protected; empty password is ignored
const pickEditableUserFields = (body = {}) => {
  const editable = {};
  for (const [key, value] of Object.entries(body)) {
    if (USER_PROTECTED_FIELDS.has(key)) continue;
    if (!User.schema.path(key)) continue;
    if (key === "password" && !value) continue;
    editable[key] = value;
  }
  return editable;
};

const sendUserError = (res, error, fallback) => {
  if (error.code === 11000) {
    return res.status(409).json({ success: false, message: "A user with that email already exists." });
  }
  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ success: false, message: error.message });
  }
  return res.status(500).json({ success: false, message: `${fallback} ${error.message}` });
};

exports.getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.userId)
      .populate("photographerProfile", "verificationStatus categories basePrice location");
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    return res.status(200).json({ success: true, data: user });
  } catch (error) {
    return sendUserError(res, error, "Fetch user failed.");
  }
};

exports.createUser = async (req, res) => {
  try {
    const fields = pickEditableUserFields(req.body);
    if (!fields.email || !fields.password || !fields.role) {
      return res.status(400).json({ success: false, message: "email, password and role are required." });
    }
    const user = await User.create({ isEmailVerified: true, ...fields });
    await logAdminAction({
      action: "ADMIN_CREATE_USER",
      entityId: user._id,
      entityModel: "User",
      actorId: req.user._id || req.user.id,
      changes: { email: user.email, role: user.role, fullName: user.fullName },
    });
    return res.status(201).json({ success: true, message: "User created.", data: user });
  } catch (error) {
    return sendUserError(res, error, "Create user failed.");
  }
};

exports.updateUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ success: false, message: "User not found." });

    const fields = pickEditableUserFields(req.body);
    const isSelf = user._id.equals(req.user._id);
    if (isSelf && (fields.role && fields.role !== ROLES.ADMIN
        || fields.isBlocked === true || fields.isSuspended === true || fields.isActive === false)) {
      return res.status(400).json({ success: false, message: "You cannot demote, block or deactivate your own admin account." });
    }

    user.set(fields);
    // Changing the password or locking the account kills existing sessions
    if (fields.password || fields.isBlocked === true || fields.isSuspended === true || fields.isActive === false) {
      user.refreshToken = undefined;
    }
    await user.save();
    await logAdminAction({
      action: "ADMIN_UPDATE_USER",
      entityId: user._id,
      entityModel: "User",
      actorId: req.user._id || req.user.id,
      changes: fields,
    });

    return res.status(200).json({ success: true, message: "User updated.", data: user });
  } catch (error) {
    return sendUserError(res, error, "Update user failed.");
  }
};

exports.forceLogoutUser = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.userId, { $unset: { refreshToken: 1 } });
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    await logAdminAction({
      action: "ADMIN_FORCE_LOGOUT_USER",
      entityId: user._id,
      entityModel: "User",
      actorId: req.user._id || req.user.id,
    });
    return res.status(200).json({ success: true, message: "User sessions revoked." });
  } catch (error) {
    return sendUserError(res, error, "Force logout failed.");
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    if (user._id.equals(req.user._id)) {
      return res.status(400).json({ success: false, message: "You cannot delete your own admin account." });
    }

    await PhotographerProfile.deleteMany({ user: user._id });
    await User.updateMany({}, { $pull: { followers: user._id, following: user._id } });
    await user.deleteOne();
    await logAdminAction({
      action: "ADMIN_DELETE_USER",
      entityId: user._id,
      entityModel: "User",
      actorId: req.user._id || req.user.id,
      changes: { email: user.email, role: user.role },
    });

    return res.status(200).json({ success: true, message: "User deleted." });
  } catch (error) {
    return sendUserError(res, error, "Delete user failed.");
  }
};

// ------------------------------------------------------------
// Block / Unblock User (FR-13 & FR-15)
// ------------------------------------------------------------
exports.toggleUserBlock = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    user.isBlocked = !user.isBlocked;
    await user.save();
    await logAdminAction({
      action: user.isBlocked ? "ADMIN_BLOCK_USER" : "ADMIN_UNBLOCK_USER",
      entityId: user._id,
      entityModel: "User",
      actorId: req.user._id || req.user.id,
      changes: { isBlocked: user.isBlocked },
    });

    return res.status(200).json({
      success: true,
      message: `User account ${user.isBlocked ? 'blocked' : 'unblocked'}.`,
      isBlocked: user.isBlocked,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Toggle block failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Verify Photographer Profile Badge (FR-13)
// ------------------------------------------------------------
// ------------------------------------------------------------
// List Photographer Profiles for Verification (FR-13)
// ------------------------------------------------------------
exports.getPhotographerProfiles = async (req, res) => {
  try {
    const { status } = req.query; // PENDING | VERIFIED | REJECTED
    const query = {};
    if (status && ["PENDING", "VERIFIED", "REJECTED"].includes(status.toUpperCase())) {
      query.verificationStatus = status.toUpperCase();
    }

    const profiles = await PhotographerProfile.find(query)
      .populate("user", "firstName lastName fullName email phone avatar isActive createdAt")
      .sort({ createdAt: -1 });

    return res.status(200).json({ success: true, count: profiles.length, data: profiles });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Fetch photographer profiles failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Get Single Photographer Profile for Verification Review (FR-13)
// ------------------------------------------------------------
exports.getPhotographerProfileDetail = async (req, res) => {
  try {
    const { photographerProfileId } = req.params;
    const profile = await PhotographerProfile.findById(photographerProfileId)
      .populate("user", "firstName lastName fullName email phone avatar isActive createdAt");

    if (!profile) {
      return res.status(404).json({ success: false, message: "Photographer profile not found." });
    }

    return res.status(200).json({ success: true, data: profile });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Fetch photographer profile failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Verify / Approve / Reject Photographer Profile (FR-13)
// ------------------------------------------------------------
exports.verifyPhotographer = async (req, res) => {
  try {
    const { photographerProfileId } = req.params;
    const { status, note } = req.body;

    const normalizedStatus = (status || "").toString().toUpperCase();
    if (!["VERIFIED", "REJECTED", "PENDING"].includes(normalizedStatus)) {
      return res.status(400).json({ success: false, message: "status must be VERIFIED, REJECTED, or PENDING." });
    }

    const profile = await PhotographerProfile.findByIdAndUpdate(
      photographerProfileId,
      { verificationStatus: normalizedStatus, verificationNote: note || "" },
      { new: true }
    ).populate("user", "firstName lastName email");

    if (!profile) {
      return res.status(404).json({ success: false, message: "Photographer profile not found." });
    }

    if (profile.user) {
      await Notification.create({
        recipient: profile.user._id,
        sender: req.user.id,
        type: normalizedStatus === "VERIFIED" ? NOTIFICATION_TYPES.PHOTOGRAPHER_VERIFIED : NOTIFICATION_TYPES.PHOTOGRAPHER_REJECTED,
        title: normalizedStatus === "VERIFIED" ? "Profile Approved" : "Profile Verification Update",
        body: normalizedStatus === "VERIFIED"
          ? "Your photographer profile has been approved and is now visible in search results."
          : `Your photographer profile was not approved.${note ? " Reason: " + note : ""}`,
      }).catch((err) => console.log("Notification notice:", err.message));
    }

    await logAdminAction({
      action: `ADMIN_VERIFY_PHOTOGRAPHER_${normalizedStatus}`,
      entityId: profile._id,
      entityModel: "PhotographerProfile",
      actorId: req.user._id || req.user.id,
      changes: { verificationStatus: normalizedStatus, note: note || "" },
    });

    return res.status(200).json({
      success: true,
      message: `Photographer verification status set to ${normalizedStatus}.`,
      data: profile,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Verify photographer failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Admin List All Bookings (FR-17)
// ------------------------------------------------------------
exports.getAllBookings = async (req, res) => {
  try {
    const { status, search, startDate, endDate, page = 1, limit = 50 } = req.query;
    const filter = {};

    if (status && status !== "ALL") {
      filter.status = status.toLowerCase();
    }

    if (startDate || endDate) {
      filter.eventDate = {};
      if (startDate) filter.eventDate.$gte = new Date(startDate);
      if (endDate) filter.eventDate.$lte = new Date(endDate);
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);

    const [rawBookings, total] = await Promise.all([
      Booking.find(filter)
        .populate("client", "firstName lastName fullName email avatar phone")
        .populate("contractor", "firstName lastName fullName email avatar phone")
        .populate("freelancers", "firstName lastName fullName email avatar phone")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit, 10))
        .lean(),
      Booking.countDocuments(filter),
    ]);

    const bookings = rawBookings.map((b) => ({
      ...b,
      assignedFreelancers: Array.isArray(b.freelancers)
        ? b.freelancers.map((f) => ({
            freelancer: f,
            role: "Freelancer",
            status: "accepted",
          }))
        : [],
    }));

    return res.status(200).json({
      success: true,
      data: bookings,
      meta: {
        total,
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        pages: Math.ceil(total / parseInt(limit, 10)),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Fetch bookings failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Admin Update Booking Status (FR-17)
// ------------------------------------------------------------
exports.updateBookingStatusByAdmin = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { status, note } = req.body;

    const validStatuses = ["pending", "accepted", "confirmed", "in_progress", "completed", "cancelled", "rejected", "disputed"];
    if (!status || !validStatuses.includes(status.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
      });
    }

    const booking = await Booking.findByIdAndUpdate(
      bookingId,
      { status: status.toLowerCase(), ...(note ? { cancellationReason: note } : {}) },
      { new: true }
    )
      .populate("client", "firstName lastName fullName email")
      .populate("contractor", "firstName lastName fullName email");

    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    await logAdminAction({
      action: "ADMIN_UPDATE_BOOKING_STATUS",
      entityId: booking._id,
      entityModel: "Booking",
      actorId: req.user._id || req.user.id,
      changes: { status: status.toLowerCase(), note: note || null },
    });

    return res.status(200).json({
      success: true,
      message: `Booking status updated to ${status}.`,
      data: booking,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Update booking status failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Admin Payment Listing & Proof Verification (Order Item 6, T8.6)
// ------------------------------------------------------------
exports.getAllPayments = async (req, res) => {
  try {
    const { status, bookingId } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (bookingId) filter.booking = bookingId;

    const Payment = require("../models/Payment");
    const [payments, aggregateStats] = await Promise.all([
      Payment.find(filter)
        .sort({ createdAt: -1 })
        .populate("payer", "fullName email avatar phone")
        .populate("payee", "fullName email avatar phone")
        .populate("booking", "eventType eventDate location agreedPrice status"),
      Payment.aggregate([
        {
          $group: {
            _id: null,
            totalVolume: { $sum: "$amount" },
            heldInEscrow: {
              $sum: {
                $cond: [{ $eq: ["$status", "held_in_escrow"] }, "$amount", 0],
              },
            },
            releasedVolume: {
              $sum: {
                $cond: [{ $eq: ["$status", "released"] }, "$amount", 0],
              },
            },
            refundedVolume: {
              $sum: {
                $cond: [{ $eq: ["$status", "refunded"] }, "$amount", 0],
              },
            },
            pendingProofCount: {
              $sum: {
                $cond: [{ $eq: ["$status", "processing"] }, 1, 0],
              },
            },
          },
        },
      ]),
    ]);

    const totals = aggregateStats[0] || {
      totalVolume: 0,
      heldInEscrow: 0,
      releasedVolume: 0,
      refundedVolume: 0,
      pendingProofCount: 0,
    };

    return res.status(200).json({
      success: true,
      count: payments.length,
      totals,
      metrics: totals,
      data: payments,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch admin payments: " + error.message });
  }
};

// ------------------------------------------------------------
// GET /admin/ai-monitor (FR-17, T6.4)
// ------------------------------------------------------------
exports.getAiMonitor = async (req, res) => {
  try {
    const aiService = require("../services/aiService");
    const data = await aiService.getAdminMonitorData();
    return res.status(200).json({
      success: true,
      message: "AI monitor statistics retrieved successfully.",
      data,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to retrieve AI monitor stats: " + error.message });
  }
};

// ------------------------------------------------------------
// Suspend / Unsuspend User (FR-13, FR-15, T10.4)
// ------------------------------------------------------------
exports.toggleUserSuspend = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isSuspended, reason } = req.body;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    if (user._id.equals(req.user._id)) {
      return res.status(400).json({ success: false, message: "You cannot suspend your own admin account." });
    }

    const nextSuspended = isSuspended !== undefined ? Boolean(isSuspended) : !user.isSuspended;
    user.isSuspended = nextSuspended;
    user.suspensionReason = nextSuspended ? (reason || "Administrative suspension") : null;
    if (nextSuspended) {
      user.refreshToken = undefined;
    }
    await user.save();

    await logAdminAction({
      action: nextSuspended ? "ADMIN_SUSPEND_USER" : "ADMIN_UNSUSPEND_USER",
      entityId: user._id,
      entityModel: "User",
      actorId: req.user._id || req.user.id,
      changes: { isSuspended: user.isSuspended, suspensionReason: user.suspensionReason },
    });

    return res.status(200).json({
      success: true,
      message: `User account ${user.isSuspended ? "suspended" : "unsuspended"}.`,
      data: {
        userId: user._id,
        isSuspended: user.isSuspended,
        suspensionReason: user.suspensionReason,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Toggle suspension failed. " + error.message });
  }
};

// ------------------------------------------------------------
// Export Analytics CSV (FR-16, T10.3)
// ------------------------------------------------------------
exports.exportAnalyticsCsv = async (req, res) => {
  try {
    const { type = "summary" } = req.query;

    let csvContent = "";
    if (type === "users") {
      const users = await User.find().select("fullName email role isEmailVerified isBlocked isSuspended createdAt");
      csvContent = "User ID,Full Name,Email,Role,Email Verified,Blocked,Suspended,Created At\n";
      for (const u of users) {
        csvContent += `"${u._id}","${(u.fullName || '').replace(/"/g, '""')}","${u.email}","${u.role}",${u.isEmailVerified},${u.isBlocked || false},${u.isSuspended || false},"${new Date(u.createdAt).toISOString()}"\n`;
      }
    } else if (type === "bookings") {
      const bookings = await Booking.find().populate("client", "fullName email").populate("contractor", "fullName email");
      csvContent = "Booking ID,Event Type,Date,Status,Total Amount,Client,Contractor,Created At\n";
      for (const b of bookings) {
        csvContent += `"${b._id}","${b.eventType || ''}","${b.eventDate ? new Date(b.eventDate).toISOString().split('T')[0] : ''}","${b.status}",${b.agreedPrice || b.totalAmount || 0},"${b.client?.fullName || ''}","${b.contractor?.fullName || ''}","${new Date(b.createdAt).toISOString()}"\n`;
      }
    } else if (type === "revenue") {
      const Payment = require("../models/Payment");
      const payments = await Payment.find().populate("payer", "fullName email").populate("payee", "fullName email");
      csvContent = "Payment ID,Booking ID,Amount,Currency,Status,Payment Type,Payer,Payee,Created At\n";
      for (const p of payments) {
        csvContent += `"${p._id}","${p.booking || ''}",${p.amount || 0},"${p.currency || 'PKR'}","${p.status}","${p.paymentType || ''}","${p.payer?.fullName || ''}","${p.payee?.fullName || ''}","${new Date(p.createdAt).toISOString()}"\n`;
      }
    } else {
      // Summary CSV
      const totalUsers = await User.countDocuments();
      const clientCount = await User.countDocuments({ role: "client" });
      const photoCount = await User.countDocuments({ role: "photographer" });
      const totalBookings = await Booking.countDocuments();
      const completedBookings = await Booking.countDocuments({ status: "completed" });
      const Payment = require("../models/Payment");
      const payments = await Payment.find();
      const totalRevenue = payments
        .filter((p) => ["paid", "released"].includes(String(p.status).toLowerCase()))
        .reduce((sum, p) => sum + (p.amount || 0), 0);
      const totalComplaints = await Complaint.countDocuments();

      csvContent = "Metric,Value\n";
      csvContent += `"Total Users",${totalUsers}\n`;
      csvContent += `"Total Clients",${clientCount}\n`;
      csvContent += `"Total Photographers",${photoCount}\n`;
      csvContent += `"Total Bookings",${totalBookings}\n`;
      csvContent += `"Completed Bookings",${completedBookings}\n`;
      csvContent += `"Gross Revenue",${totalRevenue}\n`;
      csvContent += `"Total Complaints",${totalComplaints}\n`;
    }

    await logAdminAction({
      action: "ADMIN_EXPORT_ANALYTICS_CSV",
      entityId: req.user._id || req.user.id,
      entityModel: "User",
      actorId: req.user._id || req.user.id,
      changes: { exportType: type },
    });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="pixelmatch_${type}_export_${Date.now()}.csv"`);
    return res.status(200).send(csvContent);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Export analytics CSV failed. " + error.message });
  }
};


