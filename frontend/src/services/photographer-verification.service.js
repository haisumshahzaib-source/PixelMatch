// ============================================================
// PixelMatch - Photographer Verification Service (FR-13)
// Admin-facing service for approving or rejecting photographer profiles.
// ============================================================

import api from "@/utils/request-service";
import {
  VERIFICATION_PENDING_LIST_URL,
  VERIFICATION_APPROVE_URL,
  VERIFICATION_REJECT_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches the list of photographer profiles pending admin verification.
 * @param {{ page?: number }} params
 */
export const getPendingVerificationList = (params = {}) =>
  api.get(VERIFICATION_PENDING_LIST_URL, { params });

/**
 * Approves a photographer profile making it visible on the platform.
 * @param {string} photographerId
 */
export const approvePhotographerProfile = (photographerId) =>
  api.patch(buildUrl(VERIFICATION_APPROVE_URL, { id: photographerId }));

/**
 * Rejects a photographer profile with an optional reason.
 * @param {string} photographerId
 * @param {{ reason?: string }} payload
 */
export const rejectPhotographerProfile = (photographerId, payload = {}) =>
  api.patch(buildUrl(VERIFICATION_REJECT_URL, { id: photographerId }), payload);
