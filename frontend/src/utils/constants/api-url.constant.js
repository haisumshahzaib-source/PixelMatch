// ============================================================
// PixelMatch - API URL Constants
// All backend endpoint paths are defined here.
// Import these in service files only — never hardcode URLs.
// ============================================================

// ---------- Authentication ----------
export const AUTH_REGISTER_URL        = "/auth/register";
export const AUTH_LOGIN_URL           = "/auth/login";
export const AUTH_LOGOUT_URL          = "/auth/logout";
export const AUTH_GOOGLE_URL          = "/auth/google";
export const AUTH_FORGOT_PASSWORD_URL = "/auth/forgot-password";
export const AUTH_RESET_PASSWORD_URL  = "/auth/reset-password";
export const AUTH_VERIFY_EMAIL_URL    = "/auth/verify-email";
export const AUTH_REFRESH_TOKEN_URL   = "/auth/refresh-token";

// ---------- Photographer Profile ----------
export const PHOTOGRAPHER_PROFILE_URL        = "/photographers/profile";
export const PHOTOGRAPHER_PORTFOLIO_URL      = "/photographers/portfolio";
export const PHOTOGRAPHER_CATEGORIES_URL     = "/photographers/categories";
export const PHOTOGRAPHER_PRICING_URL        = "/photographers/pricing";
export const PHOTOGRAPHER_PUBLIC_PROFILE_URL = "/photographers/:id/public";

// ---------- Availability Calendar ----------
export const AVAILABILITY_CALENDAR_URL        = "/photographers/availability";
export const AVAILABILITY_DATES_URL           = "/photographers/availability/dates";
export const AVAILABILITY_BLOCK_DATE_URL      = "/photographers/availability/block";
export const AVAILABILITY_FREELANCER_MATCH_URL= "/photographers/availability/freelancers";

// ---------- Search and Discovery ----------
export const PHOTOGRAPHER_SEARCH_URL          = "/search/photographers";
export const PHOTOGRAPHER_SEARCH_FILTERS_URL  = "/search/photographers/filters";

// ---------- Booking Management ----------
export const BOOKING_CREATE_URL          = "/bookings";
export const BOOKING_LIST_CLIENT_URL     = "/bookings/client";
export const BOOKING_LIST_PHOTOGRAPHER_URL= "/bookings/photographer";
export const BOOKING_DETAIL_URL          = "/bookings/:id";
export const BOOKING_ACCEPT_URL          = "/bookings/:id/accept";
export const BOOKING_REJECT_URL          = "/bookings/:id/reject";
export const BOOKING_COMPLETE_URL        = "/bookings/:id/complete";
export const BOOKING_CANCEL_URL          = "/bookings/:id/cancel";

// ---------- Mood Board ----------
export const MOOD_BOARD_URL              = "/mood-boards";
export const MOOD_BOARD_BY_BOOKING_URL   = "/mood-boards/booking/:bookingId";
export const MOOD_BOARD_UPLOAD_URL       = "/mood-boards/upload";
export const MOOD_BOARD_DELETE_IMAGE_URL = "/mood-boards/:id/images/:imageId";

// ---------- Real-Time Chat ----------
export const CHAT_CONVERSATIONS_URL      = "/chat/conversations";
export const CHAT_MESSAGES_URL           = "/chat/conversations/:conversationId/messages";
export const CHAT_SEND_MESSAGE_URL       = "/chat/send";
export const CHAT_MARK_READ_URL          = "/chat/conversations/:conversationId/read";

// ---------- Print Store ----------
export const PRINT_STORE_ITEMS_URL       = "/print-store";
export const PRINT_STORE_ITEM_URL        = "/print-store/:id";
export const PRINT_STORE_PUBLISH_URL     = "/print-store/:id/publish";
export const PRINT_STORE_UNPUBLISH_URL   = "/print-store/:id/unpublish";

// ---------- Reviews and Ratings ----------
export const REVIEWS_CREATE_URL          = "/reviews";
export const REVIEWS_PHOTOGRAPHER_URL    = "/reviews/photographer/:photographerId";
export const REVIEWS_BOOKING_URL         = "/reviews/booking/:bookingId";
export const REVIEWS_FREELANCER_URL      = "/reviews/freelancer/:freelancerId";

// ---------- Payment Tracking ----------
export const PAYMENT_RECORDS_URL         = "/payments";
export const PAYMENT_DETAIL_URL          = "/payments/:id";
export const PAYMENT_UPDATE_STATUS_URL   = "/payments/:id/status";
export const PAYMENT_FREELANCER_URL      = "/payments/freelancer/:freelancerId";

// ---------- Notifications ----------
export const NOTIFICATIONS_URL           = "/notifications";
export const NOTIFICATIONS_MARK_READ_URL = "/notifications/:id/read";
export const NOTIFICATIONS_MARK_ALL_READ_URL = "/notifications/read-all";
export const NOTIFICATIONS_UNREAD_COUNT_URL  = "/notifications/unread-count";

// ---------- Testimonials ----------
export const TESTIMONIAL_CREATE_URL      = "/testimonials";
export const TESTIMONIALS_PHOTOGRAPHER_URL= "/testimonials/photographer/:photographerId";
export const TESTIMONIAL_APPROVE_URL     = "/testimonials/:id/approve";
export const TESTIMONIAL_REJECT_URL      = "/testimonials/:id/reject";

// ---------- Photographer Verification (Admin) ----------
export const VERIFICATION_PENDING_LIST_URL = "/admin/verification/pending";
export const VERIFICATION_APPROVE_URL      = "/admin/verification/:id/approve";
export const VERIFICATION_REJECT_URL       = "/admin/verification/:id/reject";

// ---------- Freelancer Hiring ----------
export const FREELANCER_SEARCH_URL         = "/freelancers/search";
export const FREELANCER_INVITE_URL         = "/freelancers/invite";
export const FREELANCER_INVITATIONS_URL    = "/freelancers/invitations";
export const FREELANCER_ACCEPT_INVITE_URL  = "/freelancers/invitations/:id/accept";
export const FREELANCER_REJECT_INVITE_URL  = "/freelancers/invitations/:id/reject";
export const PROJECT_TEAM_URL              = "/bookings/:bookingId/team";

// ---------- Complaint Management ----------
export const COMPLAINT_CREATE_URL          = "/complaints";
export const COMPLAINT_LIST_URL            = "/complaints";
export const COMPLAINT_DETAIL_URL          = "/complaints/:id";
export const COMPLAINT_RESOLVE_URL         = "/complaints/:id/resolve";

// ---------- Analytics and Reports (Admin) ----------
export const ANALYTICS_OVERVIEW_URL        = "/admin/analytics/overview";
export const ANALYTICS_BOOKINGS_URL        = "/admin/analytics/bookings";
export const ANALYTICS_PHOTOGRAPHERS_URL   = "/admin/analytics/photographers";
export const ANALYTICS_COMPLAINTS_URL      = "/admin/analytics/complaints";
export const ANALYTICS_REVENUE_URL         = "/admin/analytics/revenue";

// ---------- Category Management (Admin) ----------
export const CATEGORY_LIST_URL             = "/categories";
export const CATEGORY_CREATE_URL           = "/categories";
export const CATEGORY_UPDATE_URL           = "/categories/:id";
export const CATEGORY_DELETE_URL           = "/categories/:id";

// ---------- Admin User Management ----------
export const ADMIN_USER_LIST_URL           = "/admin/users";
export const ADMIN_USER_DETAIL_URL         = "/admin/users/:id";
export const ADMIN_USER_SUSPEND_URL        = "/admin/users/:id/suspend";
export const ADMIN_USER_ACTIVATE_URL       = "/admin/users/:id/activate";
export const ADMIN_DASHBOARD_STATS_URL     = "/admin/dashboard-stats";

// ---------- Admin Photographer Verification (FR-13) ----------
export const ADMIN_PHOTOGRAPHER_LIST_URL   = "/admin/photographers";
export const ADMIN_PHOTOGRAPHER_DETAIL_URL = "/admin/photographers/:id";
export const ADMIN_PHOTOGRAPHER_VERIFY_URL = "/admin/photographers/:id/verify";
