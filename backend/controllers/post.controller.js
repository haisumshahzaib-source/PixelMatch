const Post = require("../models/Post");
const { streamUploadToCloudinary } = require("../utils/cloudinaryUploader");

exports.createPost = async (req, res) => {
  try {
    console.log(`[PostController] POST /posts requested by User ID: ${req.user?.id}`);
    console.log("[PostController] Body fields:", req.body);

    const file = req.file || (req.files && (req.files.image?.[0] || req.files.file?.[0]));
    if (!file) {
      console.warn("[PostController] createPost: Missing image file.");
      return res.status(400).json({ success: false, message: "Image file is required." });
    }

    console.log(`[PostController] Image received: ${file.originalname} (${file.mimetype}, ${file.size} bytes)`);

    const { caption, category, location } = req.body;
    
    const uploadResult = await streamUploadToCloudinary(file.buffer, "pixelmatch/posts", 1080, 80);
    console.log(`[PostController] Post image saved with URL: ${uploadResult.secure_url}`);

    const post = await Post.create({
      author: req.user.id,
      imageUrl: uploadResult.secure_url,
      caption: caption || "",
      category: category || "",
      location: location || "",
      isPublic: true,
      status: "published",
    });

    // Populate author so frontend immediately gets name and avatar
    const populatedPost = await Post.findById(post._id)
      .populate("author", "fullName firstName lastName avatar role");

    // Also update PhotographerProfile to make it searchable by the new post's category and location
    try {
      const PhotographerProfile = require("../models/PhotographerProfile");
      const profile = await PhotographerProfile.findOne({ user: req.user.id });
      if (profile) {
        let updated = false;
        if (category && !profile.categories.includes(category)) {
          profile.categories.push(category);
          updated = true;
        }
        if (location && location.trim() !== "") {
          const cityPart = location.split(",")[0].trim();
          if (!profile.location) profile.location = {};
          if (profile.location.city !== cityPart) {
            profile.location.city = cityPart;
            updated = true;
          }
        }
        if (updated) {
          await profile.save();
        }
      }
    } catch (profErr) {
      console.warn("[PostController] PhotographerProfile category sync warning:", profErr.message);
    }

    console.log(`[PostController] Post created successfully with ID: ${post._id}`);
    return res.status(201).json({ success: true, data: populatedPost });
  } catch (error) {
    console.error('[PostController] CreatePost Error:', error);
    const msg = error.message || (typeof error === 'string' ? error : JSON.stringify(error));
    return res.status(500).json({ success: false, message: msg || 'Unknown server error' });
  }
};

/**
 * GET /posts and GET /posts/feed
 * Returns all active public posts sorted by newest first (createdAt desc)
 * with author name and avatar populated.
 */
exports.getFeedPosts = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 50;
    const skip = (page - 1) * limit;

    const query = {
      $and: [
        { $or: [{ isPublic: true }, { isPublic: { $exists: false } }] },
        { $or: [{ status: "published" }, { status: { $exists: false } }] }
      ]
    };

    if (req.query.category && req.query.category !== "All") {
      query.category = req.query.category;
    }

    const posts = await Post.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("author", "fullName firstName lastName avatar role")
      .populate("comments.user", "fullName firstName lastName avatar");

    const total = await Post.countDocuments(query);

    return res.status(200).json({
      success: true,
      data: posts,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("[PostController] getFeedPosts Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPostsByUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const { resolvePhotographerUserId } = require("../utils/helpers");
    const resolvedId = (await resolvePhotographerUserId(userId)) || userId;

    const posts = await Post.find({
      author: resolvedId,
      $or: [{ status: "published" }, { status: { $exists: false } }]
    })
      .sort({ createdAt: -1 })
      .populate("author", "fullName firstName lastName avatar role")
      .populate("comments.user", "fullName firstName lastName avatar");
    
    return res.status(200).json({ success: true, data: posts });
  } catch (error) {
    console.error("[PostController] getPostsByUser Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.likePost = async (req, res) => {
  try {
    const { id } = req.params;
    const post = await Post.findById(id);
    if (!post) return res.status(404).json({ success: false, message: "Post not found" });

    // Older documents may not have the array after schema evolution.
    // Normalize it before toggling so one malformed legacy post cannot crash
    // the request and surface as a Flutter red error screen.
    if (!Array.isArray(post.likes)) post.likes = [];
    const userId = String(req.user.id);
    const isLiked = post.likes.some((likeId) => String(likeId) === userId);
    if (isLiked) {
      post.likes.pull(req.user.id);
    } else {
      post.likes.push(req.user.id);
    }
    
    await post.save();
    return res.status(200).json({ success: true, data: post });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.addComment = async (req, res) => {
  try {
    const { id } = req.params;
    const { text } = req.body;
    
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: "Comment cannot be empty" });
    }

    const post = await Post.findById(id);
    if (!post) return res.status(404).json({ success: false, message: "Post not found" });

    post.comments.push({
      user: req.user.id,
      text: text.trim()
    });

    await post.save();
    
    const updatedPost = await Post.findById(id)
      .populate("author", "fullName avatar")
      .populate("comments.user", "fullName avatar");

    return res.status(200).json({ success: true, data: updatedPost });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Storage id of an uploaded image, from its URL (Cloudinary or the local
// dev fallback under /uploads). Null for external images (e.g. seed data).
const storageIdFromUrl = (url) => {
  if (!url || typeof url !== "string") return null;
  if (url.includes("res.cloudinary.com")) {
    const m = url.match(/\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(pixelmatch\/[^?#]+?)(?:\.[a-z0-9]+)?(?:[?#].*)?$/i);
    return m ? m[1] : null;
  }
  const local = url.match(/\/uploads\/pixelmatch\/[^?#]*\/([^/?#]+)(?:[?#].*)?$/);
  return local ? local[1] : null;
};
exports._storageIdFromUrl = storageIdFromUrl;

/**
 * DELETE /posts/:id
 * The author (or an admin) deletes one post. Its image is removed from
 * storage (best effort) and it disappears from everyone's Saved list.
 */
exports.deletePost = async (req, res) => {
  try {
    const mongoose = require("mongoose");
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({ success: false, message: "This post no longer exists." });
    }
    const post = await Post.findById(id);
    if (!post) return res.status(404).json({ success: false, message: "This post no longer exists." });

    const isAuthor = String(post.author) === String(req.user.id);
    if (!isAuthor && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "You can only delete your own posts." });
    }

    await Post.deleteOne({ _id: post._id });

    const User = require("../models/User");
    await User.updateMany({ savedPosts: post._id }, { $pull: { savedPosts: post._id } });

    const storageId = storageIdFromUrl(post.imageUrl);
    if (storageId) {
      try {
        const { deleteFromCloudinary } = require("../utils/cloudinaryUploader");
        await deleteFromCloudinary(storageId);
      } catch (e) {
        console.warn("[PostController] image delete failed:", e.message);
      }
    }

    // Open profiles/feeds showing this photographer refresh quietly.
    try {
      const author = await User.findById(post.author).select("photographerProfile").lean();
      if (author?.photographerProfile) require("../utils/feedBroadcast").markFeedChanged(author.photographerProfile);
    } catch (_) { /* live refresh is best effort */ }

    return res.status(200).json({ success: true, message: "Post deleted.", data: { id: String(post._id) } });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Could not delete the post. " + error.message });
  }
};
