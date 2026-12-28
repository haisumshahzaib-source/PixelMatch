// ============================================================
// PixelMatch - Chat photo sorting
// When a photographer sends several photos in chat, the app asks the upload
// endpoint to classify each one (solo/couple, half/full body) and sends them
// in the same order as album delivery: solo half, solo full, couple half,
// couple full, then unsorted.
//
// Only the file that was just uploaded is classified, so the vision model can
// never be pointed at an arbitrary URL. This never throws: when the
// classifier is missing, slow, rate-limited or unsure, the photo is
// "unsorted" and is still sent (last, in the order it was picked).
//
// The vision model's plan allows only a few photos a minute, so a rate-limit
// reply ("try again in 20 s") is waited out and retried, as long as the photo's
// time budget allows; the app sends photos one at a time.
//
//   CHAT_PHOTO_CLASSIFY_TIMEOUT_MS   per-photo budget, waits included (default 45000)
// ============================================================

const classifier = require("./photoClassifier");
const { categoryFromClassification, PHOTO_CATEGORIES } = require("../utils/deliverySort");

// rank = position in the album delivery sequence, so the app never keeps its own copy of the order.
const withRank = ({ category, reason }) => ({ category, reason, rank: PHOTO_CATEGORIES.indexOf(category) });

const timeoutMs = () => {
  const value = Number(process.env.CHAT_PHOTO_CLASSIFY_TIMEOUT_MS);
  return Number.isFinite(value) && value >= 1000 ? value : 45000;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const withTimeout = (promise, ms) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new classifier.ClassifierError("Classification timed out.", { transient: true })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

const reasonFor = (err) => {
  if (err?.fatal) return "unavailable";
  if (err?.retryAfterMs != null) return "busy";
  if (/timed out/i.test(err?.message || "")) return "timeout";
  return "error";
};

/**
 * Classify one uploaded chat photo for delivery order.
 * @param {string} url  URL of the photo this request just uploaded
 * @returns {Promise<{category: string, reason: string|null, rank: number}>}
 */
async function classifyChatPhoto(url) {
  if (!url) return withRank({ category: "unsorted", reason: "error" });
  if (!classifier.isConfigured()) return withRank({ category: "unsorted", reason: "not_configured" });
  const deadline = Date.now() + timeoutMs();
  for (;;) {
    try {
      const result = await withTimeout(classifier.classifyPhoto(url), Math.max(1000, deadline - Date.now()));
      return withRank(categoryFromClassification(result));
    } catch (err) {
      const left = deadline - Date.now();
      // Rate-limited (or a provider briefly down): wait it out if the budget allows.
      if (err?.retryAfterMs != null && err.retryAfterMs + 2000 < left) {
        await wait(err.retryAfterMs);
        continue;
      }
      console.warn("[chat-sort] photo left unsorted:", err?.message);
      return withRank({ category: "unsorted", reason: reasonFor(err) });
    }
  }
}

module.exports = { classifyChatPhoto };
