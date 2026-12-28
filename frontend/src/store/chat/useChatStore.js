// ============================================================
// PixelMatch - Chat Store (Zustand)
// Global state for active conversations and unread message counts.
// ============================================================

import { create } from "zustand";

const useChatStore = create((set, get) => ({
  conversations:          [],
  activeConversationId:   null,
  unreadMessageCounts:    {},  // { [conversationId]: number }

  setConversations: (conversations) => set({ conversations }),

  setActiveConversation: (conversationId) =>
    set({ activeConversationId: conversationId }),

  incrementUnread: (conversationId) =>
    set((state) => ({
      unreadMessageCounts: {
        ...state.unreadMessageCounts,
        [conversationId]: (state.unreadMessageCounts[conversationId] || 0) + 1,
      },
    })),

  clearUnread: (conversationId) =>
    set((state) => ({
      unreadMessageCounts: {
        ...state.unreadMessageCounts,
        [conversationId]: 0,
      },
    })),

  getTotalUnread: () => {
    const counts = get().unreadMessageCounts;
    return Object.values(counts).reduce((sum, count) => sum + count, 0);
  },
}));

export default useChatStore;
