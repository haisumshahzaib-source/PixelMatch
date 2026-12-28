// ============================================================
// PixelMatch - Socket Service (FR-7 Real-Time)
// Manages Socket.io connection lifecycle and event bindings.
// This is the single source of truth for WebSocket communication.
// ============================================================

import { io } from "socket.io-client";
import { STORAGE_KEYS, SOCKET_EVENTS } from "@/utils/constants/app.constant";

let socket = null;

/**
 * Initialises and returns the socket connection.
 * Attaches the JWT access token for server-side authentication.
 * Safe to call multiple times — returns existing connection if already open.
 */
export const connectSocket = () => {
  if (socket?.connected) return socket;

  const token = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);

  socket = io(import.meta.env.VITE_SOCKET_URL, {
    auth: { token },
    transports: ["websocket"],
    reconnectionAttempts: 5,
    reconnectionDelay: 2000,
  });

  socket.on(SOCKET_EVENTS.CONNECT, () => {
    console.info("[Socket] Connected:", socket.id);
  });

  socket.on(SOCKET_EVENTS.DISCONNECT, (reason) => {
    console.warn("[Socket] Disconnected:", reason);
  });

  socket.on("connect_error", (err) => {
    console.error("[Socket] Connection error:", err.message);
  });

  return socket;
};

/**
 * Disconnects the socket and clears the instance.
 * Call this on logout.
 */
export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};

/**
 * Returns the current socket instance without creating a new one.
 */
export const getSocket = () => socket;

/**
 * Joins a specific conversation room.
 * @param {string} conversationId
 */
export const joinConversation = (conversationId) => {
  if (!socket) return;
  socket.emit(SOCKET_EVENTS.JOIN_CONVERSATION, { conversationId });
};

/**
 * Emits a real-time text message.
 * @param {{ conversationId: string, content: string, senderId: string }} payload
 */
export const emitSendMessage = (payload) => {
  if (!socket) return;
  socket.emit(SOCKET_EVENTS.SEND_MESSAGE, payload);
};

/**
 * Emits a typing started event.
 * @param {string} conversationId
 */
export const emitTypingStart = (conversationId) => {
  if (!socket) return;
  socket.emit(SOCKET_EVENTS.TYPING_START, { conversationId });
};

/**
 * Emits a typing stopped event.
 * @param {string} conversationId
 */
export const emitTypingStop = (conversationId) => {
  if (!socket) return;
  socket.emit(SOCKET_EVENTS.TYPING_STOP, { conversationId });
};

/**
 * Subscribes to incoming messages in a conversation.
 * @param {Function} callback - receives the message object
 * @returns {Function} unsubscribe function
 */
export const onMessageReceived = (callback) => {
  if (!socket) return () => {};
  socket.on(SOCKET_EVENTS.RECEIVE_MESSAGE, callback);
  return () => socket.off(SOCKET_EVENTS.RECEIVE_MESSAGE, callback);
};
