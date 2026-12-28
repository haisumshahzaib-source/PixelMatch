// ============================================================
// PixelMatch - Admin User Management Service
// Admin CRUD for end user and photographer accounts.
// ============================================================

import api from "@/utils/request-service";
import {
  ADMIN_USER_LIST_URL,
  ADMIN_USER_DETAIL_URL,
  ADMIN_USER_SUSPEND_URL,
  ADMIN_USER_ACTIVATE_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches the paginated list of all platform users.
 * @param {{ page?: number, role?: string, search?: string }} params
 */
export const getAllUsers = (params = {}) =>
  api.get(ADMIN_USER_LIST_URL, { params });

/**
 * Fetches details of a specific user by ID.
 * @param {string} userId
 */
export const getUserDetail = (userId) =>
  api.get(buildUrl(ADMIN_USER_DETAIL_URL, { id: userId }));

/**
 * Suspends a user account. Admin-only.
 * @param {string} userId
 * @param {{ reason?: string }} payload
 */
export const suspendUser = (userId, payload = {}) =>
  api.patch(buildUrl(ADMIN_USER_SUSPEND_URL, { id: userId }), payload);

/**
 * Reactivates a suspended user account. Admin-only.
 * @param {string} userId
 */
export const activateUser = (userId) =>
  api.patch(buildUrl(ADMIN_USER_ACTIVATE_URL, { id: userId }));
