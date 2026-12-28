// ============================================================
// PixelMatch - Application-Wide Constants
// Non-URL, non-route configuration values.
// ============================================================

// ---------- User Roles ----------
export const ROLES = {
  ADMIN:        "admin",
  CLIENT:       "client",
  PHOTOGRAPHER: "photographer",
};

// ---------- Photographer Sub-Roles ----------
export const PHOTOGRAPHER_ROLES = {
  CONTRACTOR: "contractor",
  FREELANCER: "freelancer",
};

// ---------- Booking Statuses ----------
export const BOOKING_STATUS = {
  PENDING:    "pending",
  ACCEPTED:   "accepted",
  REJECTED:   "rejected",
  ACTIVE:     "active",
  COMPLETED:  "completed",
  CANCELLED:  "cancelled",
};

// ---------- Payment Statuses ----------
export const PAYMENT_STATUS = {
  UNPAID:     "unpaid",
  PARTIAL:    "partial",
  PAID:       "paid",
  REFUNDED:   "refunded",
};

// ---------- Invitation Statuses ----------
export const INVITATION_STATUS = {
  PENDING:  "pending",
  ACCEPTED: "accepted",
  REJECTED: "rejected",
};

// ---------- Photographer Verification Statuses ----------
export const VERIFICATION_STATUS = {
  PENDING:  "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
};

// ---------- Complaint Statuses ----------
export const COMPLAINT_STATUS = {
  OPEN:       "open",
  UNDER_REVIEW: "under_review",
  RESOLVED:   "resolved",
  DISMISSED:  "dismissed",
};

// ---------- Photography Categories ----------
export const PHOTOGRAPHY_CATEGORIES = [
  "Wedding",
  "Portrait",
  "Event",
  "Commercial",
  "Fashion",
  "Real Estate",
  "Wildlife",
  "Landscape",
  "Sports",
  "Product",
  "Newborn",
  "Street",
];

// ---------- Notification Types ----------
export const NOTIFICATION_TYPES = {
  BOOKING_REQUEST:            "booking_request",
  BOOKING_ACCEPTED:           "booking_accepted",
  BOOKING_REJECTED:           "booking_rejected",
  BOOKING_COMPLETED:          "booking_completed",
  BOOKING_CANCELLED:          "booking_cancelled",
  FREELANCER_INVITATION:      "freelancer_invitation",
  INVITATION_ACCEPTED:        "invitation_accepted",
  INVITATION_REJECTED:        "invitation_rejected",
  NEW_CHAT_MESSAGE:           "new_chat_message",
  REVIEW_RECEIVED:            "review_received",
  PAYMENT_UPDATE:             "payment_update",
  PHOTOGRAPHER_VERIFIED:      "photographer_verified",
  PHOTOGRAPHER_REJECTED:      "photographer_rejected",
  COMPLAINT_STATUS_UPDATE:    "complaint_status_update",
};

// ---------- Pagination ----------
export const DEFAULT_PAGE_SIZE = 10;
export const PRINT_STORE_PAGE_SIZE = 12;
export const SEARCH_RESULTS_PAGE_SIZE = 9;

// ---------- File Upload Limits ----------
export const MAX_PORTFOLIO_IMAGES = 20;
export const MAX_MOOD_BOARD_IMAGES = 10;
export const MAX_PRINT_STORE_IMAGES = 1;
export const MAX_FILE_SIZE_MB = 10;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// ---------- Rating Scale ----------
export const MIN_RATING = 1;
export const MAX_RATING = 5;

// ---------- Local Storage Keys ----------
export const STORAGE_KEYS = {
  ACCESS_TOKEN:  "pm_access_token",
  REFRESH_TOKEN: "pm_refresh_token",
  USER_PROFILE:  "pm_user_profile",
  USER_ROLE:     "pm_user_role",
};

// ---------- Socket Events ----------
export const SOCKET_EVENTS = {
  CONNECT:           "connect",
  DISCONNECT:        "disconnect",
  JOIN_CONVERSATION: "join_conversation",
  SEND_MESSAGE:      "send_message",
  RECEIVE_MESSAGE:   "receive_message",
  TYPING_START:      "typing_start",
  TYPING_STOP:       "typing_stop",
  MESSAGE_READ:      "message_read",
};
