// ============================================================
// PixelMatch - Booking Management Service (FR-5)
// Handles booking creation, status updates, and retrieval.
// ============================================================

import api from "@/utils/request-service";
import {
  BOOKING_CREATE_URL,
  BOOKING_LIST_CLIENT_URL,
  BOOKING_LIST_PHOTOGRAPHER_URL,
  BOOKING_DETAIL_URL,
  BOOKING_ACCEPT_URL,
  BOOKING_REJECT_URL,
  BOOKING_COMPLETE_URL,
  BOOKING_CANCEL_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Creates a new booking request from a client to a photographer.
 * @param {{
 *   photographerId: string,
 *   eventDate: string,
 *   eventType: string,
 *   location: string,
 *   duration: number,
 *   notes?: string
 * }} payload
 */
export const createBookingRequest = (payload) =>
  api.post(BOOKING_CREATE_URL, payload);

/**
 * Fetches all bookings for the authenticated client.
 * @param {{ page?: number, status?: string }} params
 */
export const getClientBookings = (params = {}) =>
  api.get(BOOKING_LIST_CLIENT_URL, { params });

/**
 * Fetches all bookings for the authenticated photographer (as contractor).
 * @param {{ page?: number, status?: string }} params
 */
export const getPhotographerBookings = (params = {}) =>
  api.get(BOOKING_LIST_PHOTOGRAPHER_URL, { params });

/**
 * Fetches full details of a single booking by ID.
 * @param {string} bookingId
 */
export const getBookingDetail = (bookingId) =>
  api.get(buildUrl(BOOKING_DETAIL_URL, { id: bookingId }));

/**
 * Accepts a booking request. Photographer action.
 * @param {string} bookingId
 */
export const acceptBookingRequest = (bookingId) =>
  api.patch(buildUrl(BOOKING_ACCEPT_URL, { id: bookingId }));

/**
 * Rejects a booking request. Photographer action.
 * @param {string} bookingId
 * @param {{ reason?: string }} payload
 */
export const rejectBookingRequest = (bookingId, payload = {}) =>
  api.patch(buildUrl(BOOKING_REJECT_URL, { id: bookingId }), payload);

/**
 * Marks a booking as completed after the event. Photographer action.
 * @param {string} bookingId
 */
export const completeBooking = (bookingId) =>
  api.patch(buildUrl(BOOKING_COMPLETE_URL, { id: bookingId }));

/**
 * Cancels a booking. Can be called by either client or photographer.
 * @param {string} bookingId
 * @param {{ reason?: string }} payload
 */
export const cancelBooking = (bookingId, payload = {}) =>
  api.patch(buildUrl(BOOKING_CANCEL_URL, { id: bookingId }), payload);
