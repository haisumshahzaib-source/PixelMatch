// ============================================================
// PixelMatch - Category Controller
// Photography category CRUD operations.
// ============================================================

const Category = require("../models/Category");
const { logAdminAction } = require("../utils/auditLogger");

exports.getAllCategories = async (req, res) => {
    try {
        const categories = await Category.find({ isActive: true }).sort({ name: 1 });
        return res.status(200).json({ success: true, count: categories.length, data: categories });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch categories failed. " + error.message });
    }
};

exports.createCategory = async (req, res) => {
    try {
        const { name, description, icon } = req.body;
        if (!name) {
            return res.status(400).json({ success: false, message: "Category name is required." });
        }

        const category = await Category.create({ name, description: description || "", icon: icon || "" });
        await logAdminAction({
            action: "ADMIN_CREATE_CATEGORY",
            entityId: category._id,
            entityModel: "Category",
            actorId: req.user._id || req.user.id,
            changes: { name: category.name, description: category.description },
        });
        return res.status(201).json({ success: true, message: "Category created.", data: category });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Create category failed. " + error.message });
    }
};

exports.updateCategory = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, isActive } = req.body;
        const updateData = {};
        if (name !== undefined) updateData.name = name;
        if (description !== undefined) updateData.description = description;
        if (isActive !== undefined) updateData.isActive = isActive;

        const category = await Category.findByIdAndUpdate(
            id,
            updateData,
            { new: true, runValidators: true }
        );
        if (!category) {
            return res.status(404).json({ success: false, message: "Category not found." });
        }
        await logAdminAction({
            action: "ADMIN_UPDATE_CATEGORY",
            entityId: category._id,
            entityModel: "Category",
            actorId: req.user._id || req.user.id,
            changes: updateData,
        });
        return res.status(200).json({ success: true, message: "Category updated.", data: category });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Update category failed. " + error.message });
    }
};

exports.deleteCategory = async (req, res) => {
    try {
        const { id } = req.params;
        await Category.findByIdAndDelete(id);
        await logAdminAction({
            action: "ADMIN_DELETE_CATEGORY",
            entityId: id,
            entityModel: "Category",
            actorId: req.user._id || req.user.id,
        });
        return res.status(200).json({ success: true, message: "Category deleted." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Delete category failed. " + error.message });
    }
};


