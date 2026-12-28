/**
 * Notification API Client (FR-11)
 */

import apiClient from './axiosClient';

export interface NotificationData {
  _id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
  data?: Record<string, unknown>;
}

/** Get all notifications for the current user */
export const getNotifications = async (): Promise<NotificationData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: NotificationData[] }>('/notifications');
  return data.data || [];
};

/** Mark a single notification as read */
export const markNotificationRead = async (notificationId: string): Promise<void> => {
  await apiClient.patch(`/notifications/${notificationId}/read`);
};

/** Mark all notifications as read */
export const markAllRead = async (): Promise<void> => {
  await apiClient.patch('/notifications/read-all');
};

/** Get unread notification count */
export const getUnreadCount = async (): Promise<number> => {
  const { data } = await apiClient.get<{ success: boolean; data: { count: number } }>('/notifications/unread-count');
  return data.data?.count || 0;
};
