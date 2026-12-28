// ============================================================
// PixelMatch - Date Formatting Utilities
// Pure functions for formatting dates across the platform.
// ============================================================

/**
 * Formats a date string or Date object to "DD MMM YYYY"
 * Example: 25 Sep 2026
 */
export const formatDisplayDate = (date) => {
  if (!date) return "";
  return new Date(date).toLocaleDateString("en-GB", {
    day:   "2-digit",
    month: "short",
    year:  "numeric",
  });
};

/**
 * Formats a date to "DD MMM YYYY, HH:MM AM/PM"
 * Example: 25 Sep 2026, 10:30 AM
 */
export const formatDisplayDateTime = (date) => {
  if (!date) return "";
  return new Date(date).toLocaleString("en-GB", {
    day:    "2-digit",
    month:  "short",
    year:   "numeric",
    hour:   "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

/**
 * Returns relative time label.
 * Examples: "Just now", "5 minutes ago", "3 hours ago", "Yesterday"
 */
export const formatRelativeTime = (date) => {
  if (!date) return "";
  const now  = new Date();
  const then = new Date(date);
  const diffMs = now - then;
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1)   return "Just now";
  if (diffMins < 60)  return `${diffMins} minute${diffMins > 1 ? "s" : ""} ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7)   return `${diffDays} days ago`;
  return formatDisplayDate(date);
};

/**
 * Formats a date to ISO "YYYY-MM-DD" for API payloads and calendar inputs.
 */
export const formatISODate = (date) => {
  if (!date) return "";
  const d = new Date(date);
  return d.toISOString().split("T")[0];
};

/**
 * Returns true if the given date falls today.
 */
export const isToday = (date) => {
  if (!date) return false;
  const today = new Date();
  const check = new Date(date);
  return (
    today.getFullYear() === check.getFullYear() &&
    today.getMonth()    === check.getMonth()    &&
    today.getDate()     === check.getDate()
  );
};

/**
 * Returns true if date1 is before date2.
 */
export const isBefore = (date1, date2) =>
  new Date(date1) < new Date(date2);

/**
 * Returns true if date1 is after date2.
 */
export const isAfter = (date1, date2) =>
  new Date(date1) > new Date(date2);
