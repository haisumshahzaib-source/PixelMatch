// ============================================================
// PixelMatch - Mood Board Service (FR-6)
// Upload and manage mood board images per booking.
// ============================================================

import api from "@/utils/request-service";
import {
  MOOD_BOARD_URL,
  MOOD_BOARD_BY_BOOKING_URL,
  MOOD_BOARD_UPLOAD_URL,
  MOOD_BOARD_DELETE_IMAGE_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches the mood board for a specific booking.
 * Accessible to the client, assigned contractor, and assigned freelancers.
 * @param {string} bookingId
 */
export const getMoodBoardByBooking = (bookingId) =>
  api.get(buildUrl(MOOD_BOARD_BY_BOOKING_URL, { bookingId }));

/**
 * Creates a new mood board entry for a booking.
 * @param {{ bookingId: string, title?: string, description?: string }} payload
 */
export const createMoodBoard = (payload) =>
  api.post(MOOD_BOARD_URL, payload);

/**
 * Uploads images to an existing mood board. Accepts FormData.
 * @param {FormData} formData - must include moodBoardId and images[]
 */
export const uploadMoodBoardImages = (formData) =>
  api.post(MOOD_BOARD_UPLOAD_URL, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

/**
 * Deletes a specific image from a mood board.
 * @param {string} moodBoardId
 * @param {string} imageId
 */
export const deleteMoodBoardImage = (moodBoardId, imageId) =>
  api.delete(buildUrl(MOOD_BOARD_DELETE_IMAGE_URL, { id: moodBoardId, imageId }));
