// ============================================================
// PixelMatch - Print Store Service (FR-8)
// Photographer landscape print item management.
// ============================================================

import api from "@/utils/request-service";
import {
  PRINT_STORE_ITEMS_URL,
  PRINT_STORE_ITEM_URL,
  PRINT_STORE_PUBLISH_URL,
  PRINT_STORE_UNPUBLISH_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches all published print store items (public, for clients).
 * @param {{ page?: number, limit?: number }} params
 */
export const getPublishedPrintItems = (params = {}) =>
  api.get(PRINT_STORE_ITEMS_URL, { params });

/**
 * Fetches all print items belonging to the authenticated photographer.
 */
export const getMyPrintItems = () =>
  api.get(`${PRINT_STORE_ITEMS_URL}/my`);

/**
 * Fetches a single print item by ID.
 * @param {string} itemId
 */
export const getPrintItemDetail = (itemId) =>
  api.get(buildUrl(PRINT_STORE_ITEM_URL, { id: itemId }));

/**
 * Creates a new print item. Requires image, title, description, and price.
 * @param {FormData} formData
 */
export const createPrintItem = (formData) =>
  api.post(PRINT_STORE_ITEMS_URL, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

/**
 * Updates an existing print item.
 * @param {string} itemId
 * @param {FormData|Object} payload
 */
export const updatePrintItem = (itemId, payload) =>
  api.put(buildUrl(PRINT_STORE_ITEM_URL, { id: itemId }), payload);

/**
 * Deletes a print item. Only the owning photographer can delete.
 * @param {string} itemId
 */
export const deletePrintItem = (itemId) =>
  api.delete(buildUrl(PRINT_STORE_ITEM_URL, { id: itemId }));

/**
 * Publishes a print item making it visible in the store.
 * @param {string} itemId
 */
export const publishPrintItem = (itemId) =>
  api.patch(buildUrl(PRINT_STORE_PUBLISH_URL, { id: itemId }));

/**
 * Unpublishes a print item hiding it from the store.
 * @param {string} itemId
 */
export const unpublishPrintItem = (itemId) =>
  api.patch(buildUrl(PRINT_STORE_UNPUBLISH_URL, { id: itemId }));
