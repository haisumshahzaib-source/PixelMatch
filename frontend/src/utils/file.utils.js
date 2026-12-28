// ============================================================
// PixelMatch - File Utilities
// Pure functions for handling file operations.
// ============================================================

/**
 * Converts a file size in bytes to a human-readable string.
 * Example: 1048576 -> "1.00 MB"
 */
export const formatFileSize = (bytes) => {
  if (!bytes || bytes === 0) return "0 Bytes";
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const index = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${sizes[index]}`;
};

/**
 * Extracts the file extension from a filename.
 * Example: "photo.jpg" -> "jpg"
 */
export const getFileExtension = (filename) => {
  if (!filename) return "";
  return filename.split(".").pop().toLowerCase();
};

/**
 * Returns the base filename without extension.
 * Example: "portfolio_photo.jpg" -> "portfolio_photo"
 */
export const getFileBaseName = (filename) => {
  if (!filename) return "";
  return filename.replace(/\.[^/.]+$/, "");
};

/**
 * Creates an object URL for local preview of a selected file.
 * Caller is responsible for calling URL.revokeObjectURL() on cleanup.
 */
export const createLocalPreviewUrl = (file) => {
  if (!file) return null;
  return URL.createObjectURL(file);
};

/**
 * Converts a base64 data URL to a Blob object.
 */
export const base64ToBlob = (dataURL) => {
  const [header, data] = dataURL.split(",");
  const mime = header.match(/:(.*?);/)[1];
  const binary = atob(data);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
};

/**
 * Returns true if the file is an accepted image type.
 */
export const isImageFile = (file) => {
  const accepted = ["image/jpeg", "image/png", "image/webp"];
  return accepted.includes(file?.type);
};

/**
 * Generates a sanitised filename by replacing spaces and special characters.
 * Example: "My Photo!.jpg" -> "my-photo.jpg"
 */
export const sanitizeFilename = (filename) => {
  if (!filename) return "";
  return filename
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/(^-|-$)/g, "");
};
