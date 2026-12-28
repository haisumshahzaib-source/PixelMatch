// ============================================================
// PixelMatch - Photographer Routes
// Browse profiles, portfolio management, package management, availability.
// ============================================================

const express = require("express");
const router = express.Router();
const photographerController = require("../controllers/photographer.controller");
const { authenticate, isPhotographer } = require("../middleware/auth.middleware");
const { upload, handleUploadError } = require("../middleware/upload.middleware");

router.get("/", photographerController.getAllPhotographers);
router.get("/browse", photographerController.getAllPhotographers);
router.get("/cities", photographerController.getCities);
router.get("/categories", photographerController.getCategories);
router.get("/equipment-categories", photographerController.getEquipmentCategories);
router.get("/me", authenticate, isPhotographer, photographerController.getMyProfile);
router.get("/me/completeness", authenticate, isPhotographer, photographerController.getMyCompleteness);
router.get("/profile/:id", photographerController.getPhotographerById);
router.put("/profile", authenticate, isPhotographer, photographerController.updatePhotographerProfile);
router.post("/verify", authenticate, isPhotographer, photographerController.submitVerification);
router.post("/verification/submit", authenticate, isPhotographer, photographerController.submitVerification);

// Portfolio
router.post("/portfolio", authenticate, isPhotographer, upload.single("image"), photographerController.addPortfolioItem);
router.delete("/portfolio/:itemId", authenticate, isPhotographer, photographerController.deletePortfolioItem);

// Service Packages
router.post("/packages", authenticate, isPhotographer, photographerController.upsertPackage);
router.put("/packages/:packageId", authenticate, isPhotographer, (req, res) => {
    req.body = { ...req.body, packageId: req.params.packageId };
    return photographerController.upsertPackage(req, res);
});
router.delete("/packages/:packageId", authenticate, isPhotographer, photographerController.deletePackage);

// Equipment (multipart; optional "image" file)
router.post("/equipment", authenticate, isPhotographer, upload.single("image"), handleUploadError, photographerController.addEquipment);
router.put("/equipment/:equipmentId", authenticate, isPhotographer, upload.single("image"), handleUploadError, photographerController.updateEquipment);
router.delete("/equipment/:equipmentId", authenticate, isPhotographer, photographerController.deleteEquipment);

// Availability Calendar
router.get("/availability/:photographerId", photographerController.getAvailability);
router.get("/availability/:photographerId/check", photographerController.checkAvailability);
router.post("/availability", authenticate, isPhotographer, photographerController.setAvailabilitySlot);
router.put("/availability/config", authenticate, isPhotographer, photographerController.updateWorkingConfig);

module.exports = router;
