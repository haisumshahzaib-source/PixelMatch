// ============================================================
// PixelMatch - Delivery Sort Rules
// Category sequence, minimum photo count, and ordering used when
// a photographer sorts and sends a booking's album to the client.
// ============================================================

const MIN_DELIVERY_PHOTOS = 20;

// Delivery sequence. "unsorted" always goes last and blocks sending.
const PHOTO_CATEGORIES = ["solo_half", "solo_full", "couple_half", "couple_full", "unsorted"];

const minConfidence = () => {
  const value = Number(process.env.DELIVERY_SORT_MIN_CONFIDENCE);
  return Number.isFinite(value) && value > 0 && value <= 1 ? value : 0.7;
};

/**
 * Map a classifier result to a category.
 * @param {{subjects: string, framing: string, confidence: number}} result
 * @returns {{category: string, reason: string|null}}
 */
const categoryFromClassification = (result, threshold = minConfidence()) => {
  if (!result) return { category: "unsorted", reason: "error" };
  const { subjects, framing, confidence } = result;
  if (!["solo", "couple"].includes(subjects) || !["half", "full"].includes(framing)) {
    return { category: "unsorted", reason: "other" };
  }
  if (!(Number(confidence) >= threshold)) {
    return { category: "unsorted", reason: "low_confidence" };
  }
  return { category: `${subjects}_${framing}`, reason: null };
};

/**
 * Group photos by category in delivery sequence, keeping the incoming order
 * within each group. Returns [{ id, category, sortIndex }].
 * @param {{id: string, category?: string}[]} photos  already in within-group order
 */
const orderPhotos = (photos) => {
  const groups = new Map(PHOTO_CATEGORIES.map((c) => [c, []]));
  for (const photo of photos) {
    const category = groups.has(photo.category) ? photo.category : "unsorted";
    groups.get(category).push(photo.id);
  }
  const ordered = [];
  for (const category of PHOTO_CATEGORIES) {
    for (const id of groups.get(category)) ordered.push({ id, category, sortIndex: ordered.length });
  }
  return ordered;
};

/** Auto-sort order: within each group, upload order. */
const autoOrder = (photos) =>
  orderPhotos(
    [...photos]
      .sort((a, b) => (a.uploadIndex ?? 0) - (b.uploadIndex ?? 0))
      .map((p) => ({ id: String(p._id), category: p.category }))
  );

/** Why an album cannot be sent yet, or null when it can. */
const deliveryBlocker = (photos) => {
  const total = photos.length;
  if (total < MIN_DELIVERY_PHOTOS) {
    return `At least ${MIN_DELIVERY_PHOTOS} photos are required before delivery (currently ${total}).`;
  }
  const unsorted = photos.filter((p) => !p.category || p.category === "unsorted").length;
  if (unsorted > 0) {
    return `${unsorted} photo(s) are still Unsorted. Move them into a category before sending.`;
  }
  return null;
};

module.exports = {
  MIN_DELIVERY_PHOTOS,
  PHOTO_CATEGORIES,
  minConfidence,
  categoryFromClassification,
  orderPhotos,
  autoOrder,
  deliveryBlocker,
};
