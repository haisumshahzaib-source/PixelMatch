// ============================================================
// PixelMatch - App Utilities
// General-purpose pure utility functions.
// ============================================================

/**
 * Constructs a parameterised URL by replacing :param placeholders.
 * Example: buildUrl("/bookings/:id", { id: "abc123" }) -> "/bookings/abc123"
 */
export const buildUrl = (template, params = {}) => {
  return Object.entries(params).reduce(
    (url, [key, value]) => url.replace(`:${key}`, encodeURIComponent(value)),
    template
  );
};

/**
 * Builds a query string from an object, omitting null/undefined/empty values.
 * Example: buildQueryString({ page: 1, category: "Wedding" }) -> "page=1&category=Wedding"
 */
export const buildQueryString = (params = {}) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== "") {
      query.append(key, value);
    }
  });
  return query.toString();
};

/**
 * Truncates a string to maxLength characters and appends "..." if needed.
 */
export const truncateText = (text, maxLength = 100) => {
  if (!text) return "";
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
};

/**
 * Capitalises the first letter of a string.
 */
export const capitalise = (str) => {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
};

/**
 * Converts a snake_case or kebab-case string to Title Case.
 * Example: "booking_request" -> "Booking Request"
 */
export const toTitleCase = (str) => {
  if (!str) return "";
  return str
    .replace(/[-_]/g, " ")
    .replace(/\w\S*/g, (word) => capitalise(word));
};

/**
 * Returns a colour class string based on a status value.
 * Used to apply consistent status badge colours.
 */
export const getStatusColorClass = (status) => {
  const map = {
    pending:      "status-pending",
    accepted:     "status-accepted",
    rejected:     "status-rejected",
    active:       "status-active",
    completed:    "status-completed",
    cancelled:    "status-cancelled",
    approved:     "status-approved",
    open:         "status-open",
    under_review: "status-under-review",
    resolved:     "status-resolved",
    dismissed:    "status-dismissed",
    paid:         "status-paid",
    unpaid:       "status-unpaid",
    partial:      "status-partial",
    refunded:     "status-refunded",
  };
  return map[status?.toLowerCase()] || "status-default";
};

/**
 * Deep clones a JSON-serialisable object.
 */
export const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

/**
 * Debounces a function call by the given delay in milliseconds.
 */
export const debounce = (fn, delay = 300) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
};

/**
 * Returns a formatted price string.
 * Example: formatPrice(5000) -> "PKR 5,000"
 */
export const formatPrice = (amount, currency = "PKR") => {
  if (amount === null || amount === undefined) return "";
  return `${currency} ${Number(amount).toLocaleString("en-PK")}`;
};
