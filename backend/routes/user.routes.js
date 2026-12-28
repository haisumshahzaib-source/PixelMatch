// ============================================================
// PixelMatch - User Profile Routes (Hardened)
// Profile updates, avatar uploads, and role switching.
// ============================================================

const express = require("express");
const router = express.Router();
const userController = require("../controllers/user.controller");
const { authenticate, authorize } = require("../middleware/auth.middleware");
const { upload, verifyMagicBytes, handleUploadError } = require("../middleware/upload.middleware");
const { validate, updateProfileSchema } = require("../middleware/validate.middleware");

router.put("/profile", authenticate, validate(updateProfileSchema), userController.updateProfile);
router.get("/public/:id", userController.getPublicProfile);
router.post(
  "/avatar",
  authenticate,
  upload.fields([{ name: "avatar", maxCount: 1 }, { name: "image", maxCount: 1 }]),
  handleUploadError,
  verifyMagicBytes,
  userController.uploadAvatar
);
router.delete("/avatar", authenticate, userController.removeAvatar);
router.delete("/me", authenticate, userController.deactivateAccount);
router.get("/suggestions", authenticate, userController.getSuggestions);        // people to follow
router.get("/me/saved", authenticate, userController.getSaved);                // bookmarks
router.post("/me/saved/photographers/:id", authenticate, userController.savePhotographer);
router.delete("/me/saved/photographers/:id", authenticate, userController.unsavePhotographer);
router.post("/me/saved/posts/:id", authenticate, userController.savePost);
router.delete("/me/saved/posts/:id", authenticate, userController.unsavePost);
router.get("/:id/social", authenticate, userController.getSocialSummary);       // counts (":id" may be "me")
router.get("/:id/followers", authenticate, userController.getFollowers);
router.get("/:id/following", authenticate, userController.getFollowing);
router.post("/:id/follow", authenticate, userController.followUser);
router.delete("/:id/follow", authenticate, userController.unfollowUser);
router.post("/switch-role", authenticate, authorize("photographer"), userController.switchActiveRole);
router.post("/switch-mode", authenticate, userController.switchMode);

module.exports = router;
