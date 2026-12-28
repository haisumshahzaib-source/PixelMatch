// ============================================================
// PixelMatch - AI Routes
// Image analysis and photographer recommendations (Python AI microservice).
// ============================================================

const express = require("express");
const router = express.Router();
const aiController = require("../controllers/ai.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { upload, handleUploadError } = require("../middleware/upload.middleware");
const { aiRateLimiter } = require("../middleware/rate-limit.middleware");

router.get("/health", authenticate, aiController.health);
router.post("/analyze-image", authenticate, aiRateLimiter, upload.single("image"), handleUploadError, aiController.analyzeImage);
router.post("/recommend-photographers", authenticate, aiRateLimiter, upload.single("image"), handleUploadError, aiController.recommendPhotographers);

module.exports = router;
