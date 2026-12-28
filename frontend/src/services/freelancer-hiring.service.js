// ============================================================
// PixelMatch - Freelancer Hiring Service (FR-14)
// Contractor workflow: search, invite, and manage project team.
// ============================================================

import api from "@/utils/request-service";
import {
  FREELANCER_SEARCH_URL,
  FREELANCER_INVITE_URL,
  FREELANCER_INVITATIONS_URL,
  FREELANCER_ACCEPT_INVITE_URL,
  FREELANCER_REJECT_INVITE_URL,
  PROJECT_TEAM_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Searches for available freelancers matching the given criteria.
 * Only freelancers available on the project dates are returned.
 * @param {{
 *   startDate: string,
 *   endDate: string,
 *   category?: string,
 *   location?: string
 * }} params
 */
export const searchAvailableFreelancers = (params) =>
  api.get(FREELANCER_SEARCH_URL, { params });

/**
 * Sends a project invitation to a freelancer.
 * @param {{
 *   freelancerId: string,
 *   bookingId: string,
 *   message?: string
 * }} payload
 */
export const sendFreelancerInvitation = (payload) =>
  api.post(FREELANCER_INVITE_URL, payload);

/**
 * Fetches all invitations received by the authenticated freelancer.
 */
export const getReceivedInvitations = () =>
  api.get(FREELANCER_INVITATIONS_URL);

/**
 * Accepts a received project invitation. Freelancer action.
 * @param {string} invitationId
 */
export const acceptProjectInvitation = (invitationId) =>
  api.patch(buildUrl(FREELANCER_ACCEPT_INVITE_URL, { id: invitationId }));

/**
 * Rejects a received project invitation. Freelancer action.
 * @param {string} invitationId
 * @param {{ reason?: string }} payload
 */
export const rejectProjectInvitation = (invitationId, payload = {}) =>
  api.patch(buildUrl(FREELANCER_REJECT_INVITE_URL, { id: invitationId }), payload);

/**
 * Fetches the current project team for a booking (contractor view).
 * @param {string} bookingId
 */
export const getProjectTeam = (bookingId) =>
  api.get(buildUrl(PROJECT_TEAM_URL, { bookingId }));
