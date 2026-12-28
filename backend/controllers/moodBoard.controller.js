const crypto = require("crypto");
const sharp = require("sharp");
const ApiResponse = require("../utils/api-response");
const MoodBoard = require("../models/MoodBoard");
const Booking = require("../models/Booking");
const Notification = require("../models/Notification");
const { streamUploadToCloudinary, deleteFromCloudinary } = require("../utils/cloudinaryUploader");
const { BOOKING_STATUS, NOTIFICATION_TYPES } = require("../utils/constants");
const aiService = require("../services/aiService");

const detectFileType = async (buffer) => {
  const { fileTypeFromBuffer } = await import("file-type");
  return fileTypeFromBuffer(buffer);
};
const validateMagicBytes = async (buffer) => {
  const type = await detectFileType(buffer);
  if (!type) return false;
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/heic"];
  return allowed.includes(type.mime);
};

// The viewer's relationship to a booking: "client" | "contractor" | "freelancer" | null
const viewerRole = (booking, userId) => {
  const uStr = userId ? userId.toString() : "";
  if (booking.client?.toString() === uStr) return "client";
  if (booking.contractor?.toString() === uStr) return "contractor";
  if ((booking.freelancers || []).some(id => id.toString() === uStr)) return "freelancer";
  return null;
};

// FR-6: assigned freelancers only see the board once the contractor shares it
const isSharedWith = (board, userId) =>
  !!board && board.accessList.some(id => id.toString() === userId.toString());

const assertFreelancerShared = (role, board, userId) => {
  if (role === "freelancer" && !isSharedWith(board, userId)) {
    throw new Error("Access denied. The contractor has not shared this mood board with you yet.");
  }
};

// Check access control rules
const checkAccess = async (bookingId, userId, action = "view") => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new Error("Booking not found");

  const role = viewerRole(booking, userId);
  const isClient = role === "client";
  const isContractor = role === "contractor";
  const isFreelancer = role === "freelancer";

  // If status is pending/rejected, only the client can access the mood board
  if (booking.status === BOOKING_STATUS.PENDING || booking.status === BOOKING_STATUS.REJECTED) {
    if (!isClient) throw new Error("Access denied. Booking not confirmed yet.");
  }

  if (action === "edit" || action === "upload") {
    // Only the end user (client) can upload/edit/delete images
    if (!isClient) throw new Error("Access denied. Only the client can edit the mood board.");
  } else if (action === "share") {
    // Only the contractor can share with freelancers
    if (!isContractor) throw new Error("Access denied. Only the assigned contractor can share the board.");
  } else {
    // For view action:
    if (!isClient && !isContractor && !isFreelancer) {
      throw new Error("Access denied. You are not assigned to this event.");
    }
  }

  return booking;
};

// ==========================================
// GET or CREATE Mood Board for a Booking
// ==========================================
const getBoard = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user.id || req.user._id;

    const booking = await checkAccess(bookingId, userId, "view");
    const role = viewerRole(booking, userId);

    let board = await MoodBoard.findOne({ booking: bookingId })
      .populate("images.uploadedBy", "firstName lastName fullName avatar")
      .populate("comments.user", "firstName lastName fullName avatar")
      .populate("images.comments.user", "firstName lastName fullName avatar");
    assertFreelancerShared(role, board, userId);

    // Create the empty board on first visit (client + contractor have access)
    if (!board) {
       board = await MoodBoard.create({
         booking: bookingId,
         accessList: [booking.client, booking.contractor].filter(Boolean),
       });
    }

    // Assigned freelancers + whether the board is shared with each (drives the share dialog)
    const { freelancers = [] } = await Booking.findById(bookingId)
      .populate("freelancers", "firstName lastName fullName avatar")
      .lean();

    const data = board.toObject();
    data.viewerRole = role;
    data.assignedFreelancers = freelancers.map((f) => ({
      _id: f._id,
      name: f.fullName || [f.firstName, f.lastName].filter(Boolean).join(" ") || "Freelancer",
      avatar: f.avatar || null,
      shared: isSharedWith(board, f._id),
    }));

    return res.status(200).json(ApiResponse.success("Mood board retrieved successfully", data));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// UPLOAD Images to Mood Board
// ==========================================
const uploadImages = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user._id;

    const booking = await checkAccess(bookingId, userId, "upload");

    let board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) {
      board = await MoodBoard.create({
        booking: bookingId,
        accessList: [booking.client, booking.contractor].filter(Boolean),
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json(ApiResponse.error("No valid images provided", 400));
    }

    const maxImages = 30; // Config constant
    if (board.images.length + req.files.length > maxImages) {
      return res.status(400).json(ApiResponse.error(`Maximum limit of ${maxImages} images exceeded`, 400));
    }

    const results = [];
    const errors = [];

    for (const file of req.files) {
      try {
        // Validate magic bytes
        const isValidMagic = await validateMagicBytes(file.buffer);
        if (!isValidMagic) {
          throw new Error("Invalid file content (magic bytes mismatch)");
        }

        // Hash to prevent duplicates
        const hash = crypto.createHash("sha256").update(file.buffer).digest("hex");
        if (board.images.some(img => img.hash === hash)) {
          errors.push({ filename: file.originalname, error: "Duplicate image" });
          continue;
        }

        // Strip EXIF and possibly compress using sharp
        const processedBuffer = await sharp(file.buffer)
          .rotate() // auto-rotate based on EXIF before stripping
          .webp({ quality: 80 }) // convert all to webp for performance
          .toBuffer();

        // Upload to Cloudinary while the AI service extracts colours/tags from the same
        // buffer. Analysis is best-effort: if the service is down the upload still succeeds.
        const [uploadResult, aiAnalysis] = await Promise.all([
          streamUploadToCloudinary(processedBuffer, `pixelmatch/moodboards/${bookingId}`),
          aiService.tryAnalyzeBuffer(processedBuffer, { filename: file.originalname, mimeType: "image/webp" }),
        ]);

        const newImage = {
          url: uploadResult.secure_url,
          publicId: uploadResult.public_id,
          hash: hash,
          originalName: file.originalname,
          mimeType: "image/webp",
          order: board.images.length + results.length,
          uploadedBy: userId,
        };
        if (aiAnalysis) {
          newImage.aiAnalysis = { ...aiAnalysis, status: "done" };
        }

        results.push(newImage);
      } catch (err) {
        errors.push({ filename: file.originalname, error: err.message });
      }
    }

    if (results.length > 0) {
      board.images.push(...results);
      await board.save();
    }

    return res.status(207).json({
      success: true,
      message: "Upload completed with partial or full success",
      data: {
        savedImages: results,
        errors,
        board
      }
    });

  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// DELETE Image
// ==========================================
const deleteImage = async (req, res) => {
  try {
    const { bookingId, imageId } = req.params;
    const userId = req.user._id;

    await checkAccess(bookingId, userId, "edit");

    const board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) return res.status(404).json(ApiResponse.error("Board not found", 404));

    const imageIndex = board.images.findIndex(img => img._id.toString() === imageId);
    if (imageIndex === -1) return res.status(404).json(ApiResponse.error("Image not found", 404));

    const image = board.images[imageIndex];
    
    // Delete from Cloudinary
    await deleteFromCloudinary(image.publicId);
    
    // Remove from DB (soft delete could be done differently, but for now we delete)
    board.images.splice(imageIndex, 1);
    await board.save();

    return res.status(200).json(ApiResponse.success("Image deleted successfully", board));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// UPDATE Image (caption)
// ==========================================
const updateImage = async (req, res) => {
  try {
    const { bookingId, imageId } = req.params;
    const { caption } = req.body;
    const userId = req.user._id;

    await checkAccess(bookingId, userId, "edit");

    const board = await MoodBoard.findOne({ booking: bookingId });
    const image = board?.images.id(imageId);
    if (!image) return res.status(404).json(ApiResponse.error("Image not found", 404));

    // Sanitize in real app; basic trim for now
    image.caption = caption?.trim() || "";
    await board.save();

    return res.status(200).json(ApiResponse.success("Image updated", image));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// REORDER Images
// ==========================================
const reorderImages = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { orderUpdates } = req.body; // Array of { imageId, order }
    const userId = req.user._id;

    await checkAccess(bookingId, userId, "edit");

    const board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) return res.status(404).json(ApiResponse.error("Board not found", 404));

    for (const update of orderUpdates) {
      const img = board.images.id(update.imageId);
      if (img) img.order = update.order;
    }

    // Sort by new order
    board.images.sort((a, b) => a.order - b.order);
    await board.save();

    return res.status(200).json(ApiResponse.success("Images reordered", board));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// SHARE Board
// ==========================================
const shareBoard = async (req, res) => {
  try {
    const { bookingId } = req.params;
    // The complete set of assigned freelancers who should see the board
    // (omitting someone un-shares it from them)
    const { freelancerIds } = req.body;
    const userId = req.user._id;

    if (!Array.isArray(freelancerIds) || freelancerIds.some(id => typeof id !== "string")) {
      return res.status(400).json(ApiResponse.error("freelancerIds must be an array of user ids", 400));
    }

    const booking = await checkAccess(bookingId, userId, "share");

    // Validate freelancerIds are actually assigned to the event
    const invalidIds = freelancerIds.filter(id => !booking.freelancers.some(f => f.toString() === id));
    if (invalidIds.length > 0) {
      return res.status(400).json(ApiResponse.error("Cannot share with users not assigned to this event", 400));
    }

    const board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) return res.status(404).json(ApiResponse.error("Board not found", 404));

    const newlyShared = freelancerIds.filter(id => !isSharedWith(board, id));
    board.accessList = [...new Set(
      [booking.client, booking.contractor, ...freelancerIds].filter(Boolean).map(String)
    )];
    await board.save();

    await Promise.all(newlyShared.map(recipient =>
      Notification.create({
        recipient,
        sender: userId,
        type: NOTIFICATION_TYPES.MOODBOARD_SHARED,
        title: "Mood board shared with you",
        body: "The contractor shared the client's mood board for an upcoming event.",
        data: { bookingId },
      }).catch(err => console.log("Notification notice:", err.message))
    ));

    return res.status(200).json(ApiResponse.success(
      freelancerIds.length ? "Board shared successfully" : "Board is no longer shared with freelancers",
      { accessList: board.accessList, newlyShared }
    ));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// STREAM Image (Secure Proxy)
// ==========================================
const PUBLIC_UPLOADS = require("path").resolve(__dirname, "../public/uploads");
/** Absolute path of a local-storage upload under public/uploads, or null. */
const localUploadFile = (url) => {
  const path = require("path");
  const fs = require("fs");
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch (_) {
    return null;
  }
  if (!pathname.startsWith("/uploads/")) return null;
  const file = path.resolve(PUBLIC_UPLOADS, pathname.slice("/uploads/".length));
  if (!file.startsWith(PUBLIC_UPLOADS + path.sep) || !fs.existsSync(file)) return null;
  return file;
};

const streamImage = async (req, res) => {
  try {
    const { bookingId, imageId } = req.params;
    const userId = req.user._id;

    // Check if user has view access
    const booking = await checkAccess(bookingId, userId, "view");

    const board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) return res.status(404).json(ApiResponse.error("Board not found", 404));
    assertFreelancerShared(viewerRole(booking, userId), board, userId);

    const image = board.images.id(imageId);
    if (!image) return res.status(404).json(ApiResponse.error("Image not found", 404));

    // Local-storage uploads (development without Cloudinary) are read from disk.
    // Matched by path, so files saved under an old LAN address still load.
    const localFile = localUploadFile(image.url);
    if (localFile) {
      res.setHeader("Cache-Control", "private, max-age=3600");
      return res.sendFile(localFile, (err) => {
        if (err && !res.headersSent) res.status(404).json(ApiResponse.error("Image not found", 404));
      });
    }

    // Cloudinary (https only)
    if (!/^https:\/\//i.test(String(image.url || ""))) {
      return res.status(404).json(ApiResponse.error("Image not available", 404));
    }
    const https = require("https");
    https.get(image.url, (stream) => {
      if (stream.statusCode !== 200) {
        stream.resume();
        if (!res.headersSent) res.status(502).json(ApiResponse.error("Failed to stream image", 502));
        return;
      }
      res.setHeader("Content-Type", stream.headers["content-type"] || image.mimeType || "image/webp");
      res.setHeader("Cache-Control", "private, max-age=3600");
      stream.pipe(res);
    }).on("error", () => {
      if (!res.headersSent) res.status(500).json(ApiResponse.error("Failed to stream image", 500));
    });

  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// ADD Comment to Mood Board
// ==========================================
const addBoardComment = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { text } = req.body;
    const userId = req.user._id || req.user.id;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json(ApiResponse.error("Comment text is required", 400));
    }

    const booking = await checkAccess(bookingId, userId, "view");
    const role = viewerRole(booking, userId);

    const board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) return res.status(404).json(ApiResponse.error("Mood board not found", 404));
    assertFreelancerShared(role, board, userId);

    const comment = {
      user: userId,
      text: text.trim().slice(0, 1000),
      createdAt: new Date(),
    };

    board.comments.push(comment);
    await board.save();
    await board.populate("comments.user", "firstName lastName fullName avatar");

    const savedComment = board.comments[board.comments.length - 1];
    return res.status(201).json(ApiResponse.success("Comment added successfully", savedComment));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// GET Mood Board Comments
// ==========================================
const getBoardComments = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user._id || req.user.id;

    const booking = await checkAccess(bookingId, userId, "view");
    const role = viewerRole(booking, userId);

    const board = await MoodBoard.findOne({ booking: bookingId })
      .populate("comments.user", "firstName lastName fullName avatar");
    if (!board) return res.status(404).json(ApiResponse.error("Mood board not found", 404));
    assertFreelancerShared(role, board, userId);

    return res.status(200).json(ApiResponse.success("Comments retrieved", board.comments || []));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// ADD Comment to Specific Mood Board Image
// ==========================================
const addImageComment = async (req, res) => {
  try {
    const { bookingId, imageId } = req.params;
    const { text } = req.body;
    const userId = req.user._id || req.user.id;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json(ApiResponse.error("Comment text is required", 400));
    }

    const booking = await checkAccess(bookingId, userId, "view");
    const role = viewerRole(booking, userId);

    const board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) return res.status(404).json(ApiResponse.error("Mood board not found", 404));
    assertFreelancerShared(role, board, userId);

    const image = board.images.id(imageId);
    if (!image) return res.status(404).json(ApiResponse.error("Image not found", 404));

    if (!image.comments) image.comments = [];
    image.comments.push({
      user: userId,
      text: text.trim().slice(0, 1000),
      createdAt: new Date(),
    });

    await board.save();
    await board.populate("images.comments.user", "firstName lastName fullName avatar");

    const updatedImage = board.images.id(imageId);
    const savedComment = updatedImage.comments[updatedImage.comments.length - 1];
    return res.status(201).json(ApiResponse.success("Image comment added", savedComment));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

// ==========================================
// RETRY AI Analysis for an Image (T6.3)
// ==========================================
const retryImageAiAnalysis = async (req, res) => {
  try {
    const { bookingId, imageId } = req.params;
    const userId = req.user._id || req.user.id;

    const booking = await checkAccess(bookingId, userId, "view");
    const role = viewerRole(booking, userId);

    const board = await MoodBoard.findOne({ booking: bookingId });
    if (!board) return res.status(404).json(ApiResponse.error("Mood board not found", 404));
    assertFreelancerShared(role, board, userId);

    const image = board.images.id(imageId);
    if (!image) return res.status(404).json(ApiResponse.error("Image not found", 404));

    try {
      const analysis = await aiService.analyzeUrl(image.url);
      image.aiAnalysis = {
        ...analysis,
        status: "done",
        error: null,
        retryCount: (image.aiAnalysis?.retryCount || 0) + 1,
      };
    } catch (err) {
      image.aiAnalysis = {
        tags: image.aiAnalysis?.tags || [],
        dominantColors: image.aiAnalysis?.dominantColors || [],
        sceneType: image.aiAnalysis?.sceneType || "General",
        confidence: image.aiAnalysis?.confidence || 0,
        status: "failed",
        error: err.message || "AI service failed",
        retryCount: (image.aiAnalysis?.retryCount || 0) + 1,
        analyzedAt: new Date(),
      };
    }

    await board.save();
    return res.status(200).json(ApiResponse.success("AI analysis updated", image.aiAnalysis));
  } catch (error) {
    return res.status(403).json(ApiResponse.error(error.message, 403));
  }
};

module.exports = {
  getBoard,
  uploadImages,
  deleteImage,
  updateImage,
  reorderImages,
  shareBoard,
  streamImage,
  addBoardComment,
  getBoardComments,
  addImageComment,
  retryImageAiAnalysis,
};
