// ============================================================
// PixelMatch - Photographer Search Service (FR-4)
// Search and discover photographers with multi-filter support.
// ============================================================

import api from "@/utils/request-service";
import {
  PHOTOGRAPHER_SEARCH_URL,
  PHOTOGRAPHER_SEARCH_FILTERS_URL,
} from "@/utils/constants/api-url.constant";

/**
 * Searches for photographers using the provided filters.
 * Only verified and active profiles are returned.
 *
 * @param {{
 *   location?: string,
 *   category?: string,
 *   minPrice?: number,
 *   maxPrice?: number,
 *   minRating?: number,
 *   availableDate?: string,
 *   page?: number,
 *   limit?: number,
 *   sortBy?: string
 * }} filters
 */
export const searchPhotographers = (filters = {}) =>
  api.get(PHOTOGRAPHER_SEARCH_URL, { params: filters });

/**
 * Fetches the available filter options (categories, locations, price ranges).
 * Used to populate the search filter panel.
 */
export const getSearchFilterOptions = () =>
  api.get(PHOTOGRAPHER_SEARCH_FILTERS_URL);
