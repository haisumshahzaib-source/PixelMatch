// ============================================================
// PixelMatch - Chat Routes (FR-7 Text Chat & Channels)
// Real-time conversations, channel messaging, and mood boards.
// ============================================================

const express = require("express");
const router = express.Router();
const chatController = require("../controllers/chat.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { upload } = require("../middleware/upload.middleware");

// ── FR-7 Booking Channel Chat Endpoints ─────────────────────────────────────
router.get(
  "/bookings/:bookingId/channels/:channelType/messages",
  authenticate,
  chatController.getChannelMessages
);

router.post(
  "/bookings/:bookingId/channels/:channelType/messages",
  authenticate,
  chatController.sendChannelMessage
);

router.get("/channels", authenticate, chatController.getInboxChannels);
router.post("/channels/:channelId/read", authenticate, chatController.markChannelRead);
router.get("/unread-count", authenticate, chatController.getUnreadCount);
router.post("/upload-image", authenticate, upload.single("image"), chatController.uploadChatImage);
router.post("/clear", authenticate, chatController.clearChat);

// ── Legacy REST Endpoints ───────────────────────────────────────────────────
router.get("/conversations", authenticate, chatController.getConversations);
router.post("/conversations", authenticate, chatController.getOrCreateConversation);
router.get("/messages/:conversationId", authenticate, chatController.getMessages);
router.post("/messages", authenticate, chatController.sendMessage);
router.post("/conversations/:conversationId/read", authenticate, chatController.markConversationRead);

module.exports = router;
