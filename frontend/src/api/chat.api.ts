/**
 * Chat API Client (FR-7)
 */

import apiClient from './axiosClient';

export interface ChatUserRef {
  _id: string;
  fullName: string;
  email: string;
  avatar?: string;
  role?: string;
}

export interface ConversationData {
  _id: string;
  participants: ChatUserRef[];
  unreadCounts?: Record<string, number>;
  seq?: number;
  booking?: string | { _id: string; eventType?: string; eventDate?: string; status?: string };
  lastMessage?: string | MessageData;
  lastMessageAt?: string;
  updatedAt?: string;
}

export interface MessageData {
  _id: string;
  conversation: string;
  sender: ChatUserRef | string;
  content: string;
  messageType: 'text' | 'image' | 'file' | 'mood_board_share';
  attachment?: {
    url?: string;
    publicId?: string;
    fileName?: string;
  };
  clientMessageId?: string;
  seq?: number;
  readBy?: (string | { _id: string })[];
  deliveredTo?: (string | { _id: string })[];
  createdAt?: string;
}

/** Get list of active conversations */
export const getConversations = async (): Promise<ConversationData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: ConversationData[] }>('/chat/conversations');
  return data.data || [];
};

/** Get or start a conversation with a recipient */
export const getOrCreateConversation = async (
  recipientId: string,
  bookingId?: string
): Promise<ConversationData> => {
  const { data } = await apiClient.post<{ success: boolean; data: ConversationData }>(
    '/chat/conversations',
    { recipientId, bookingId }
  );
  return data.data;
};

/** Get messages in a conversation */
export const getMessages = async (
  conversationId: string,
  opts: { limit?: number; before?: string } = {}
): Promise<MessageData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: MessageData[] }>(
    `/chat/messages/${conversationId}`,
    { params: { limit: opts.limit ?? 50, ...(opts.before ? { before: opts.before } : {}) } }
  );
  return data.data || [];
};

/** Mark everything in a conversation read (REST fallback for the socket event) */
export const markConversationRead = async (conversationId: string): Promise<void> => {
  await apiClient.post(`/chat/conversations/${conversationId}/read`, {});
};

/** Upload a chat photo to the CDN; send it afterwards as an image message */
export const uploadChatImage = async (
  file: File,
  conversationId: string
): Promise<{ url: string; publicId: string; bytes?: number }> => {
  const form = new FormData();
  form.append('image', file);
  form.append('conversationId', conversationId);
  const { data } = await apiClient.post<{ success: boolean; data: { url: string; publicId: string; bytes?: number } }>(
    '/chat/upload-image',
    form,
    { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 }
  );
  return data.data;
};

/** Send a new chat message */
export const sendMessage = async (payload: {
  conversationId: string;
  content: string;
  messageType?: string;
  clientMessageId?: string;
  attachment?: { url: string; publicId?: string; fileName?: string };
}): Promise<MessageData> => {
  const { data } = await apiClient.post<{ success: boolean; data: MessageData }>(
    '/chat/messages',
    payload
  );
  return data.data;
};
