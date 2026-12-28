// ============================================================
// PixelMatch - Admin Service (FR-13 Photographer Verification)
// ============================================================

import api from "@/utils/request-service";
import {
  ADMIN_DASHBOARD_STATS_URL,
  ADMIN_PHOTOGRAPHER_LIST_URL,
  ADMIN_PHOTOGRAPHER_DETAIL_URL,
  ADMIN_PHOTOGRAPHER_VERIFY_URL,
} from "@/utils/constants/api-url.constant";

/**
 * Fetches platform-wide dashboard stats for the Admin overview.
 */
export const getDashboardStats = () => api.get(ADMIN_DASHBOARD_STATS_URL);

/**
 * Fetches photographer profiles awaiting/under verification.
 * @param {{ status?: 'PENDING' | 'VERIFIED' | 'REJECTED' }} params
 */
export const getPhotographerProfiles = (params = {}) =>
  api.get(ADMIN_PHOTOGRAPHER_LIST_URL, { params });

/**
 * Fetches a single photographer profile for verification review.
 * @param {string} id PhotographerProfile _id
 */
export const getPhotographerProfileDetail = (id) =>
  api.get(ADMIN_PHOTOGRAPHER_DETAIL_URL.replace(":id", id));

/**
 * Approves or rejects a photographer profile.
 * @param {string} id PhotographerProfile _id
 * @param {{ status: 'VERIFIED' | 'REJECTED', note?: string }} payload
 */
export const verifyPhotographer = (id, payload) =>
  api.patch(ADMIN_PHOTOGRAPHER_VERIFY_URL.replace(":id", id), payload);
