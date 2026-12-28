// ============================================================
// PixelMatch - Category Management Service
// Admin CRUD for photography categories used in search filters.
// ============================================================

import api from "@/utils/request-service";
import {
  CATEGORY_LIST_URL,
  CATEGORY_CREATE_URL,
  CATEGORY_UPDATE_URL,
  CATEGORY_DELETE_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches all photography categories.
 */
export const getAllCategories = () =>
  api.get(CATEGORY_LIST_URL);

/**
 * Creates a new photography category. Admin-only.
 * @param {{ name: string, description?: string }} payload
 */
export const createCategory = (payload) =>
  api.post(CATEGORY_CREATE_URL, payload);

/**
 * Updates an existing photography category. Admin-only.
 * @param {string} categoryId
 * @param {{ name?: string, description?: string }} payload
 */
export const updateCategory = (categoryId, payload) =>
  api.put(buildUrl(CATEGORY_UPDATE_URL, { id: categoryId }), payload);

/**
 * Deletes a photography category. Admin-only.
 * @param {string} categoryId
 */
export const deleteCategory = (categoryId) =>
  api.delete(buildUrl(CATEGORY_DELETE_URL, { id: categoryId }));
