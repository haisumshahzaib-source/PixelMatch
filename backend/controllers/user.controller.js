// ============================================================
// PixelMatch - User Controller (FR-1, FR-7)
// Profile management, avatar updates, and dual-role switching
// (Contractor vs Freelancer for photographers).
// ============================================================

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const { streamUploadToCloudinary } = require("../utils/cloudinaryUploader");
const { ROLES, PHOTOGRAPHER_ROLES } = require("../utils/constants");
const { refreshCompleteness } = require("../utils/profileCompleteness");

// ------------------------------------------------------------
// Update User Profile Details
// ------------------------------------------------------------
exports.updateProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        const { firstName, lastName, phone, address, fullName } = req.body;

        if (fullName !== undefined && !String(fullName).trim()) {
            return res.status(400).json({ success: false, message: "Name cannot be empty." });
        }

        // Derive fullName from first + last if not explicitly given
        const derivedFullName = (fullName && String(fullName).trim()) || (firstName && lastName ? `${firstName} ${lastName}` : undefined);

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            {
                ...(firstName  && { firstName }),
                ...(lastName   && { lastName }),
                ...(phone      !== undefined && { phone }),
                ...(address    !== undefined && { address }),
                ...(derivedFullName && { fullName: derivedFullName }),
            },
            { new: true, runValidators: true }
        ).select("-password").populate("photographerProfile");

        // Phone is part of the photographer completeness rule
        if (updatedUser && updatedUser.photographerProfile && phone !== undefined) {
            await refreshCompleteness(updatedUser.photographerProfile, updatedUser);
        }

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully.",
            data: updatedUser,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Profile update failed. " + error.message });
    }
};

exports.getPublicProfile = async (req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .select("fullName firstName lastName avatar role photographerProfile followers following")
            .populate("photographerProfile");
        
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        return res.status(200).json({ success: true, data: user });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

// ------------------------------------------------------------
// Upload User Avatar Image
// ------------------------------------------------------------
exports.uploadAvatar = async (req, res) => {
    try {
        console.log(`[UserController] POST /users/avatar requested by User ID: ${req.user?.id}`);
        const file = req.file || (req.files && (req.files.avatar?.[0] || req.files.image?.[0]));

        if (!file) {
            console.warn("[UserController] uploadAvatar: No file attached in request body.");
            return res.status(400).json({ success: false, message: "No image file provided." });
        }

        console.log(`[UserController] Avatar file received: ${file.originalname} (${file.mimetype}, ${file.size} bytes)`);

        const uploadResult = await streamUploadToCloudinary(file.buffer, "pixelmatch/avatars", 300, 80);
        console.log(`[UserController] Avatar saved with URL: ${uploadResult.secure_url}`);

        const updatedUser = await User.findByIdAndUpdate(
            req.user.id,
            { avatar: uploadResult.secure_url },
            { new: true }
        ).select("-password").populate("photographerProfile");

        if (updatedUser.photographerProfile) {
            await refreshCompleteness(updatedUser.photographerProfile, updatedUser);
        }

        return res.status(200).json({
            success: true,
            message: "Avatar uploaded successfully.",
            data: updatedUser,
        });
    } catch (error) {
        console.error("[UserController] uploadAvatar Error:", error);
        return res.status(500).json({ success: false, message: "Avatar upload failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Remove User Avatar (falls back to initials on every client)
// ------------------------------------------------------------
exports.removeAvatar = async (req, res) => {
    try {
        const updatedUser = await User.findByIdAndUpdate(
            req.user.id,
            { avatar: null },
            { new: true }
        ).select("-password").populate("photographerProfile");

        if (updatedUser.photographerProfile) {
            await refreshCompleteness(updatedUser.photographerProfile, updatedUser);
        }

        return res.status(200).json({ success: true, message: "Profile photo removed.", data: updatedUser });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Could not remove photo. " + error.message });
    }
};

// ------------------------------------------------------------
// Deactivate (soft-delete) own account.
// Data is kept for bookings/payments history; the account can no
// longer sign in (auth middleware rejects isActive=false) and the
// photographer profile disappears from search.
// Password accounts must confirm with their password.
// ------------------------------------------------------------
exports.deactivateAccount = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select("+password");
        if (!user) return res.status(404).json({ success: false, message: "User not found." });
        if (user.role === ROLES.ADMIN) {
            return res.status(403).json({ success: false, message: "Admin accounts cannot be deactivated here." });
        }

        if (user.password) {
            const { password } = req.body || {};
            if (!password || !(await user.comparePassword(password))) {
                return res.status(401).json({ success: false, message: "Password is incorrect." });
            }
        }

        user.isActive = false;
        user.refreshToken = undefined;
        await user.save();

        return res.status(200).json({ success: true, message: "Your account has been deactivated." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Account deactivation failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Follow / Unfollow User
// ------------------------------------------------------------
const mongoose = require("mongoose");

const socialCounts = async (userId) => {
    const Post = require("../models/Post");
    const [u, posts] = await Promise.all([
        User.findById(userId).select("followers following").lean(),
        Post.countDocuments({ author: userId }),
    ]);
    return {
        posts,
        followers: u?.followers?.length || 0,
        following: u?.following?.length || 0,
    };
};

exports.followUser = async (req, res) => {
    try {
        const currentUserId = String(req.user.id);
        const targetUserId = String(req.params.id);

        if (currentUserId === targetUserId) {
            return res.status(400).json({ success: false, message: "You cannot follow yourself" });
        }
        if (!mongoose.isValidObjectId(targetUserId)) {
            return res.status(400).json({ success: false, message: "Invalid user id" });
        }
        const target = await User.findById(targetUserId).select("_id isActive").lean();
        if (!target || target.isActive === false) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const me = await User.findById(currentUserId).select("following").lean();
        const alreadyFollowing = (me?.following || []).some((id) => String(id) === targetUserId);

        await User.findByIdAndUpdate(targetUserId, { $addToSet: { followers: currentUserId } });
        await User.findByIdAndUpdate(currentUserId, { $addToSet: { following: targetUserId } });

        if (alreadyFollowing) {
            return res.status(200).json({ success: true, message: "Already following", data: { isFollowing: true, counts: await socialCounts(currentUserId) } });
        }

        const Notification = require("../models/Notification");
        const { NOTIFICATION_TYPES } = require("../utils/constants");
        await Notification.create({
            recipient: targetUserId,
            sender: currentUserId,
            type: NOTIFICATION_TYPES.NEW_FOLLOWER,
            title: "New Follower",
            body: `${req.user.fullName || 'Someone'} started following you.`
        }).catch(() => {});

        return res.status(200).json({ success: true, message: "Successfully followed user", data: { isFollowing: true, counts: await socialCounts(currentUserId) } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.unfollowUser = async (req, res) => {
    try {
        const currentUserId = req.user.id;
        const targetUserId = req.params.id;

        if (!mongoose.isValidObjectId(targetUserId)) {
            return res.status(400).json({ success: false, message: "Invalid user id" });
        }
        await User.findByIdAndUpdate(targetUserId, { $pull: { followers: currentUserId } });
        await User.findByIdAndUpdate(currentUserId, { $pull: { following: targetUserId } });

        return res.status(200).json({ success: true, message: "Successfully unfollowed user", data: { isFollowing: false, counts: await socialCounts(currentUserId) } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

// ------------------------------------------------------------
// Switch Account Mode (Fiverr-style Client <-> Photographer)
// Body: { mode: 'client' | 'photographer' }
// A client switching to photographer for the first time gets a
// PhotographerProfile created (PENDING admin verification, FR-13).
// ------------------------------------------------------------
exports.switchMode = async (req, res) => {
    try {
        const { mode } = req.body;
        if (![ROLES.CLIENT, ROLES.PHOTOGRAPHER].includes(mode)) {
            return res.status(400).json({ success: false, message: "mode must be 'client' or 'photographer'." });
        }

        const user = await User.findById(req.user.id);
        if (user.role === ROLES.ADMIN) {
            return res.status(403).json({ success: false, message: "Admin accounts cannot switch modes." });
        }

        let createdProfile = false;
        if (mode === ROLES.PHOTOGRAPHER) {
            let profile = user.photographerProfile
                ? await PhotographerProfile.findById(user.photographerProfile)
                : await PhotographerProfile.findOne({ user: user._id });
            if (!profile) {
                profile = await PhotographerProfile.create({
                    user: user._id,
                    currentRole: PHOTOGRAPHER_ROLES.BOTH,
                });
                createdProfile = true;
            }
            user.photographerProfile = profile._id;
            if (!user.activeRole) user.activeRole = PHOTOGRAPHER_ROLES.CONTRACTOR;
        }

        // Store null when the mode matches the primary role
        user.activeMode = mode === user.role ? null : mode;
        await user.save();

        const fresh = await User.findById(user._id).populate("photographerProfile");
        return res.status(200).json({
            success: true,
            message: mode === ROLES.CLIENT
                ? "Switched to Client mode."
                : createdProfile
                    ? "Photographer mode on. Complete your profile, it goes live once an admin approves it."
                    : "Switched to Photographer mode.",
            mode,
            createdProfile,
            data: fresh,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

// ------------------------------------------------------------
// Switch Active Role (Dual-Role for Photographers: Contractor <-> Freelancer) FR-7
// ------------------------------------------------------------
exports.switchActiveRole = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (user.role !== ROLES.PHOTOGRAPHER) {
            return res.status(403).json({ success: false, message: "Only photographers can switch between Contractor and Freelancer modes." });
        }

        const { targetRole } = req.body; // 'contractor' or 'freelancer'
        const validRoles = Object.values(PHOTOGRAPHER_ROLES);
        if (!validRoles.includes(targetRole)) {
            return res.status(400).json({ success: false, message: `Role must be one of: ${validRoles.join(", ")}.` });
        }

        user.activeRole = targetRole;
        await user.save();

        return res.status(200).json({
            success: true,
            message: `Switched active role to ${targetRole}.`,
            activeRole: user.activeRole,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Role switch failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Social: counts + follower / following lists
// GET /users/:id/social, /users/:id/followers, /users/:id/following
// (":id" may be "me"). Each row says whether *I* follow that person.
// ------------------------------------------------------------
const resolveUserParam = (req) => (req.params.id === "me" ? String(req.user.id) : String(req.params.id));

exports.getSocialSummary = async (req, res) => {
    try {
        const userId = resolveUserParam(req);
        if (!mongoose.isValidObjectId(userId)) return res.status(400).json({ success: false, message: "Invalid user id" });
        const counts = await socialCounts(userId);
        const me = await User.findById(req.user.id).select("following").lean();
        const isFollowing = (me?.following || []).some((id) => String(id) === userId);
        return res.status(200).json({ success: true, data: { counts, isFollowing } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const listConnections = (field) => async (req, res) => {
    try {
        const userId = resolveUserParam(req);
        if (!mongoose.isValidObjectId(userId)) return res.status(400).json({ success: false, message: "Invalid user id" });
        const user = await User.findById(userId)
            .select(field)
            .populate({ path: field, select: "fullName avatar role activeMode isActive", match: { isActive: { $ne: false } } })
            .lean();
        if (!user) return res.status(404).json({ success: false, message: "User not found" });

        const me = await User.findById(req.user.id).select("following").lean();
        const mine = new Set((me?.following || []).map(String));
        const data = (user[field] || [])
            .filter(Boolean)
            .map((u) => ({
                _id: u._id,
                fullName: u.fullName,
                avatar: u.avatar || null,
                role: u.role,
                isFollowing: mine.has(String(u._id)),
                isMe: String(u._id) === String(req.user.id),
            }));
        return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.getFollowers = listConnections("followers");
exports.getFollowing = listConnections("following");

// ------------------------------------------------------------
// People to follow (the "add people" button on the profile)
// GET /users/suggestions?q=name
// Active clients and photographers other than me; people I don't
// follow yet come first. Each row says whether I follow them.
// ------------------------------------------------------------
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

exports.getSuggestions = async (req, res) => {
    try {
        const meId = String(req.user.id);
        const q = String(req.query.q || "").trim().slice(0, 60);
        const filter = {
            _id: { $ne: req.user.id },
            role: { $in: [ROLES.CLIENT, ROLES.PHOTOGRAPHER] },
            isActive: { $ne: false },
        };
        if (q) filter.fullName = { $regex: escapeRegex(q), $options: "i" };

        const [me, people] = await Promise.all([
            User.findById(meId).select("following").lean(),
            User.find(filter).select("fullName avatar role photographerProfile").sort({ createdAt: -1 }).limit(60).lean(),
        ]);
        const mine = new Set((me?.following || []).map(String));
        const data = people
            .filter((u) => u.fullName)
            .map((u) => ({
                _id: u._id,
                fullName: u.fullName,
                avatar: u.avatar || null,
                role: u.role,
                photographerProfile: u.photographerProfile || null,
                isFollowing: mine.has(String(u._id)),
                isMe: false,
            }))
            .sort((a, b) => Number(a.isFollowing) - Number(b.isFollowing))
            .slice(0, 40);
        return res.status(200).json({ success: true, count: data.length, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Could not load suggestions. " + error.message });
    }
};

// ------------------------------------------------------------
// Saved (bookmarks): photographers and posts
// GET    /users/me/saved
// POST   /users/me/saved/photographers/:id   (PhotographerProfile id or the photographer's user id)
// DELETE /users/me/saved/photographers/:id
// POST   /users/me/saved/posts/:id
// DELETE /users/me/saved/posts/:id
// ------------------------------------------------------------
const Post = require("../models/Post");

const savedIds = async (userId) => {
    const u = await User.findById(userId).select("+savedPhotographers +savedPosts").lean();
    return {
        photographers: (u?.savedPhotographers || []).map(String),
        posts: (u?.savedPosts || []).map(String),
    };
};

// Accepts a PhotographerProfile id or a photographer's User id.
const resolveProfileId = async (id) => {
    if (!mongoose.isValidObjectId(id)) return null;
    const profile = await PhotographerProfile.findById(id).select("_id").lean();
    if (profile) return String(profile._id);
    const byUser = await PhotographerProfile.findOne({ user: id }).select("_id").lean();
    return byUser ? String(byUser._id) : null;
};

exports.getSaved = async (req, res) => {
    try {
        const u = await User.findById(req.user.id)
            .select("+savedPhotographers +savedPosts")
            .populate({
                path: "savedPhotographers",
                select: "user bio categories basePrice location averageRating totalReviews portfolio",
                populate: { path: "user", select: "fullName avatar isActive" },
            })
            .populate({
                path: "savedPosts",
                select: "author imageUrl caption category likes comments createdAt status",
                populate: [
                    { path: "author", select: "fullName avatar role" },
                    { path: "comments.user", select: "fullName avatar" },
                ],
            })
            .lean();
        if (!u) return res.status(404).json({ success: false, message: "User not found" });

        // Newest saves first; drop anything deleted or hidden since it was saved.
        const photographers = (u.savedPhotographers || [])
            .filter((p) => p && p.user && p.user.isActive !== false)
            .reverse();
        const posts = (u.savedPosts || [])
            .filter((p) => p && p.author && (!p.status || p.status === "published"))
            .reverse();
        return res.status(200).json({
            success: true,
            data: {
                photographers,
                posts,
                ids: { photographers: photographers.map((p) => String(p._id)), posts: posts.map((p) => String(p._id)) },
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Could not load your saved items. " + error.message });
    }
};

const setSaved = (kind, save) => async (req, res) => {
    try {
        const field = kind === "photographers" ? "savedPhotographers" : "savedPosts";
        let targetId = String(req.params.id);
        if (kind === "photographers") {
            const resolved = await resolveProfileId(targetId);
            if (!resolved) {
                if (save) return res.status(404).json({ success: false, message: "This photographer no longer exists." });
            } else {
                targetId = resolved;
            }
        } else if (save) {
            if (!mongoose.isValidObjectId(targetId)) return res.status(400).json({ success: false, message: "Invalid post id" });
            const exists = await Post.exists({ _id: targetId });
            if (!exists) return res.status(404).json({ success: false, message: "This post no longer exists." });
        }
        if (!mongoose.isValidObjectId(targetId)) return res.status(400).json({ success: false, message: "Invalid id" });

        await User.updateOne({ _id: req.user.id }, save ? { $addToSet: { [field]: targetId } } : { $pull: { [field]: targetId } });
        const what = kind === "photographers" ? "Photographer" : "Post";
        return res.status(200).json({
            success: true,
            message: save ? `${what} saved. Find it in Profile > Saved.` : `${what} removed from Saved.`,
            data: { saved: save, id: targetId, ids: await savedIds(req.user.id) },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Could not update Saved. " + error.message });
    }
};

exports.savePhotographer = setSaved("photographers", true);
exports.unsavePhotographer = setSaved("photographers", false);
exports.savePost = setSaved("posts", true);
exports.unsavePost = setSaved("posts", false);
