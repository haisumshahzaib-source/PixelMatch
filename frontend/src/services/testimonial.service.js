// ============================================================
// PixelMatch - Testimonial Service (FR-12)
// Submit and manage client testimonials on photographer profiles.
// ============================================================

import api from "@/utils/request-service";
import {
  TESTIMONIAL_CREATE_URL,
  TESTIMONIALS_PHOTOGRAPHER_URL,
  TESTIMONIAL_APPROVE_URL,
  TESTIMONIAL_REJECT_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Submits a testimonial after a completed booking.
 * Only clients with completed bookings are permitted.
 * @param {{ bookingId: string, photographerId: string, content: string }} payload
 */
export const submitTestimonial = (payload) =>
  api.post(TESTIMONIAL_CREATE_URL, payload);

/**
 * Fetches all approved testimonials displayed on a photographer's profile.
 * @param {string} photographerId
 */
export const getPhotographerTestimonials = (photographerId) =>
  api.get(buildUrl(TESTIMONIALS_PHOTOGRAPHER_URL, { photographerId }));

/**
 * Approves a pending testimonial. Admin action.
 * @param {string} testimonialId
 */
export const approveTestimonial = (testimonialId) =>
  api.patch(buildUrl(TESTIMONIAL_APPROVE_URL, { id: testimonialId }));

/**
 * Rejects a pending testimonial. Admin action.
 * @param {string} testimonialId
 */
export const rejectTestimonial = (testimonialId) =>
  api.patch(buildUrl(TESTIMONIAL_REJECT_URL, { id: testimonialId }));
