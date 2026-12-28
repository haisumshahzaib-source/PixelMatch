// ============================================================
// PixelMatch - useChat Hook (FR-7)
// Manages conversation list, message history, and socket events.
// ============================================================

import { useState, useEffect, useCallback, useRef } from "react";
import { getMyConversations, getConversationMessages, markConversationAsRead } from "@/services/chat/chat-api.service";
import {
  connectSocket,
  joinConversation,
  emitSendMessage,
  emitTypingStart,
  emitTypingStop,
  onMessageReceived,
  disconnectSocket,
} from "@/services/chat/socket.service";

export function useChat() {
  const [conversations, setConversations]     = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages]               = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError]                     = useState(null);
  const typingTimerRef                        = useRef(null);

  // Connect socket on mount; disconnect on unmount
  useEffect(() => {
    const socket = connectSocket();
    const unsubscribe = onMessageReceived((message) => {
      setMessages((prev) => [...prev, message]);
    });
    return () => {
      unsubscribe();
      disconnectSocket();
    };
  }, []);

  const fetchConversations = useCallback(async () => {
    setLoadingConversations(true);
    try {
      const response = await getMyConversations();
      setConversations(response.data.conversations || []);
    } catch {
      setError("Failed to load conversations.");
    } finally {
      setLoadingConversations(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  const openConversation = useCallback(async (conversationId) => {
    setActiveConversationId(conversationId);
    setLoadingMessages(true);
    setMessages([]);
    try {
      joinConversation(conversationId);
      const response = await getConversationMessages(conversationId);
      setMessages(response.data.messages || []);
      await markConversationAsRead(conversationId);
    } catch {
      setError("Failed to load messages.");
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const sendMessage = useCallback((content) => {
    if (!activeConversationId || !content.trim()) return;
    emitSendMessage({ conversationId: activeConversationId, content });
  }, [activeConversationId]);

  const handleTypingStart = useCallback(() => {
    if (!activeConversationId) return;
    emitTypingStart(activeConversationId);
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      emitTypingStop(activeConversationId);
    }, 2000);
  }, [activeConversationId]);

  return {
    conversations,
    activeConversationId,
    messages,
    loadingConversations,
    loadingMessages,
    error,
    fetchConversations,
    openConversation,
    sendMessage,
    handleTypingStart,
  };
}
