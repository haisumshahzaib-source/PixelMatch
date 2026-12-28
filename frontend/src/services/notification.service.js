// ============================================================
// PixelMatch - Notification Service (FR-11)
// Fetch and manage in-app notifications for all user roles.
// ============================================================

import api from "@/utils/request-service";
import {
  NOTIFICATIONS_URL,
  NOTIFICATIONS_MARK_READ_URL,
  NOTIFICATIONS_MARK_ALL_READ_URL,
  NOTIFICATIONS_UNREAD_COUNT_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches paginated notifications for the authenticated user.
 * @param {{ page?: number, limit?: number, unreadOnly?: boolean }} params
 */
export const getNotifications = (params = {}) =>
  api.get(NOTIFICATIONS_URL, { params });

/**
 * Returns the count of unread notifications.
 * Used for the notification badge in the header.
 */
export const getUnreadNotificationCount = () =>
  api.get(NOTIFICATIONS_UNREAD_COUNT_URL);

/**
 * Marks a single notification as read.
 * @param {string} notificationId
 */
export const markNotificationAsRead = (notificationId) =>
  api.patch(buildUrl(NOTIFICATIONS_MARK_READ_URL, { id: notificationId }));

/**
 * Marks all notifications as read for the authenticated user.
 */
export const markAllNotificationsAsRead = () =>
  api.patch(NOTIFICATIONS_MARK_ALL_READ_URL);
