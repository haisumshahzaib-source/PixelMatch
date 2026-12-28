// ============================================================
// PixelMatch - Chat Membership Helper (FR-7)
// Determines a user's role on a specific booking directly from
// booking.client, booking.contractor, and booking.freelancers.
// NEVER uses User.role or User.activeRole.
// ============================================================

const Booking = require("../models/Booking");

/**
 * Returns membership details for a user on a given booking.
 * @param {string|ObjectId} userId 
 * @param {string|ObjectId} bookingId 
 * @returns {Promise<{ membership: 'client'|'contractor'|'freelancer'|null, booking: Object|null }>}
 */
async function getBookingMembership(userId, bookingId) {
  if (!userId || !bookingId) {
    return { membership: null, booking: null };
  }

  const booking = await Booking.findById(bookingId).lean();
  if (!booking) {
    return { membership: null, booking: null };
  }

  const uid = userId.toString();
  let membership = null;

  if (booking.client && booking.client.toString() === uid) {
    membership = "client";
  } else if (booking.contractor && booking.contractor.toString() === uid) {
    membership = "contractor";
  } else if (
    Array.isArray(booking.freelancers) &&
    booking.freelancers.some((f) => f && f.toString() === uid)
  ) {
    membership = "freelancer";
  }

  return { membership, booking };
}

/**
 * Checks if a membership has access to a specific channelType ('CLIENT' | 'TEAM').
 * CLIENT channel: client + contractor
 * TEAM channel: contractor + freelancer(s) (only if at least one freelancer is assigned)
 * @param {'client'|'contractor'|'freelancer'|null} membership 
 * @param {'CLIENT'|'TEAM'} channelType 
 * @param {Object} [booking]
 * @returns {boolean}
 */
function canAccessChannel(membership, channelType, booking = null) {
  if (!membership) return false;

  // DEC-09: Chat Activation Lifecycle
  // CLIENT channel: opens at Accepted status (and subsequent active/confirmed/completed/cancelled states). Rejected at Pending.
  // TEAM channel: activates only when booking reaches Confirmed status (and subsequent completed states), and freelancers assigned.
  if (booking && booking.status) {
    const status = String(booking.status).toLowerCase();
    if (channelType === "CLIENT") {
      const allowedClientStatuses = [
        "accepted",
        "team_forming",
        "teamforming",
        "confirmed",
        "active",
        "in_progress",
        "delivered",
        "completed",
        "cancelled",
      ];
      if (!allowedClientStatuses.includes(status)) {
        return false; // Rejected at 'pending' or other premature statuses
      }
    } else if (channelType === "TEAM") {
      const allowedTeamStatuses = [
        "confirmed",
        "active",
        "in_progress",
        "delivered",
        "completed",
      ];
      if (!allowedTeamStatuses.includes(status)) {
        return false; // Rejected before 'confirmed'
      }
    }
  }

  if (channelType === "CLIENT") {
    return membership === "client" || membership === "contractor";
  }
  if (channelType === "TEAM") {
    const isTeamMember = membership === "contractor" || membership === "freelancer";
    if (!isTeamMember) return false;
    // TEAM channel disabled until at least one freelancer is assigned/present in booking
    if (booking && (!Array.isArray(booking.freelancers) || booking.freelancers.length === 0)) {
      return false;
    }
    return true;
  }
  return false;
}

module.exports = {
  getBookingMembership,
  canAccessChannel,
};
