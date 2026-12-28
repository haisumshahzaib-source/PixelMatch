const express = require("express");
const { authenticate } = require("../middleware/auth.middleware");
const { upload, handleUploadError } = require("../middleware/upload.middleware");
const moodBoardController = require("../controllers/moodBoard.controller");

const router = express.Router();

router.use(authenticate);

router.get("/:bookingId", moodBoardController.getBoard);
router.post("/:bookingId/upload", upload.array("images", 30), handleUploadError, moodBoardController.uploadImages);
router.get("/:bookingId/images/:imageId/stream", moodBoardController.streamImage);
router.delete("/:bookingId/images/:imageId", moodBoardController.deleteImage);
router.put("/:bookingId/images/:imageId", moodBoardController.updateImage);
router.put("/:bookingId/reorder", moodBoardController.reorderImages);
router.post("/:bookingId/share", moodBoardController.shareBoard);

router.post("/:bookingId/comments", moodBoardController.addBoardComment);
router.get("/:bookingId/comments", moodBoardController.getBoardComments);
router.post("/:bookingId/images/:imageId/comments", moodBoardController.addImageComment);
router.post("/:bookingId/images/:imageId/retry-ai", moodBoardController.retryImageAiAnalysis);

module.exports = router;
