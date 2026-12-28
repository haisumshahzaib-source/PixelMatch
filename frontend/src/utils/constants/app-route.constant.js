// ============================================================
// PixelMatch - Application Route Constants
// All frontend route paths are defined here.
// Import these in route files and navigation helpers only.
// ============================================================

// ---------- Root ----------
export const ROOT_ROUTE = "/";

// ================================================================
// ADMIN ROUTES
// ================================================================
export const ADMIN_ROOT               = "/admin";
export const ADMIN_LOGIN              = "/admin/login";
export const ADMIN_FORGOT_PASSWORD    = "/admin/forgot-password";
export const ADMIN_DASHBOARD          = "/admin/dashboard";
export const ADMIN_USERS              = "/admin/users";
export const ADMIN_USER_DETAIL        = "/admin/users/:id";
export const ADMIN_PHOTOGRAPHER_VERIFICATION     = "/admin/photographer-verification";
export const ADMIN_PHOTOGRAPHER_VERIFICATION_DETAIL = "/admin/photographer-verification/:id";
export const ADMIN_BOOKINGS           = "/admin/bookings";
export const ADMIN_CATEGORIES         = "/admin/categories";
export const ADMIN_COMPLAINTS         = "/admin/complaints";
export const ADMIN_COMPLAINT_DETAIL   = "/admin/complaints/:id";
export const ADMIN_ANALYTICS          = "/admin/analytics";
export const ADMIN_MESSAGES           = "/admin/messages";

// ================================================================
// CLIENT (END USER) ROUTES
// ================================================================
export const CLIENT_ROOT              = "/";
export const CLIENT_LOGIN             = "/login";
export const CLIENT_REGISTER          = "/register";
export const CLIENT_FORGOT_PASSWORD   = "/forgot-password";
export const CLIENT_RESET_PASSWORD    = "/reset-password";
export const CLIENT_VERIFY_EMAIL      = "/verify-email";
export const CLIENT_DASHBOARD         = "/dashboard";
export const CLIENT_PHOTOGRAPHER_SEARCH     = "/photographers";
export const CLIENT_PHOTOGRAPHER_PROFILE    = "/photographers/:id";
export const CLIENT_BOOKING_REQUEST         = "/photographers/:id/book";
export const CLIENT_BOOKING_HISTORY         = "/my-bookings";
export const CLIENT_BOOKING_DETAIL          = "/my-bookings/:id";
export const CLIENT_MOOD_BOARD              = "/my-bookings/:id/mood-board";
export const CLIENT_MESSAGES                = "/messages";
export const CLIENT_PRINT_STORE             = "/print-store";
export const CLIENT_PRINT_ITEM_DETAIL       = "/print-store/:id";
export const CLIENT_SUBMIT_REVIEW           = "/my-bookings/:id/review";
export const CLIENT_SUBMIT_TESTIMONIAL      = "/my-bookings/:id/testimonial";
export const CLIENT_PAYMENT_TRACKING        = "/my-bookings/:id/payment";
export const CLIENT_NOTIFICATIONS           = "/notifications";
export const CLIENT_PROFILE                 = "/profile";
export const CLIENT_EDIT_PROFILE            = "/profile/edit";
export const CLIENT_SUBMIT_COMPLAINT        = "/complaints/new";

// ================================================================
// PHOTOGRAPHER ROUTES
// ================================================================
export const PHOTOGRAPHER_ROOT              = "/photographer";
export const PHOTOGRAPHER_LOGIN             = "/photographer/login";
export const PHOTOGRAPHER_REGISTER          = "/photographer/register";
export const PHOTOGRAPHER_FORGOT_PASSWORD   = "/photographer/forgot-password";
export const PHOTOGRAPHER_RESET_PASSWORD    = "/photographer/reset-password";
export const PHOTOGRAPHER_VERIFY_EMAIL      = "/photographer/verify-email";
export const PHOTOGRAPHER_DASHBOARD         = "/photographer/dashboard";
export const PHOTOGRAPHER_PROFILE           = "/photographer/profile";
export const PHOTOGRAPHER_EDIT_PROFILE      = "/photographer/profile/edit";
export const PHOTOGRAPHER_PORTFOLIO         = "/photographer/portfolio";
export const PHOTOGRAPHER_AVAILABILITY      = "/photographer/availability";
export const PHOTOGRAPHER_BOOKING_REQUESTS  = "/photographer/bookings/requests";
export const PHOTOGRAPHER_ACTIVE_BOOKINGS   = "/photographer/bookings/active";
export const PHOTOGRAPHER_BOOKING_DETAIL    = "/photographer/bookings/:id";
export const PHOTOGRAPHER_FREELANCER_SEARCH = "/photographer/bookings/:id/hire-freelancers";
export const PHOTOGRAPHER_FREELANCER_INVITES= "/photographer/invitations";
export const PHOTOGRAPHER_PROJECT_TEAM      = "/photographer/bookings/:id/team";
export const PHOTOGRAPHER_MOOD_BOARD        = "/photographer/bookings/:id/mood-board";
export const PHOTOGRAPHER_MESSAGES          = "/photographer/messages";
export const PHOTOGRAPHER_PRINT_STORE       = "/photographer/print-store";
export const PHOTOGRAPHER_PRINT_STORE_ADD   = "/photographer/print-store/add";
export const PHOTOGRAPHER_PRINT_STORE_EDIT  = "/photographer/print-store/:id/edit";
export const PHOTOGRAPHER_REVIEWS           = "/photographer/reviews";
export const PHOTOGRAPHER_PAYMENT_TRACKING  = "/photographer/payments";
export const PHOTOGRAPHER_NOTIFICATIONS     = "/photographer/notifications";
export const PHOTOGRAPHER_SUBMIT_COMPLAINT  = "/photographer/complaints/new";
