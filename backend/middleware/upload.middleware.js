// ============================================================
// PixelMatch - Upload Middleware (Hardened)
// Multer + Cloudinary integration with MIME, size, and magic-byte checks.
// ============================================================

const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const ApiResponse = require("../utils/api-response");

const detectFileType = async (buffer) => {
  const { fileTypeFromBuffer } = await import("file-type");
  return fileTypeFromBuffer(buffer);
};

const ACCEPTED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_SIZE_MB = 10;

// Store files in memory for direct Cloudinary streaming & magic-byte verification
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  // Validate extension
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp"];
  if (!allowedExtensions.includes(ext)) {
    return cb(
      new Error("Invalid file extension. Only .jpg, .jpeg, .png, and .webp images are allowed."),
      false
    );
  }

  // Validate declared MIME type
  if (ACCEPTED_MIME_TYPES.includes(file.mimetype)) {
    // Generate safe randomized filename (prevent directory traversal / overwrite)
    file.sanitizedFilename = `${crypto.randomUUID()}${ext}`;
    cb(null, true);
  } else {
    cb(
      new Error("Invalid file type. Only JPEG, PNG, and WebP images are allowed."),
      false
    );
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_MB * 1024 * 1024,
    files: 10,
  },
});

/**
 * Middleware to verify magic bytes from the in-memory buffer.
 * Defends against MIME-spoofed malicious files.
 */
const verifyMagicBytes = async (req, res, next) => {
  try {
    const files = req.files ? (Array.isArray(req.files) ? req.files : Object.values(req.files).flat()) : (req.file ? [req.file] : []);

    for (const f of files) {
      if (f.buffer) {
        const detected = await detectFileType(f.buffer);
        if (!detected || !ACCEPTED_MIME_TYPES.includes(detected.mime)) {
          return res
            .status(400)
            .json(ApiResponse.error("File content verification failed. Magic bytes do not match a valid image.", 400));
        }
      }
    }
    next();
  } catch (error) {
    return res
      .status(400)
      .json(ApiResponse.error(`File verification error: ${error.message}`, 400));
  }
};

/**
 * Global multer error handler middleware.
 */
const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res
        .status(400)
        .json(ApiResponse.error(`File too large. Maximum size is ${MAX_FILE_SIZE_MB}MB`, 400));
    }
    return res.status(400).json(ApiResponse.error(err.message, 400));
  }
  if (err) {
    return res.status(400).json(ApiResponse.error(err.message, 400));
  }
  next();
};

module.exports = { upload, verifyMagicBytes, handleUploadError };
