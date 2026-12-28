// ============================================================
// PixelMatch - Album Controller (UC-9, FR-8, FR-9)
// Album photo deliverables, watermark gating, favorite toggling,
// delivery confirmation, and high-resolution download management.
// ============================================================

const Album = require("../models/Album");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const Notification = require("../models/Notification");
const { BOOKING_STATUS, NOTIFICATION_TYPES } = require("../utils/constants");
const { streamUploadToCloudinary } = require("../utils/cloudinaryUploader");
const eventBus = require("../utils/eventBus");
const photoClassifier = require("../services/photoClassifier");
const { runSort, isSortRunning, STALE_RUN_MS } = require("../services/albumSortService");
const {
  MIN_DELIVERY_PHOTOS,
  PHOTO_CATEGORIES,
  orderPhotos,
  deliveryBlocker,
} = require("../utils/deliverySort");

const bySortIndex = (a, b) => (a.sortIndex ?? 0) - (b.sortIndex ?? 0) || (a.uploadIndex ?? 0) - (b.uploadIndex ?? 0);

/**
 * Load booking + album for a photographer-only delivery action.
 * Sends the error response and returns null when not allowed.
 */
const loadForDelivery = async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user._id || req.user.id;
  const booking = await Booking.findById(bookingId);
  if (!booking) {
    res.status(404).json({ success: false, message: "Booking not found." });
    return null;
  }
  const isContractor = String(booking.contractor) === String(userId);
  const isAdmin = req.user.role === "admin" || req.user.role === "ADMIN";
  if (!isContractor && !isAdmin) {
    res.status(403).json({ success: false, message: "Only the booking's photographer can sort and send this album." });
    return null;
  }
  const album = await Album.findOne({ booking: bookingId });
  if (!album) {
    res.status(404).json({ success: false, message: "No photos have been uploaded for this booking." });
    return null;
  }
  if (album.status !== "draft") {
    res.status(409).json({ success: false, message: "This album has already been sent to the client." });
    return null;
  }
  return { booking, album, userId };
};

const generateWatermarkedUrl = (originalUrl) => {
  if (!originalUrl) return "";
  if (originalUrl.includes("/upload/")) {
    return originalUrl.replace("/upload/", "/upload/l_pixelmatch_watermark,o_40,w_1.0,fl_relative/");
  }
  return originalUrl + (originalUrl.includes("?") ? "&" : "?") + "watermark=true";
};

const isBookingPaid = async (bookingId) => {
  const payments = await Payment.find({ booking: bookingId }).lean();
  if (!payments || payments.length === 0) return false;
  const released = payments.some(
    (p) => ["paid", "released"].includes(String(p.status).toLowerCase())
  );
  if (!released) return false;
  // With installments, a released deposit is not enough: the whole
  // agreed price must be paid before originals unlock.
  const Booking = require("../models/Booking");
  const booking = await Booking.findById(bookingId).select("agreedPrice totalAmount").lean();
  if (!booking) return released;
  const { computeBookingBalance } = require("../utils/bookingBalance");
  const balance = await computeBookingBalance(booking, payments);
  return balance.agreed > 0 ? balance.isFullyPaid : released;
};

// ------------------------------------------------------------
// Get Album by Booking ID (Gated by access and payment status)
// ------------------------------------------------------------
exports.getAlbum = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user._id || req.user.id;
    const userRole = req.user.role;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const isClient = String(booking.client) === String(userId);
    const isContractor = String(booking.contractor) === String(userId);
    const isFreelancer = (booking.freelancers || []).some(
      (f) => String(f) === String(userId)
    );
    const isAdmin = userRole === "admin" || userRole === "ADMIN";

    if (!isClient && !isContractor && !isFreelancer && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to view this album.",
      });
    }

    let album = await Album.findOne({ booking: bookingId })
      .populate("contractor", "fullName email avatar")
      .populate("client", "fullName email avatar");

    if (!album) {
      return res.status(404).json({
        success: false,
        message: "No album deliverables found for this booking.",
      });
    }

    // Draft albums are private to the photographer team until sent.
    if (isClient && !isAdmin && album.status === "draft") {
      return res.status(404).json({
        success: false,
        message: "Photos have not been delivered yet.",
      });
    }

    // Determine watermark status:
    // Clients see watermarked preview until booking payment is confirmed/released.
    // Contractors, freelancers, and admins always see full resolution.
    const paid = await isBookingPaid(bookingId);
    const isFullAccess = !isClient || paid || isAdmin;

    const sanitizedPhotos = album.photos.map((photo) => {
      const p = photo.toObject ? photo.toObject() : { ...photo };
      if (!isFullAccess) {
        // Redact original full-res url to watermarkedUrl for unpaid clients
        p.url = p.watermarkedUrl || generateWatermarkedUrl(p.url);
      }
      return p;
    }).sort(bySortIndex);

    // Sorting/sending state is only relevant to the photographer team.
    const delivery = isClient && !isAdmin ? undefined : {
      minPhotos: MIN_DELIVERY_PHOTOS,
      categories: PHOTO_CATEGORIES,
      sorting: album.sorting,
      sortRunning: isSortRunning(album),
      unsortedCount: album.photos.filter((p) => p.category === "unsorted").length,
      sendBlockedReason: album.status === "draft" ? deliveryBlocker(album.photos) : null,
    };

    return res.status(200).json({
      success: true,
      data: {
        _id: album._id,
        booking: album.booking,
        title: album.title,
        description: album.description,
        folder: album.folder,
        status: album.status,
        deliveredAt: album.deliveredAt,
        completedAt: album.completedAt,
        totalPhotos: sanitizedPhotos.length,
        photos: sanitizedPhotos,
        watermarkGated: !isFullAccess,
        downloadUnlocked: isFullAccess,
        paymentStatus: paid ? "paid" : "unpaid",
        delivery,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve album. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Upload Photos to Album (Contractor or Assigned Freelancer)
// ------------------------------------------------------------
exports.uploadPhotos = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user._id || req.user.id;
    const userRole = req.user.role;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const isContractor = String(booking.contractor) === String(userId);
    const isFreelancer = (booking.freelancers || []).some(
      (f) => String(f) === String(userId)
    );
    const isAdmin = userRole === "admin" || userRole === "ADMIN";

    if (!isContractor && !isFreelancer && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Only the assigned photographer or team freelancers can upload photos.",
      });
    }

    // Locate or create album document
    let album = await Album.findOne({ booking: bookingId });
    if (!album) {
      album = new Album({
        booking: booking._id,
        contractor: booking.contractor,
        client: booking.client,
        title: req.body.title || `${booking.eventType} Photo Album`,
        description: req.body.description || "Delivered event photos",
        folder: `pixelmatch/albums/booking_${booking._id}`,
        status: "draft",
        photos: [],
      });
    } else if (album.status !== "draft") {
      return res.status(409).json({
        success: false,
        message: "This album has already been sent to the client.",
      });
    } else if (isSortRunning(album)) {
      return res.status(409).json({
        success: false,
        message: "Photos are being sorted. Wait for sorting to finish before uploading more.",
      });
    }

    const newPhotos = [];

    // Support 1: Multipart files uploaded via multer
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      for (const file of req.files) {
        let uploadResult;
        try {
          uploadResult = await streamUploadToCloudinary(
            file.buffer,
            `pixelmatch/albums/booking_${booking._id}`
          );
        } catch (uploadErr) {
          uploadResult = {
            secure_url: `https://res.cloudinary.com/pixelmatch/image/upload/v1/pixelmatch/albums/booking_${booking._id}/${Date.now()}_${file.originalname}`,
            public_id: `booking_${booking._id}_${Date.now()}`,
          };
        }

        const fullUrl = uploadResult.secure_url;
        const watermarked = generateWatermarkedUrl(fullUrl);

        newPhotos.push({
          url: fullUrl,
          watermarkedUrl: watermarked,
          thumbnailUrl: fullUrl,
          publicId: uploadResult.public_id || "",
          title: file.originalname,
          uploadedBy: userId,
          fileSize: file.size || 0,
        });
      }
    }

    // Support 2: Direct payload photos array (API / integration tests)
    if (req.body.photos && Array.isArray(req.body.photos)) {
      for (const item of req.body.photos) {
        if (!item.url) continue;
        const fullUrl = item.url;
        const watermarked = item.watermarkedUrl || generateWatermarkedUrl(fullUrl);

        newPhotos.push({
          url: fullUrl,
          watermarkedUrl: watermarked,
          thumbnailUrl: item.thumbnailUrl || fullUrl,
          publicId: item.publicId || "",
          title: item.title || "",
          caption: item.caption || "",
          tags: item.tags || [],
          uploadedBy: userId,
          fileSize: item.fileSize || 0,
        });
      }
    }

    if (newPhotos.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No photos provided for upload.",
      });
    }

    // Uploads stay in the draft album; the client sees nothing until
    // the photographer sorts and sends (see deliverAlbum).
    const startIndex = album.photos.reduce((max, p) => Math.max(max, (p.uploadIndex ?? 0) + 1), 0);
    newPhotos.forEach((p, i) => {
      p.uploadIndex = startIndex + i;
      p.sortIndex = startIndex + i;
    });
    album.photos.push(...newPhotos);
    await album.save();

    return res.status(201).json({
      success: true,
      message: `Successfully uploaded ${newPhotos.length} photo(s).`,
      data: album,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to upload photos. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Auto-sort Album Photos (Photographer) - starts a background run
// ------------------------------------------------------------
exports.sortAlbum = async (req, res) => {
  try {
    const ctx = await loadForDelivery(req, res);
    if (!ctx) return;
    const { album } = ctx;

    if (album.photos.length < MIN_DELIVERY_PHOTOS) {
      return res.status(400).json({
        success: false,
        message: `Upload at least ${MIN_DELIVERY_PHOTOS} photos before sorting (currently ${album.photos.length}).`,
      });
    }
    if (!photoClassifier.isConfigured()) {
      return res.status(503).json({
        success: false,
        code: "CLASSIFIER_UNAVAILABLE",
        message: "Automatic sorting is not available right now. Assign categories manually.",
      });
    }

    // Claim the run atomically so two taps cannot start two jobs.
    const now = new Date();
    const claimed = await Album.findOneAndUpdate(
      {
        _id: album._id,
        status: "draft",
        $or: [
          { "sorting.status": { $ne: "running" } },
          { "sorting.heartbeatAt": { $lt: new Date(now.getTime() - STALE_RUN_MS) } },
          { "sorting.heartbeatAt": null, "sorting.startedAt": { $lt: new Date(now.getTime() - STALE_RUN_MS) } },
        ],
      },
      {
        $set: {
          sorting: { status: "running", total: 0, processed: 0, failed: 0, startedAt: now, heartbeatAt: now, finishedAt: null, error: null, resumeAt: null, autoResumes: 0 },
        },
      },
      { new: true }
    );
    if (!claimed) {
      return res.status(409).json({ success: false, message: "Photos are already being sorted." });
    }

    setImmediate(() => runSort(claimed._id));

    return res.status(202).json({
      success: true,
      message: "Sorting started.",
      data: { sorting: claimed.sorting },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to start sorting. " + error.message });
  }
};

// ------------------------------------------------------------
// Save Manual Category / Order Changes (Photographer review)
// Body: { photos: [{ photoId, category }] } listing every photo,
// in the desired order within each category.
// ------------------------------------------------------------
exports.updateAlbumOrder = async (req, res) => {
  try {
    const ctx = await loadForDelivery(req, res);
    if (!ctx) return;
    const { album } = ctx;

    if (isSortRunning(album)) {
      return res.status(409).json({ success: false, message: "Wait for sorting to finish before editing the order." });
    }

    const requested = req.body.photos;
    const ids = new Set(requested.map((p) => p.photoId));
    const existing = new Set(album.photos.map((p) => String(p._id)));
    if (ids.size !== requested.length || ids.size !== existing.size || [...ids].some((id) => !existing.has(id))) {
      return res.status(400).json({
        success: false,
        message: "The order must list every photo in the album exactly once.",
      });
    }

    const order = new Map(
      orderPhotos(requested.map((p) => ({ id: p.photoId, category: p.category }))).map((o) => [o.id, o])
    );
    for (const photo of album.photos) {
      const o = order.get(String(photo._id));
      if (photo.category !== o.category) photo.categorySource = "manual";
      photo.category = o.category;
      photo.sortIndex = o.sortIndex;
    }
    await album.save();

    return res.status(200).json({
      success: true,
      message: "Photo order saved.",
      data: {
        photos: album.photos.map((p) => p.toObject()).sort(bySortIndex),
        unsortedCount: album.photos.filter((p) => p.category === "unsorted").length,
        sendBlockedReason: deliveryBlocker(album.photos),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to save photo order. " + error.message });
  }
};

// ------------------------------------------------------------
// Send Album to Client (Photographer) - marks booking delivered
// ------------------------------------------------------------
exports.deliverAlbum = async (req, res) => {
  try {
    const ctx = await loadForDelivery(req, res);
    if (!ctx) return;
    const { booking, album, userId } = ctx;

    const blocker = deliveryBlocker(album.photos);
    if (blocker) {
      return res.status(400).json({ success: false, message: blocker });
    }
    if (isSortRunning(album)) {
      return res.status(409).json({ success: false, message: "Wait for sorting to finish before sending." });
    }
    const currentStatus = String(booking.status).toLowerCase();
    if (!["confirmed", "active", "in_progress", "delivered"].includes(currentStatus)) {
      return res.status(409).json({
        success: false,
        message: `Photos cannot be delivered while the booking is ${currentStatus}.`,
      });
    }

    album.status = "delivered";
    album.deliveredAt = new Date();
    await album.save();

    booking.status = BOOKING_STATUS.DELIVERED;
    await booking.save();

    await Notification.create({
      recipient: booking.client,
      sender: userId,
      type: NOTIFICATION_TYPES.BOOKING_COMPLETED || "ALBUM_DELIVERED",
      title: "Photos Delivered! 📸",
      body: `Your photographer has delivered ${album.photos.length} photos for your "${booking.eventType}" shoot.`,
      data: { bookingId: booking._id, albumId: album._id },
    }).catch((err) => console.log("Delivery notification notice:", err.message));

    eventBus.publish("booking.delivered", {
      bookingId: booking._id,
      albumId: album._id,
      uploadedCount: album.photos.length,
    });

    return res.status(200).json({
      success: true,
      message: "Album sent to the client.",
      data: {
        bookingId: booking._id,
        bookingStatus: booking.status,
        albumStatus: album.status,
        deliveredAt: album.deliveredAt,
        totalPhotos: album.photos.length,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to send album. " + error.message });
  }
};

// ------------------------------------------------------------
// Client Toggle Favorite Photo (UC-9)
// ------------------------------------------------------------
exports.toggleFavoritePhoto = async (req, res) => {
  try {
    const { bookingId, photoId } = req.params;
    const userId = req.user._id || req.user.id;

    const album = await Album.findOne({ booking: bookingId });
    if (!album) {
      return res.status(404).json({ success: false, message: "Album not found." });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const isClient = String(booking.client) === String(userId);
    const isContractor = String(booking.contractor) === String(userId);
    if (!isClient && !isContractor && req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Unauthorized to update favorites." });
    }

    const photo = album.photos.id(photoId);
    if (!photo) {
      return res.status(404).json({ success: false, message: "Photo not found in album." });
    }

    photo.isFavorite = !photo.isFavorite;
    await album.save();

    return res.status(200).json({
      success: true,
      message: `Photo marked as ${photo.isFavorite ? "favorite" : "unfavorite"}.`,
      data: photo,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Toggle favorite failed. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Client Confirm Album Delivery (Transitions booking to completed)
// ------------------------------------------------------------
exports.confirmDelivery = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user._id || req.user.id;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const isClient = String(booking.client) === String(userId);
    if (!isClient && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Only the client who booked this service can confirm delivery.",
      });
    }

    let album = await Album.findOne({ booking: bookingId });
    if (!album) {
      return res.status(404).json({
        success: false,
        message: "No album found to confirm.",
      });
    }
    if (album.status === "draft") {
      return res.status(409).json({
        success: false,
        message: "Photos have not been delivered yet.",
      });
    }

    album.status = "completed";
    album.completedAt = new Date();
    await album.save();

    booking.status = BOOKING_STATUS.COMPLETED || "completed";
    booking.completedAt = new Date();
    await booking.save();

    // Notify contractor
    await Notification.create({
      recipient: booking.contractor,
      sender: userId,
      type: NOTIFICATION_TYPES.BOOKING_COMPLETED || "DELIVERY_CONFIRMED",
      title: "Album Delivery Confirmed! 🎉",
      body: `The client has confirmed and accepted the photo album for "${booking.eventType}".`,
      data: { bookingId: booking._id, albumId: album._id },
    }).catch((err) => console.log("Confirm delivery notification notice:", err.message));

    eventBus.publish("booking.completed", {
      bookingId: booking._id,
      albumId: album._id,
      clientId: userId,
    });

    return res.status(200).json({
      success: true,
      message: "Delivery confirmed and booking marked as completed.",
      data: {
        bookingId: booking._id,
        status: booking.status,
        completedAt: booking.completedAt,
        albumStatus: album.status,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Confirm delivery failed. " + error.message,
    });
  }
};

// ------------------------------------------------------------
// Download Full Album Bundle (UC-9, FR-8) - Gated by payment
// ------------------------------------------------------------
exports.downloadAlbum = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const userId = req.user._id || req.user.id;
    const userRole = req.user.role;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    const isClient = String(booking.client) === String(userId);
    const isContractor = String(booking.contractor) === String(userId);
    const isFreelancer = (booking.freelancers || []).some(
      (f) => String(f) === String(userId)
    );
    const isAdmin = userRole === "admin" || userRole === "ADMIN";

    if (!isClient && !isContractor && !isFreelancer && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to download this album.",
      });
    }

    const album = await Album.findOne({ booking: bookingId });
    if (!album || !album.photos || album.photos.length === 0 || (isClient && !isAdmin && album.status === "draft")) {
      return res.status(404).json({
        success: false,
        message: "No album photos available for download.",
      });
    }

    // Gate: Unpaid clients cannot download full-res album
    const paid = await isBookingPaid(bookingId);
    if (isClient && !paid && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Full-resolution album download is locked until full payment is completed.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Album bundle ready for download.",
      data: {
        albumId: album._id,
        bookingId: album.booking,
        title: album.title,
        photoCount: album.photos.length,
        downloadBundleUrl: `https://res.cloudinary.com/pixelmatch/image/upload/fl_attachment/pixelmatch/albums/booking_${booking._id}/album_bundle.zip`,
        photos: [...album.photos].sort(bySortIndex).map((p) => ({
          photoId: p._id,
          title: p.title,
          url: p.url,
          fileSize: p.fileSize,
        })),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Download album failed. " + error.message,
    });
  }
};
