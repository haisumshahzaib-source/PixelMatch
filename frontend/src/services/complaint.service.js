// ============================================================
// PixelMatch - Complaint Management Service (FR-15)
// Submit and manage complaints by clients, photographers, and admin.
// ============================================================

import api from "@/utils/request-service";
import {
  COMPLAINT_CREATE_URL,
  COMPLAINT_LIST_URL,
  COMPLAINT_DETAIL_URL,
  COMPLAINT_RESOLVE_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Submits a new complaint or report against a user or account.
 * @param {{
 *   targetId: string,
 *   targetType: "user" | "photographer",
 *   reason: string,
 *   description: string
 * }} payload
 */
export const submitComplaint = (payload) =>
  api.post(COMPLAINT_CREATE_URL, payload);

/**
 * Fetches all complaints. Admin-only.
 * @param {{ page?: number, status?: string }} params
 */
export const getAllComplaints = (params = {}) =>
  api.get(COMPLAINT_LIST_URL, { params });

/**
 * Fetches the full detail of a single complaint. Admin-only.
 * @param {string} complaintId
 */
export const getComplaintDetail = (complaintId) =>
  api.get(buildUrl(COMPLAINT_DETAIL_URL, { id: complaintId }));

/**
 * Resolves or dismisses a complaint. Admin-only.
 * @param {string} complaintId
 * @param {{ resolution: string, action?: string }} payload
 */
export const resolveComplaint = (complaintId, payload) =>
  api.patch(buildUrl(COMPLAINT_RESOLVE_URL, { id: complaintId }), payload);
