// ============================================================
// PixelMatch - Photographer Controller (FR-2, FR-3, FR-4)
// Photographer profiles, portfolios, equipment, pricing packages,
// availability calendars, and client search/filtering.
// ============================================================

const PhotographerProfile = require("../models/PhotographerProfile");
const { ensurePhotographerProfile } = require("../utils/ensurePhotographerProfile");
const User = require("../models/User");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const { uploadToCloudinary, deleteFromCloudinary, streamUploadToCloudinary } = require("../utils/cloudinaryUploader");
const { EQUIPMENT_CATEGORIES } = require("../utils/constants");
const { refreshCompleteness, computeProfileCompleteness } = require("../utils/profileCompleteness");

// Best-effort Cloudinary cleanup: a failed delete must never fail the request.
const safeDeleteImage = async (publicId) => {
    if (!publicId) return;
    try { await deleteFromCloudinary(publicId); } catch (e) { console.warn("[Cloudinary] delete failed:", e.message); }
};

// ------------------------------------------------------------
// Search & Filter Photographers (FR-4)
// ------------------------------------------------------------
exports.getAllPhotographers = async (req, res) => {
    try {
        const {
            search,
            category,
            city,
            lat,
            latitude,
            lng,
            longitude,
            radius, // in kilometers, default 50
            minRate,
            maxRate,
            minPrice,
            maxPrice,
            minRating,
            minExperience,
            experience,
            date,
            isVerified,
            sortBy,
            sort,
            page = 1,
            limit = 20,
        } = req.query;

        let query = {};
        
        // Location filter (city)
        if (city && city !== 'All') {
            query["location.city"] = new RegExp(city, "i");
        }

        // Geospatial radius filter (T4.1)
        const searchLat = Number(lat || latitude);
        const searchLng = Number(lng || longitude);
        if (!isNaN(searchLat) && !isNaN(searchLng)) {
            const radiusKm = Number(radius) || 50;
            const radiusRadians = radiusKm / 6378.1; // Earth radius in km
            query["location.geo"] = {
                $geoWithin: {
                    $centerSphere: [[searchLng, searchLat], radiusRadians],
                },
            };
        }

        // Category / Specialization filter (supports singular and plural matching)
        if (category && category !== 'All') {
            const cleanCat = category.trim().replace(/s$/i, '');
            query.categories = { $regex: new RegExp(`^${cleanCat}s?$`, "i") };
        }

        // Price range filter (supports minPrice/maxPrice and minRate/maxRate)
        const effectiveMinPrice = minPrice || minRate;
        const effectiveMaxPrice = maxPrice || maxRate;
        if (effectiveMinPrice || effectiveMaxPrice) {
            query.basePrice = {};
            if (effectiveMinPrice) query.basePrice.$gte = Number(effectiveMinPrice);
            if (effectiveMaxPrice) query.basePrice.$lte = Number(effectiveMaxPrice);
        }

        // Rating filter
        if (minRating) {
            query.averageRating = { $gte: Number(minRating) };
        }

        // Experience filter (T4.1)
        const exp = Number(minExperience || experience);
        if (!isNaN(exp) && exp > 0) {
            query.experience = { $gte: exp };
        }

        // FR-4 / FR-13 Business Rule: Only Admin-approved photographers shall appear
        // in search results and receive booking requests.
        if (isVerified === "false") {
            // allow unverified explicitly (used by Admin tooling)
        } else {
            query.verificationStatus = "VERIFIED";
        }

        let profiles = await PhotographerProfile.find(query)
            .populate({
                path: "user",
                select: "fullName email avatar phone location rating isActive isSuspended isBlocked",
                match: { isActive: { $ne: false }, isSuspended: { $ne: true }, isBlocked: { $ne: true } },
            });

        // Filter out inactive / suspended / blocked user accounts
        profiles = profiles.filter((p) => p.user !== null);

        // Availability date filtering via consolidated availability service (T3.3)
        if (date) {
            const { batchCheckAvailability } = require("../services/availability.service");
            const photoUserIds = profiles.map((p) => p.user?._id).filter(Boolean);
            const availableUserIds = await batchCheckAvailability({
                photographerIds: photoUserIds,
                date,
            });
            profiles = profiles.filter((p) => availableUserIds.has(String(p.user?._id)));
        }

        // Search term filter (full name, bio, categories, city)
        if (search) {
            const term = search.toLowerCase();
            profiles = profiles.filter((p) => {
                const fullName = (p.user?.fullName || "").toLowerCase();
                const bio = (p.bio || "").toLowerCase();
                const cityStr = (p.location?.city || "").toLowerCase();
                const catStr = (p.categories || []).join(" ").toLowerCase();
                return fullName.includes(term) || bio.includes(term) || catStr.includes(term) || cityStr.includes(term);
            });
        }

        // Sorting (T4.1)
        const sortKey = (sortBy || sort || "").toLowerCase();
        if (sortKey === "price_asc" || sortKey === "price_low") {
            profiles.sort((a, b) => (a.basePrice || 0) - (b.basePrice || 0));
        } else if (sortKey === "price_desc" || sortKey === "price_high") {
            profiles.sort((a, b) => (b.basePrice || 0) - (a.basePrice || 0));
        } else if (sortKey === "rating_desc" || sortKey === "rating") {
            profiles.sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0));
        } else if (sortKey === "experience_desc" || sortKey === "experience") {
            profiles.sort((a, b) => (b.experience || 0) - (a.experience || 0));
        } else if (sortKey === "newest") {
            profiles.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        } else {
            profiles.sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0) || (a.basePrice || 0) - (b.basePrice || 0));
        }

        // Pagination (T4.1)
        const total = profiles.length;
        const pageNum = Math.max(1, parseInt(page) || 1);
        const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
        const totalPages = Math.ceil(total / limitNum) || 1;
        const startIndex = (pageNum - 1) * limitNum;
        const paginatedProfiles = profiles.slice(startIndex, startIndex + limitNum);

        return res.status(200).json({
            success: true,
            count: paginatedProfiles.length,
            total,
            page: pageNum,
            totalPages,
            data: paginatedProfiles,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch photographers. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Dynamic List of Cities (FR-4)
// ------------------------------------------------------------
exports.getCities = async (req, res) => {
    try {
        const dbCities = await PhotographerProfile.distinct("location.city", {
            "location.city": { $exists: true, $ne: "" }
        });

        const defaultCities = [
            "Islamabad", "Lahore", "Karachi", "Rawalpindi", "Peshawar",
            "Faisalabad", "Multan", "Quetta", "Sialkot", "Gujranwala"
        ];

        const combined = Array.from(new Set([...dbCities.map(c => String(c).trim()), ...defaultCities]))
            .filter(Boolean)
            .sort();

        return res.status(200).json({
            success: true,
            count: combined.length,
            data: combined,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch cities. " + error.message });
    }
};

// ------------------------------------------------------------
// Get List of Active Categories from Category Collection (FR-4)
// ------------------------------------------------------------
exports.getCategories = async (req, res) => {
    try {
        const Category = require("../models/Category");
        const categories = await Category.find({ isActive: true }).sort({ name: 1 });
        const categoryNames = categories.map((c) => c.name);

        return res.status(200).json({
            success: true,
            count: categoryNames.length,
            data: categoryNames,
            categories,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch categories. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Single Photographer Detailed Profile (FR-2)
// ------------------------------------------------------------
exports.getPhotographerById = async (req, res) => {
    try {
        const { id } = req.params;

        const mongoose = require("mongoose");
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }

        const profile = await PhotographerProfile.findById(id)
            .populate("user", "fullName email avatar phone address rating totalReviews followers following");

        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }

        return res.status(200).json({
            success: true,
            data: profile,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch profile. " + error.message });
    }
};

// ------------------------------------------------------------
// Update Photographer Profile (FR-2)
// ------------------------------------------------------------

// Business rule lives in utils/profileCompleteness.js (shared with the setup checklist).
exports.computeProfileCompleteness = computeProfileCompleteness;

exports.updatePhotographerProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        const {
            bio,
            experience,
            categories,
            specialties, // accept both for compatibility
            basePrice,
            priceDescription,
            location,
            phone,
            socialLinks,
            fullName, // Add fullName extraction
            packages,
            equipment,
        } = req.body;

        if (fullName) {
            await User.findByIdAndUpdate(userId, { fullName });
        }

        // Resolve categories from either field name
        const resolvedCategories = categories || specialties;

        if (resolvedCategories !== undefined) {
            const catList = Array.isArray(resolvedCategories)
                ? resolvedCategories
                : (typeof resolvedCategories === "string" ? resolvedCategories.split(",").map((s) => s.trim()) : []);

            if (catList.length > 0) {
                const Category = require("../models/Category");
                const activeCategories = await Category.find({ isActive: true }).select("name");
                if (activeCategories && activeCategories.length > 0) {
                    const activeNames = new Set(activeCategories.map((c) => c.name.toLowerCase()));
                    const invalid = catList.filter((c) => !activeNames.has(String(c).trim().toLowerCase()));

                    if (invalid.length > 0) {
                        return res.status(400).json({
                            success: false,
                            message: `Invalid categories: ${invalid.join(", ")}. Please choose from active platform categories.`,
                            activeCategories: activeCategories.map((c) => c.name),
                        });
                    }
                }
            }
        }

        
        const roleVal = req.body.currentRole || req.body.role;
        let locVal = location;
        if (location && (location.coordinates || location.geo)) {
            const lng = location.coordinates?.lng || location.geo?.coordinates?.[0] || 73.0479;
            const lat = location.coordinates?.lat || location.geo?.coordinates?.[1] || 33.6844;
            locVal = {
                ...location,
                geo: { type: "Point", coordinates: [lng, lat] },
            };
        }

        const profile = await PhotographerProfile.findOneAndUpdate(
            { user: userId },
            {
                ...(bio                 !== undefined && { bio }),
                ...(experience          !== undefined && { experience }),
                ...(resolvedCategories               && { categories: resolvedCategories }),
                ...(basePrice           !== undefined && { basePrice }),
                ...(priceDescription                 && { priceDescription }),
                ...(phone                            && { phone }),
                ...(locVal                          && { location: locVal }),
                ...(roleVal                          && { currentRole: roleVal }),
                ...(socialLinks                      && { socialLinks }),
                ...(packages                         && { packages }),
                ...(equipment                        && { equipment }),
            },
            { new: true, upsert: true, runValidators: true }
        ).populate("user", "-password");

        const completeness = await refreshCompleteness(profile, profile.user);

        return res.status(200).json({
            success: true,
            message: "Photographer profile updated successfully.",
            data: profile,
            completeness,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Profile update failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Portfolio Management: Add Image (FR-2)
// ------------------------------------------------------------
exports.addPortfolioItem = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: "Image file is required for portfolio." });
        }

        const { title, category, description } = req.body;
        const uploadResult = await streamUploadToCloudinary(req.file.buffer, "pixelmatch/portfolio");

        const profile = await PhotographerProfile.findOne({ user: req.user.id });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }

        const newItem = {
            url: uploadResult.secure_url,
            publicId: uploadResult.public_id,
            title: title || "Untitled Photo",
            category: category || "General",
            description: description || "",
        };

        profile.portfolio.push(newItem);
        await profile.save();
        await refreshCompleteness(profile);

        return res.status(201).json({
            success: true,
            message: "Portfolio item added successfully.",
            data: profile.portfolio,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to add portfolio item. " + error.message });
    }
};

// ------------------------------------------------------------
// Portfolio Management: Delete Image
// ------------------------------------------------------------
exports.deletePortfolioItem = async (req, res) => {
    try {
        const { itemId } = req.params;
        const profile = await PhotographerProfile.findOne({ user: req.user.id });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }

        const item = profile.portfolio.id(itemId);
        if (!item) {
            return res.status(404).json({ success: false, message: "Portfolio item not found." });
        }

        await safeDeleteImage(item.publicId);

        item.deleteOne();
        await profile.save();
        await refreshCompleteness(profile);

        return res.status(200).json({
            success: true,
            message: "Portfolio item deleted.",
            data: profile.portfolio,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Delete failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Service Packages: Add/Update (FR-3)
// ------------------------------------------------------------
exports.upsertPackage = async (req, res) => {
    try {
        const { title, description, price, durationHours, deliverables, packageId } = req.body;
        const profile = await PhotographerProfile.findOne({ user: req.user.id });

        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }

        if (packageId) {
            const pkg = profile.packages.id(packageId);
            if (!pkg) return res.status(404).json({ success: false, message: "Package not found." });
            pkg.title = title || pkg.title;
            pkg.description = description || pkg.description;
            pkg.price = price !== undefined ? price : pkg.price;
            pkg.durationHours = durationHours !== undefined ? durationHours : pkg.durationHours;
            pkg.deliverables = deliverables || pkg.deliverables;
        } else {
            if (!title || !String(title).trim() || price === undefined || price === "" || Number.isNaN(Number(price))) {
                return res.status(400).json({ success: false, message: "Package title and a numeric price are required." });
            }
            profile.packages.push({ title, description, price, durationHours, deliverables });
        }

        await profile.save();
        const completeness = await refreshCompleteness(profile);

        return res.status(200).json({
            success: true,
            message: packageId ? "Package updated." : "Package created.",
            data: profile.packages,
            completeness,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Package save failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Service Packages: Delete (FR-3)
// ------------------------------------------------------------
exports.deletePackage = async (req, res) => {
    try {
        const profile = await PhotographerProfile.findOne({ user: req.user.id });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }
        const pkg = profile.packages.id(req.params.packageId);
        if (!pkg) return res.status(404).json({ success: false, message: "Package not found." });

        pkg.deleteOne();
        await profile.save();
        const completeness = await refreshCompleteness(profile);

        return res.status(200).json({ success: true, message: "Package deleted.", data: profile.packages, completeness });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Package delete failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Equipment: categories for the dropdown
// ------------------------------------------------------------
exports.getEquipmentCategories = (req, res) => {
    return res.status(200).json({ success: true, data: EQUIPMENT_CATEGORIES });
};

// Multipart bodies send everything as strings; accept "a, b" or ["a","b"].
const parseSpecs = (specs) => {
    if (specs === undefined) return undefined;
    if (Array.isArray(specs)) return specs.map((s) => String(s).trim()).filter(Boolean);
    const str = String(specs).trim();
    if (!str) return [];
    if (str.startsWith("[")) {
        try { return parseSpecs(JSON.parse(str)); } catch (_) { /* fall through */ }
    }
    return str.split(",").map((s) => s.trim()).filter(Boolean);
};

const validateEquipmentInput = ({ name, category }, { partial }) => {
    if (!partial || name !== undefined) {
        if (!name || !String(name).trim()) return "Equipment name is required.";
        if (String(name).trim().length > 120) return "Equipment name must be 120 characters or fewer.";
    }
    if (!partial || category !== undefined) {
        if (!category || !EQUIPMENT_CATEGORIES.includes(category)) {
            return `Category must be one of: ${EQUIPMENT_CATEGORIES.join(", ")}.`;
        }
    }
    return null;
};

// ------------------------------------------------------------
// Equipment: Create (multipart, optional "image" file)
// New items go to the top of the list.
// ------------------------------------------------------------
exports.addEquipment = async (req, res) => {
    try {
        const { name, category, brand, notes, specs } = req.body;
        const invalid = validateEquipmentInput({ name, category }, { partial: false });
        if (invalid) return res.status(400).json({ success: false, message: invalid });

        const profile = await PhotographerProfile.findOne({ user: req.user.id });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }

        let image = { url: null, publicId: null };
        if (req.file) {
            const uploaded = await streamUploadToCloudinary(req.file.buffer, "pixelmatch/equipment", 800, 85);
            image = { url: uploaded.secure_url, publicId: uploaded.public_id || null };
        }

        profile.equipment.unshift({
            name:     String(name).trim(),
            category,
            brand:    (brand || "").trim(),
            notes:    (notes || "").trim(),
            specs:    parseSpecs(specs) || [],
            image,
        });
        await profile.save();
        const completeness = await refreshCompleteness(profile);

        return res.status(201).json({
            success: true,
            message: "Equipment added.",
            data: profile.equipment[0],
            equipment: profile.equipment,
            completeness,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to add equipment. " + error.message });
    }
};

// ------------------------------------------------------------
// Equipment: Update (multipart, optional new "image" file,
// or removeImage=true to clear the current one)
// ------------------------------------------------------------
exports.updateEquipment = async (req, res) => {
    try {
        const { name, category, brand, notes, specs, removeImage } = req.body;
        const invalid = validateEquipmentInput({ name, category }, { partial: true });
        if (invalid) return res.status(400).json({ success: false, message: invalid });

        const profile = await PhotographerProfile.findOne({ user: req.user.id });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }
        const item = profile.equipment.id(req.params.equipmentId);
        if (!item) return res.status(404).json({ success: false, message: "Equipment not found." });

        if (name !== undefined)     item.name = String(name).trim();
        if (category !== undefined) item.category = category;
        if (brand !== undefined)    item.brand = String(brand).trim();
        if (notes !== undefined)    item.notes = String(notes).trim();
        const parsedSpecs = parseSpecs(specs);
        if (parsedSpecs !== undefined) item.specs = parsedSpecs;

        const oldPublicId = item.image && item.image.publicId;
        if (req.file) {
            const uploaded = await streamUploadToCloudinary(req.file.buffer, "pixelmatch/equipment", 800, 85);
            item.image = { url: uploaded.secure_url, publicId: uploaded.public_id || null };
            await safeDeleteImage(oldPublicId);
        } else if (removeImage === true || removeImage === "true") {
            item.image = { url: null, publicId: null };
            await safeDeleteImage(oldPublicId);
        }

        await profile.save();
        const completeness = await refreshCompleteness(profile);

        return res.status(200).json({
            success: true,
            message: "Equipment updated.",
            data: item,
            equipment: profile.equipment,
            completeness,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to update equipment. " + error.message });
    }
};

// ------------------------------------------------------------
// Equipment: Delete
// ------------------------------------------------------------
exports.deleteEquipment = async (req, res) => {
    try {
        const profile = await PhotographerProfile.findOne({ user: req.user.id });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }
        const item = profile.equipment.id(req.params.equipmentId);
        if (!item) return res.status(404).json({ success: false, message: "Equipment not found." });

        const publicId = item.image && item.image.publicId;
        item.deleteOne();
        await profile.save();
        await safeDeleteImage(publicId);
        const completeness = await refreshCompleteness(profile);

        return res.status(200).json({
            success: true,
            message: "Equipment removed.",
            equipment: profile.equipment,
            completeness,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to delete equipment. " + error.message });
    }
};

// ------------------------------------------------------------
// Profile completeness checklist for the signed-in photographer.
// Powers the "Complete your profile" guide on web + mobile.
// ------------------------------------------------------------
exports.getMyCompleteness = async (req, res) => {
    try {
        const profile = await PhotographerProfile.findOne({ user: req.user.id });
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }
        const completeness = await refreshCompleteness(profile, req.user);
        return res.status(200).json({ success: true, data: completeness });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to compute profile completeness. " + error.message });
    }
};

// ------------------------------------------------------------
// Availability Calendar Management (FR-3)
// ------------------------------------------------------------
exports.getAvailability = async (req, res) => {
    try {
        const { photographerId } = req.params;
        const { resolvePhotographerUserId } = require("../utils/helpers");
        const resolvedId = await resolvePhotographerUserId(photographerId);
        if (!resolvedId) return res.status(404).json({ success: false, message: "Photographer not found." });

        let calendar = await AvailabilityCalendar.findOne({ photographer: resolvedId }).populate({
            path: "dates.bookingId",
            select: "client eventDate eventType startTime status notes location duration",
            populate: { path: "client", select: "fullName email avatar phone" },
        });
        if (!calendar) {
            calendar = {
                photographer: resolvedId,
                dates: [],
                workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
                workingHours: { startTime: "09:00", endTime: "18:00" },
            };
        }
        return res.status(200).json({ success: true, data: calendar });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch availability failed. " + error.message });
    }
};

exports.setAvailabilitySlot = async (req, res) => {
    try {
        const { date, status, startTime, endTime, notes } = req.body;
        const photographerId = req.user.id;

        if (!date) {
            return res.status(400).json({ success: false, message: "Date is required." });
        }

        const parsedDate = new Date(date);
        if (isNaN(parsedDate.getTime())) {
            return res.status(400).json({ success: false, message: "Invalid date format." });
        }

        let targetDateStr;
        if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) {
            targetDateStr = date.substring(0, 10);
        } else {
            targetDateStr = parsedDate.toISOString().split("T")[0];
        }
        const todayStr = new Date().toISOString().split("T")[0];

        // Past dates rejected (T3.2)
        if (targetDateStr < todayStr) {
            return res.status(400).json({
                success: false,
                message: `Cannot set availability for past dates (${targetDateStr} < today ${todayStr}).`,
            });
        }

        // Validate status enum
        const validStatuses = ["available", "blocked", "booked", "on-hold", "reset"];
        if (status && !validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Invalid status '${status}'. Must be one of: ${validStatuses.join(", ")}`,
            });
        }

        // Validate time slot format if provided
        const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
        if (startTime && !timeRegex.test(startTime)) {
            return res.status(400).json({
                success: false,
                message: "startTime must be in 24-hour HH:MM format.",
            });
        }
        if (endTime && !timeRegex.test(endTime)) {
            return res.status(400).json({
                success: false,
                message: "endTime must be in 24-hour HH:MM format.",
            });
        }
        if (startTime && endTime && startTime >= endTime) {
            return res.status(400).json({
                success: false,
                message: "startTime must be earlier than endTime.",
            });
        }

        let calendar = await AvailabilityCalendar.findOne({ photographer: photographerId });
        if (!calendar) {
            calendar = new AvailabilityCalendar({
                photographer: photographerId,
                dates: [],
            });
        }

        const existingSlot = calendar.dates.find((d) => {
            const dStr = new Date(d.date).toISOString().split("T")[0];
            return dStr === targetDateStr;
        });

        // Overlaps & booked dates rejected (T3.2)
        if (existingSlot && existingSlot.status === "booked") {
            return res.status(400).json({
                success: false,
                message: "Cannot manually modify a date that is already marked as booked.",
            });
        }

        // Active slot hold protection (DEF-01)
        const SlotHold = require("../models/SlotHold");
        const activeHold = await SlotHold.findOne({
            photographer: photographerId,
            date: targetDateStr,
            expiresAt: { $gt: new Date() },
        });
        if (activeHold && status !== "on-hold") {
            return res.status(409).json({
                success: false,
                message: "Cannot modify a date that currently has an active slot hold.",
            });
        }

        calendar.dates = calendar.dates.filter((d) => {
            const dStr = new Date(d.date).toISOString().split("T")[0];
            return dStr !== targetDateStr;
        });

        if (status && status !== "reset") {
            calendar.dates.push({
                date: new Date(targetDateStr + "T00:00:00.000Z"),
                status,
                startTime: startTime || null,
                endTime: endTime || null,
                notes: notes || "",
            });
        }

        await calendar.save();

        return res.status(200).json({
            success: true,
            message: "Availability date updated.",
            data: calendar,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Set availability failed. " + error.message });
    }
};

exports.updateWorkingConfig = async (req, res) => {
    try {
        const { workingDays, workingHours } = req.body;
        const photographerId = req.user.id;

        const VALID_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
        if (workingDays !== undefined) {
            if (!Array.isArray(workingDays) || workingDays.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "workingDays must be a non-empty array of valid day names.",
                });
            }
            const invalidDay = workingDays.find((d) => !VALID_DAYS.includes(d));
            if (invalidDay) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid working day '${invalidDay}'. Must be one of: ${VALID_DAYS.join(", ")}`,
                });
            }
        }

        if (workingHours !== undefined) {
            const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
            if (workingHours.startTime && !timeRegex.test(workingHours.startTime)) {
                return res.status(400).json({
                    success: false,
                    message: "workingHours.startTime must be in HH:MM format.",
                });
            }
            if (workingHours.endTime && !timeRegex.test(workingHours.endTime)) {
                return res.status(400).json({
                    success: false,
                    message: "workingHours.endTime must be in HH:MM format.",
                });
            }
            if (workingHours.startTime && workingHours.endTime && workingHours.startTime >= workingHours.endTime) {
                return res.status(400).json({
                    success: false,
                    message: "workingHours.startTime must be earlier than workingHours.endTime.",
                });
            }
        }

        let calendar = await AvailabilityCalendar.findOne({ photographer: photographerId });
        if (!calendar) {
            calendar = new AvailabilityCalendar({
                photographer: photographerId,
                dates: [],
            });
        }

        if (workingDays) calendar.workingDays = workingDays;
        if (workingHours) {
            calendar.workingHours = {
                startTime: workingHours.startTime || calendar.workingHours?.startTime || "09:00",
                endTime: workingHours.endTime || calendar.workingHours?.endTime || "18:00",
            };
        }

        await calendar.save();

        return res.status(200).json({
            success: true,
            message: "Working schedule updated.",
            data: calendar,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Update schedule failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Check Real-Time Availability (T3.3)
// ------------------------------------------------------------
exports.checkAvailability = async (req, res) => {
    try {
        const { photographerId } = req.params;
        const { date, startTime, endTime, duration } = req.query;

        if (!date) {
            return res.status(400).json({ success: false, message: "Date query parameter is required." });
        }

        const { resolvePhotographerUserId } = require("../utils/helpers");
        const resolvedId = await resolvePhotographerUserId(photographerId);
        if (!resolvedId) {
            return res.status(404).json({ success: false, message: "Photographer not found." });
        }

        const { isAvailable } = require("../services/availability.service");
        const result = await isAvailable({
            photographerId: resolvedId,
            date,
            startTime,
            endTime,
            duration: duration ? Number(duration) : undefined,
        });

        return res.status(200).json({
            success: true,
            data: result,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Check availability failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Get Own Profile — authenticated photographer (FR-2)
// ------------------------------------------------------------
exports.getMyProfile = async (req, res) => {
    try {
        const load = () => PhotographerProfile.findOne({ user: req.user.id })
            .populate("user", "fullName email avatar phone role");
        let profile = await load();
        if (!profile) {
            // Older accounts can be in photographer mode without a profile: create the empty one now.
            const basic = await User.findById(req.user.id).select("_id role activeMode photographerProfile").lean();
            const { repaired } = await ensurePhotographerProfile(basic);
            if (repaired) profile = await load();
        }

        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found. Please complete your profile setup." });
        }

        return res.status(200).json({ success: true, data: profile });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to fetch profile. " + error.message });
    }
};



// ------------------------------------------------------------
// Submit Profile for Admin Verification (FR-2, FR-13, UC-2)
// ------------------------------------------------------------
exports.submitVerification = async (req, res) => {
    try {
        const userId = req.user.id || req.user._id;
        const profile = await PhotographerProfile.findOne({ user: userId }).populate("user", "phone");
        if (!profile) {
            return res.status(404).json({ success: false, message: "Photographer profile not found." });
        }

        // T2.3 Completeness Gate: the stored flag follows the 7-step setup checklist
        // (utils/profileCompleteness); the basic rule below is still enough to submit.
        if (!profile.isProfileComplete && !computeProfileCompleteness(profile)) {
            return res.status(400).json({
                success: false,
                message: "Incomplete profile: You must complete your bio, categories, city location, contact phone, and pricing before submitting for verification.",
            });
        }

        const { documents, note } = req.body;
        if (documents && Array.isArray(documents)) {
            profile.verificationDocuments = profile.verificationDocuments || [];
            profile.verificationDocuments.push(...documents);
        }
        if (note) {
            profile.verificationNote = note;
        }

        profile.verificationStatus = "PENDING";
        profile.verificationSubmittedAt = new Date();
        await profile.save();

        return res.status(200).json({
            success: true,
            message: "Verification request submitted successfully. An administrator will review your profile.",
            data: profile,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to submit verification: " + error.message });
    }
};
