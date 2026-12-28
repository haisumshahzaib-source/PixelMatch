const express = require("express");
const router = express.Router();
const postController = require("../controllers/post.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { upload, verifyMagicBytes, handleUploadError } = require("../middleware/upload.middleware");

// Feeds & public listing (sorted by createdAt desc, populated with author name and avatar)
router.get("/", postController.getFeedPosts);
router.get("/feed", postController.getFeedPosts);
router.get("/user/:userId", postController.getPostsByUser);

// Create post with validation and upload checks
router.post(
  "/",
  authenticate,
  upload.fields([{ name: "image", maxCount: 1 }, { name: "file", maxCount: 1 }]),
  handleUploadError,
  verifyMagicBytes,
  postController.createPost
);

router.post("/:id/like", authenticate, postController.likePost);
router.post("/:id/comment", authenticate, postController.addComment);
router.delete("/:id", authenticate, postController.deletePost);

module.exports = router;
