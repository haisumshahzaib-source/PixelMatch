// ============================================================
// PixelMatch - Print Store Routes (FR-8)
// Public browse + photographer management endpoints.
// ============================================================

const express = require("express");
const router  = express.Router();
const printStoreController = require("../controllers/printStore.controller");
const { authenticate, isPhotographer } = require("../middleware/auth.middleware");
const { upload, handleUploadError } = require("../middleware/upload.middleware");

// ── Public ───────────────────────────────────────────────────
router.get("/browse", printStoreController.getPublicStore);

// ── Photographer-only (BR-2) ─────────────────────────────────
// handleUploadError turns invalid formats / oversized files into a 400 (UC-8 exceptions)
router.get("/mine",             authenticate, isPhotographer, printStoreController.getMyPrints);
router.post("/",                authenticate, isPhotographer, upload.single("image"), handleUploadError, printStoreController.createPrint);
router.put("/:id",              authenticate, isPhotographer, upload.single("image"), handleUploadError, printStoreController.updatePrint);
router.patch("/:id/publish",    authenticate, isPhotographer, printStoreController.publishPrint);
router.patch("/:id/unpublish",  authenticate, isPhotographer, printStoreController.unpublishPrint);
router.delete("/:id",           authenticate, isPhotographer, printStoreController.deletePrint);
router.post("/:id/order",       authenticate, printStoreController.createOrderInquiry);

module.exports = router;
