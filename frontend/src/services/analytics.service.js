// ============================================================
// PixelMatch - Analytics Service (FR-16)
// Admin-facing platform analytics and reports.
// ============================================================

import api from "@/utils/request-service";
import {
  ANALYTICS_OVERVIEW_URL,
  ANALYTICS_BOOKINGS_URL,
  ANALYTICS_PHOTOGRAPHERS_URL,
  ANALYTICS_COMPLAINTS_URL,
  ANALYTICS_REVENUE_URL,
  ADMIN_DASHBOARD_STATS_URL,
} from "@/utils/constants/api-url.constant";

/**
 * Fetches high-level platform overview stats for the admin dashboard.
 * Includes total users, bookings, active photographers, etc.
 */
export const getAdminDashboardStats = () =>
  api.get(ADMIN_DASHBOARD_STATS_URL);

/**
 * Fetches aggregated analytics overview (all modules combined).
 * @param {{ period?: "week" | "month" | "year" }} params
 */
export const getAnalyticsOverview = (params = {}) =>
  api.get(ANALYTICS_OVERVIEW_URL, { params });

/**
 * Fetches booking trend analytics.
 * @param {{ period?: string, status?: string }} params
 */
export const getBookingAnalytics = (params = {}) =>
  api.get(ANALYTICS_BOOKINGS_URL, { params });

/**
 * Fetches photographer performance analytics.
 * Includes top-rated, most booked, and verification rates.
 */
export const getPhotographerAnalytics = () =>
  api.get(ANALYTICS_PHOTOGRAPHERS_URL);

/**
 * Fetches complaint volume and resolution rate analytics.
 */
export const getComplaintAnalytics = () =>
  api.get(ANALYTICS_COMPLAINTS_URL);

/**
 * Fetches platform revenue/payment analytics.
 * @param {{ period?: string }} params
 */
export const getRevenueAnalytics = (params = {}) =>
  api.get(ANALYTICS_REVENUE_URL, { params });
