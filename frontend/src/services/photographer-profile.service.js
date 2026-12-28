// ============================================================
// PixelMatch - Photographer Profile Service (FR-2)
// Manages profile creation, updates, portfolio, and categories.
// ============================================================

import api from "@/utils/request-service";
import {
  PHOTOGRAPHER_PROFILE_URL,
  PHOTOGRAPHER_PORTFOLIO_URL,
  PHOTOGRAPHER_CATEGORIES_URL,
  PHOTOGRAPHER_PRICING_URL,
  PHOTOGRAPHER_PUBLIC_PROFILE_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches the authenticated photographer's own profile.
 */
export const getMyPhotographerProfile = () =>
  api.get(PHOTOGRAPHER_PROFILE_URL);

/**
 * Creates or fully updates the photographer profile.
 * @param {FormData|Object} payload - includes bio, categories, experience, contact
 */
export const savePhotographerProfile = (payload) =>
  api.put(PHOTOGRAPHER_PROFILE_URL, payload);

/**
 * Fetches the public profile of any photographer by ID.
 * @param {string} photographerId
 */
export const getPublicPhotographerProfile = (photographerId) =>
  api.get(buildUrl(PHOTOGRAPHER_PUBLIC_PROFILE_URL, { id: photographerId }));

/**
 * Uploads portfolio images. Accepts FormData with multiple images.
 * @param {FormData} formData
 */
export const uploadPortfolioImages = (formData) =>
  api.post(PHOTOGRAPHER_PORTFOLIO_URL, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

/**
 * Deletes a specific portfolio image by its ID.
 * @param {string} imageId
 */
export const deletePortfolioImage = (imageId) =>
  api.delete(`${PHOTOGRAPHER_PORTFOLIO_URL}/${imageId}`);

/**
 * Fetches all available photography categories from the backend.
 */
export const getPhotographyCategories = () =>
  api.get(PHOTOGRAPHER_CATEGORIES_URL);

/**
 * Updates the photographer's pricing information.
 * @param {{ basePrice, priceDescription }} payload
 */
export const updatePricingInfo = (payload) =>
  api.put(PHOTOGRAPHER_PRICING_URL, payload);
