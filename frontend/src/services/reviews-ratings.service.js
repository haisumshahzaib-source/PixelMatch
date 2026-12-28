// ============================================================
// PixelMatch - Reviews and Ratings Service (FR-9)
// Submit and retrieve reviews for photographers and freelancers.
// ============================================================

import api from "@/utils/request-service";
import {
  REVIEWS_CREATE_URL,
  REVIEWS_PHOTOGRAPHER_URL,
  REVIEWS_BOOKING_URL,
  REVIEWS_FREELANCER_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Submits a review and rating after a completed booking.
 * Clients review photographers; contractors review freelancers.
 * @param {{
 *   bookingId: string,
 *   targetId: string,
 *   targetType: "photographer" | "freelancer",
 *   rating: number,
 *   comment: string
 * }} payload
 */
export const submitReview = (payload) =>
  api.post(REVIEWS_CREATE_URL, payload);

/**
 * Fetches all reviews for a specific photographer.
 * @param {string} photographerId
 * @param {{ page?: number }} params
 */
export const getPhotographerReviews = (photographerId, params = {}) =>
  api.get(buildUrl(REVIEWS_PHOTOGRAPHER_URL, { photographerId }), { params });

/**
 * Fetches the review submitted for a specific booking.
 * @param {string} bookingId
 */
export const getReviewByBooking = (bookingId) =>
  api.get(buildUrl(REVIEWS_BOOKING_URL, { bookingId }));

/**
 * Fetches all reviews submitted for a specific freelancer.
 * @param {string} freelancerId
 */
export const getFreelancerReviews = (freelancerId) =>
  api.get(buildUrl(REVIEWS_FREELANCER_URL, { freelancerId }));
