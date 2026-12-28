// ============================================================
// PixelMatch - live home feed.
// Tells every connected app "the public photographer feed changed" so open
// home screens refetch quietly. Only profile ids are sent, never personal
// data: each app re-reads the public /photographers list itself, which
// applies the usual rules (verified only, not suspended, filters).
// Changes are coalesced so a burst of saves becomes one broadcast.
// ============================================================

const { getIo } = require("./realtime");

const COALESCE_MS = 1000;

// Profile fields that change what the feed shows.
const PROFILE_FEED_FIELDS = [
  "bio", "categories", "experience", "basePrice", "priceDescription", "location",
  "portfolio", "packages", "averageRating", "totalReviews", "verificationStatus",
  "currentRole", "isProfileComplete", "user",
];

// Account fields shown on (or hiding) a feed card.
const USER_FEED_FIELDS = [
  "fullName", "avatar", "isActive", "isSuspended", "isBlocked", "rating", "location",
];

let pending = new Set();
let timer = null;

function flush() {
  timer = null;
  const ids = [...pending];
  pending = new Set();
  const io = getIo();
  if (!io || ids.length === 0) return;
  io.emit("feed:update", { photographerIds: ids, at: new Date().toISOString() });
}

/** Queue a feed refresh for one photographer profile (id may be null). */
function markFeedChanged(profileId) {
  if (!getIo()) return;
  pending.add(profileId ? String(profileId) : "*");
  if (!timer) {
    timer = setTimeout(flush, COALESCE_MS);
    if (typeof timer.unref === "function") timer.unref();
  }
}

/** Top-level keys an update document touches, operators unwrapped. */
function updatedKeys(update) {
  if (!update) return [];
  const keys = [];
  for (const [k, v] of Object.entries(update)) {
    if (k.startsWith("$") && v && typeof v === "object") {
      for (const inner of Object.keys(v)) keys.push(inner.split(".")[0]);
    } else if (!k.startsWith("$")) {
      keys.push(k.split(".")[0]);
    }
  }
  return keys;
}

function touchesAny(keys, fields) {
  return keys.some((k) => fields.includes(k));
}

module.exports = {
  COALESCE_MS,
  PROFILE_FEED_FIELDS,
  USER_FEED_FIELDS,
  markFeedChanged,
  updatedKeys,
  touchesAny,
  _flushNow: () => { if (timer) clearTimeout(timer); flush(); },
};
