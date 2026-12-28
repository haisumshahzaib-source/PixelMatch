// ============================================================
// PixelMatch - Chat API Service (FR-7)
// Manages conversation list and message history over REST.
// Real-time delivery is handled by socket.service.js.
// ============================================================

import api from "@/utils/request-service";
import {
  CHAT_CONVERSATIONS_URL,
  CHAT_MESSAGES_URL,
  CHAT_SEND_MESSAGE_URL,
  CHAT_MARK_READ_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches all conversations for the authenticated user.
 */
export const getMyConversations = () =>
  api.get(CHAT_CONVERSATIONS_URL);

/**
 * Fetches paginated message history for a specific conversation.
 * @param {string} conversationId
 * @param {{ page?: number, limit?: number }} params
 */
export const getConversationMessages = (conversationId, params = {}) =>
  api.get(buildUrl(CHAT_MESSAGES_URL, { conversationId }), { params });

/**
 * Sends a message via REST. Used for file/image messages that
 * require server-side upload before delivery.
 * @param {{ conversationId: string, content?: string, attachments?: File[] }} payload
 */
export const sendMessage = (payload) =>
  api.post(CHAT_SEND_MESSAGE_URL, payload);

/**
 * Marks all messages in a conversation as read by the current user.
 * @param {string} conversationId
 */
export const markConversationAsRead = (conversationId) =>
  api.patch(buildUrl(CHAT_MARK_READ_URL, { conversationId }));
