// ============================================================
// PixelMatch - Category Routes
// Photography category listing and admin management.
// ============================================================

const express = require("express");
const router = express.Router();
const categoryController = require("../controllers/category.controller");
const { authenticate, isAdmin } = require("../middleware/auth.middleware");

router.get("/", categoryController.getAllCategories);
router.post("/", authenticate, isAdmin, categoryController.createCategory);
router.patch("/:id", authenticate, isAdmin, categoryController.updateCategory);
router.put("/:id", authenticate, isAdmin, categoryController.updateCategory);
router.delete("/:id", authenticate, isAdmin, categoryController.deleteCategory);

module.exports = router;
