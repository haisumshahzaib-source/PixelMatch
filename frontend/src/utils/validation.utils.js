// ============================================================
// PixelMatch - Validation Utilities
// Pure validation functions used across forms.
// ============================================================

/**
 * Returns true if the string is a valid email address.
 */
export const isValidEmail = (email) => {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(String(email).toLowerCase());
};

/**
 * Returns true if password meets minimum requirements:
 * - At least 8 characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one digit
 * - At least one special character
 */
export const isValidPassword = (password) => {
  const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
  return regex.test(password);
};

/**
 * Returns true if the two passwords match.
 */
export const doPasswordsMatch = (password, confirmPassword) =>
  password === confirmPassword;

/**
 * Returns true if the value is a non-empty string after trimming.
 */
export const isNonEmpty = (value) =>
  typeof value === "string" && value.trim().length > 0;

/**
 * Returns true if value is a valid Pakistani phone number.
 * Accepted formats: 03xx-xxxxxxx, +923xxxxxxxxx, 923xxxxxxxxx
 */
export const isValidPakistaniPhone = (phone) => {
  const regex = /^(?:\+92|92|0)3[0-9]{9}$/;
  return regex.test(phone.replace(/[-\s]/g, ""));
};

/**
 * Returns true if the given URL is a valid HTTPS URL.
 */
export const isValidUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * Returns true if the number is within the min-max range (inclusive).
 */
export const isInRange = (value, min, max) =>
  Number(value) >= min && Number(value) <= max;

/**
 * Returns true if the file type is among the accepted image types.
 */
export const isAcceptedImageType = (file) => {
  const accepted = ["image/jpeg", "image/png", "image/webp"];
  return accepted.includes(file?.type);
};

/**
 * Returns true if the file size is within the given MB limit.
 */
export const isWithinSizeLimit = (file, maxMB) =>
  file && file.size <= maxMB * 1024 * 1024;

/**
 * Returns an error message string if the rating is invalid, otherwise null.
 */
export const validateRating = (rating) => {
  if (!rating) return "Rating is required.";
  if (rating < 1 || rating > 5) return "Rating must be between 1 and 5.";
  return null;
};
