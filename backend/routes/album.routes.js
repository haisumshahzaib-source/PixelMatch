// ============================================================
// PixelMatch - Album Routes (UC-9, FR-8, FR-9)
// Album viewing, photo deliverables upload, favorites,
// delivery confirmation, and full-resolution bundle download.
// ============================================================

const express = require("express");
const router = express.Router();
const albumController = require("../controllers/album.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { upload, handleUploadError } = require("../middleware/upload.middleware");
const { validate, albumOrderSchema } = require("../middleware/validate.middleware");

router.get("/:bookingId", authenticate, albumController.getAlbum);
router.post(
  "/:bookingId/photos",
  authenticate,
  upload.array("photos", 50),
  handleUploadError,
  albumController.uploadPhotos
);
router.post("/:bookingId/sort", authenticate, albumController.sortAlbum);
router.put("/:bookingId/order", authenticate, validate(albumOrderSchema), albumController.updateAlbumOrder);
router.post("/:bookingId/deliver", authenticate, albumController.deliverAlbum);
router.patch("/:bookingId/photos/:photoId/favorite", authenticate, albumController.toggleFavoritePhoto);
router.post("/:bookingId/confirm", authenticate, albumController.confirmDelivery);
router.get("/:bookingId/download", authenticate, albumController.downloadAlbum);

module.exports = router;
