// ============================================================
// PixelMatch - Shared Constants (Backend)
// Mirror of frontend constants — single source of truth.
// ============================================================

const ROLES = {
  ADMIN:        "admin",
  CLIENT:       "client",
  PHOTOGRAPHER: "photographer",
};

// Dropdown options for a photographer's gear list. Mirrored by clients
// via GET /photographers/equipment-categories.
const EQUIPMENT_CATEGORIES = [
  "Camera Body",
  "Lens",
  "Lighting",
  "Drone",
  "Gimbal & Stabilizer",
  "Tripod & Support",
  "Audio",
  "Video",
  "Storage & Accessories",
  "Other",
];

const PHOTOGRAPHER_ROLES = {
  CONTRACTOR: "contractor",
  FREELANCER: "freelancer",
  BOTH:       "both",
};

const BOOKING_STATUS = {
  PENDING:      "pending",
  ACCEPTED:     "accepted",
  TEAM_FORMING: "team_forming",
  CONFIRMED:    "confirmed",
  IN_PROGRESS:  "in_progress",
  ACTIVE:       "active",
  DELIVERED:    "delivered",
  COMPLETED:    "completed",
  REJECTED:     "rejected",
  CANCELLED:    "cancelled",
};

const PAYMENT_STATUS = {
  UNPAID:         "unpaid",
  PARTIAL:        "partial",
  PAID:           "paid",
  REFUNDED:       "refunded",
  HELD_IN_ESCROW: "held_in_escrow",
  RELEASED:       "released",
};

const INVITATION_STATUS = {
  PENDING:  "pending",
  ACCEPTED: "accepted",
  REJECTED: "rejected",
};

const VERIFICATION_STATUS = {
  PENDING:  "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
};

const COMPLAINT_STATUS = {
  OPEN:         "open",
  UNDER_REVIEW: "under_review",
  PENDING:      "pending",
  RESOLVED:     "resolved",
  DISMISSED:    "dismissed",
};

const NOTIFICATION_TYPES = {
  BOOKING_REQUEST:         "booking_request",
  BOOKING_ACCEPTED:        "booking_accepted",
  BOOKING_REJECTED:        "booking_rejected",
  BOOKING_COMPLETED:       "booking_completed",
  BOOKING_CANCELLED:       "booking_cancelled",
  FREELANCER_INVITATION:   "freelancer_invitation",
  INVITATION_ACCEPTED:     "invitation_accepted",
  INVITATION_REJECTED:     "invitation_rejected",
  NEW_CHAT_MESSAGE:        "new_chat_message",
  NEW_FOLLOWER:            "new_follower",
  REVIEW_RECEIVED:         "review_received",
  PAYMENT_UPDATE:          "payment_update",
  PHOTOGRAPHER_VERIFIED:   "photographer_verified",
  PHOTOGRAPHER_REJECTED:   "photographer_rejected",
  COMPLAINT_STATUS_UPDATE: "complaint_status_update",
  MOODBOARD_SHARED:        "moodboard_shared",
  SYSTEM:                  "system",
  SECURITY_ALERT:          "security_alert",
  RESCHEDULE_REQUESTED:    "reschedule_requested",
  RESCHEDULE_ACCEPTED:     "reschedule_accepted",
  RESCHEDULE_REJECTED:     "reschedule_rejected",
};

// Server-side booking lifecycle. A status may be repeated for idempotent
// retries, but terminal states cannot be reopened.
const BOOKING_TRANSITIONS = {
  pending:      ["pending", "accepted", "rejected", "cancelled"],
  accepted:     ["accepted", "team_forming", "teamforming", "confirmed", "active", "in_progress", "completed", "cancelled"],
  team_forming: ["team_forming", "teamforming", "confirmed", "cancelled"],
  teamforming:  ["team_forming", "teamforming", "confirmed", "cancelled"],
  confirmed:    ["confirmed", "in_progress", "active", "delivered", "completed", "cancelled"],
  in_progress:  ["in_progress", "active", "delivered", "completed", "cancelled"],
  active:       ["active", "in_progress", "delivered", "completed", "cancelled"],
  delivered:    ["delivered", "completed"],
  rejected:     ["rejected"],
  cancelled:    ["cancelled"],
  completed:    ["completed"],
};

module.exports = {
  ROLES,
  PHOTOGRAPHER_ROLES,
  BOOKING_STATUS,
  BOOKING_TRANSITIONS,
  PAYMENT_STATUS,
  INVITATION_STATUS,
  VERIFICATION_STATUS,
  COMPLAINT_STATUS,
  NOTIFICATION_TYPES,
  EQUIPMENT_CATEGORIES,
};
