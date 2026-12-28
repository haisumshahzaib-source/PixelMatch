// ============================================================
// PixelMatch - Album Delivery Sort Job
// Classifies an album's photos in batches (with timeout + retry),
// records per-photo progress, then writes the delivery order.
//
//   PHOTO_CLASSIFY_BATCH_SIZE   photos classified in parallel (default 1;
//                               raise only on a provider tier with higher rate limits)
//   PHOTO_CLASSIFY_RETRIES      extra attempts after connection errors/timeouts (default 4)
//   PHOTO_CLASSIFY_TIMEOUT_MS   per-attempt timeout (default 30000)
//   PHOTO_CLASSIFY_RATE_LIMIT_RETRIES  waits allowed after HTTP 429 (default 20)
//   PHOTO_SORT_AUTO_RESUME_MAX  automatic resumes after a usage-limit pause,
//                               per Sort press (default 5; 0 disables)
// ============================================================

const Album = require("../models/Album");
const classifier = require("./photoClassifier");
const { autoOrder, categoryFromClassification } = require("../utils/deliverySort");

// A run with no progress for this long is treated as abandoned (e.g. server restarted mid-run).
const STALE_RUN_MS = 10 * 60 * 1000;
const MAX_RATE_LIMIT_WAIT_MS = 60 * 1000;
// Never resume sooner than this after a usage-limit pause.
const MIN_RESUME_DELAY_MS = 60 * 1000;
// setTimeout's ceiling (~24.8 days); longer waits re-arm when it fires.
const MAX_TIMER_MS = 2 ** 31 - 1;

const settings = () => ({
  batchSize: Math.max(1, Number(process.env.PHOTO_CLASSIFY_BATCH_SIZE) || 1),
  retries: Math.max(0, Number(process.env.PHOTO_CLASSIFY_RETRIES ?? 4)),
  rateLimitRetries: Math.max(0, Number(process.env.PHOTO_CLASSIFY_RATE_LIMIT_RETRIES ?? 20)),
  timeoutMs: Number(process.env.PHOTO_CLASSIFY_TIMEOUT_MS) || 30000,
  retryDelayMs: Number(process.env.PHOTO_CLASSIFY_RETRY_DELAY_MS ?? 1000),
  maxAutoResumes: Math.max(0, Number(process.env.PHOTO_SORT_AUTO_RESUME_MAX ?? 5)),
});

const isSortRunning = (album) => {
  const lastSeen = album.sorting?.heartbeatAt || album.sorting?.startedAt;
  return album.sorting?.status === "running" && Boolean(lastSeen) &&
    Date.now() - new Date(lastSeen).getTime() < STALE_RUN_MS;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const withTimeout = (promise, ms) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new classifier.ClassifierError("Classification timed out.")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

// The provider asked us to wait longer than we are willing to (e.g. a daily
// token quota), or rejected our key/model. Stops the whole run instead of
// failing photo after photo.
class StopRunError extends Error {
  constructor(message, { resumeAfterMs = null } = {}) {
    super(message);
    // Set for a usage limit: how long until the provider accepts requests again.
    this.resumeAfterMs = resumeAfterMs;
  }
}
const QUOTA_MESSAGE =
  "Automatic sorting has reached its usage limit for now. Sorted photos were kept; try Sort again later or move the rest manually.";
const PAUSED_MESSAGE =
  "Automatic sorting reached its usage limit. Sorted photos were kept and the rest will be sorted automatically when the limit resets.";
const MISCONFIGURED_MESSAGE =
  "Automatic sorting is not set up correctly on the server. Sorted photos were kept; move the rest manually or try again later.";

const classifyWithRetry = async (url, cfg, heartbeat) => {
  // Rate-limit waits (429) have their own budget so a slow provider tier
  // delays the run instead of dumping photos into Unsorted.
  let failures = 0;
  let rateLimits = 0;
  for (;;) {
    try {
      // Each provider has its own timeout; this caps one failover pass over all of them.
      return await withTimeout(classifier.classifyPhoto(url), classifier.timeoutBudgetMs?.() || cfg.timeoutMs + 5000);
    } catch (err) {
      if (err?.fatal) {
        console.error("[album-sort] stopping run:", err.message);
        throw new StopRunError(MISCONFIGURED_MESSAGE);
      }
      if (err && err.retryable === false) throw err;
      if (err?.retryAfterMs != null) {
        if (err.retryAfterMs > MAX_RATE_LIMIT_WAIT_MS) {
          throw new StopRunError(QUOTA_MESSAGE, { resumeAfterMs: err.retryAfterMs });
        }
        if (++rateLimits > cfg.rateLimitRetries) throw err;
        await heartbeat();
        await wait(err.retryAfterMs);
        continue;
      }
      if (++failures > cfg.retries) throw err;
      // Exponential backoff: 1s, 2s, 4s, 8s by default.
      await heartbeat();
      await wait(cfg.retryDelayMs * 2 ** (failures - 1));
    }
  }
};

/**
 * @param {object} run  { guard: filter matching only this run's draft album, heartbeat() }
 */
const classifyOne = async (run, photo, cfg) => {
  let update;
  try {
    const result = await classifyWithRetry(photo.url, cfg, run.heartbeat);
    const { category, reason } = categoryFromClassification(result);
    update = {
      "photos.$.category": category,
      "photos.$.categorySource": "auto",
      "photos.$.classification": { status: "done", ...result, reason, error: null, classifiedAt: new Date() },
    };
  } catch (err) {
    if (err instanceof StopRunError) throw err;
    update = {
      "photos.$.category": "unsorted",
      "photos.$.categorySource": "auto",
      "photos.$.classification": {
        status: "failed", reason: "error", error: String(err?.message || err).slice(0, 200), classifiedAt: new Date(),
      },
    };
  }
  const failed = update["photos.$.classification"].status === "failed";
  await Album.updateOne(
    { ...run.guard, "photos._id": photo._id },
    { $set: { ...update, "sorting.heartbeatAt": new Date() }, $inc: { "sorting.processed": 1, "sorting.failed": failed ? 1 : 0 } }
  );
};

/** Write the category order and finish the run, unless the album was sent or re-sorted meanwhile. */
const finishRun = async (run, status, error, extra = {}) => {
  const album = await Album.findOne(run.guard);
  if (!album) return false;
  const order = new Map(autoOrder(album.photos).map((o) => [o.id, o]));
  for (const photo of album.photos) {
    const o = order.get(String(photo._id));
    photo.category = o.category;
    photo.sortIndex = o.sortIndex;
  }
  album.sorting.status = status;
  album.sorting.finishedAt = new Date();
  album.sorting.error = error;
  album.sorting.resumeAt = extra.resumeAt ?? null;
  if (extra.autoResumes != null) album.sorting.autoResumes = extra.autoResumes;
  await album.save();
  return true;
};

// ------------------------------------------------------------
// Automatic resume after a usage-limit pause
// ------------------------------------------------------------
const resumeTimers = new Map();

/** Arm (or re-arm) the in-process timer that resumes a paused album. */
const scheduleResume = (albumId, resumeAt) => {
  const key = String(albumId);
  clearTimeout(resumeTimers.get(key));
  const delay = Math.min(Math.max(0, new Date(resumeAt).getTime() - Date.now()), MAX_TIMER_MS);
  const timer = setTimeout(() => {
    resumeTimers.delete(key);
    resumeSort(albumId).catch((err) => {
      // e.g. database briefly unreachable: try again shortly instead of staying paused.
      console.error("[album-sort] resume failed, retrying in 60s:", err.message);
      scheduleResume(albumId, Date.now() + MIN_RESUME_DELAY_MS);
    });
  }, delay);
  timer.unref?.();
  resumeTimers.set(key, timer);
};

/**
 * Restart a paused album's sort once its resumeAt has passed. A no-op if the
 * photographer re-sorted, sent the album, or the pause was replaced meanwhile.
 * @returns {Promise<boolean>} true when a run was started
 */
const resumeSort = async (albumId) => {
  const now = new Date();
  const claimed = await Album.findOneAndUpdate(
    { _id: albumId, status: "draft", "sorting.status": "paused", "sorting.resumeAt": { $lte: new Date(now.getTime() + 1000) } },
    {
      $set: {
        "sorting.status": "running", "sorting.total": 0, "sorting.processed": 0, "sorting.failed": 0,
        "sorting.startedAt": now, "sorting.heartbeatAt": now, "sorting.finishedAt": null,
        "sorting.error": null, "sorting.resumeAt": null,
      },
    },
    { new: true }
  );
  if (!claimed) {
    // Timer fired early (capped delay) or a newer pause exists: wait for that one.
    const paused = await Album.findOne({ _id: albumId, status: "draft", "sorting.status": "paused" }).lean();
    if (paused?.sorting?.resumeAt) scheduleResume(albumId, paused.sorting.resumeAt);
    return false;
  }
  console.log(`[album-sort] resuming album ${albumId} after usage-limit pause`);
  await runSort(claimed._id);
  return true;
};

/** On server start: re-arm timers for albums paused before a restart. */
const resumePausedSorts = async () => {
  const paused = await Album.find({ status: "draft", "sorting.status": "paused" }, { "sorting.resumeAt": 1 }).lean();
  for (const album of paused) scheduleResume(album._id, album.sorting.resumeAt || new Date());
  if (paused.length) console.log(`[album-sort] ${paused.length} paused sort(s) scheduled to resume`);
  return paused.length;
};

/**
 * Classify every photo that still needs it, then write category order.
 * Photos the photographer categorised by hand keep their category.
 * The caller must already have set sorting.status = "running".
 */
const runSort = async (albumId) => {
  const cfg = settings();
  let run;
  try {
    const album = await Album.findById(albumId).lean();
    // Every write is scoped to this run on a still-draft album, so a sent
    // album (or a newer run) is never modified by a run still in flight.
    run = { guard: { _id: albumId, status: "draft", "sorting.startedAt": album.sorting.startedAt } };
    run.heartbeat = () => Album.updateOne(run.guard, { $set: { "sorting.heartbeatAt": new Date() } });

    const pending = album.photos.filter(
      (p) => p.categorySource !== "manual" && p.classification?.status !== "done"
    );
    await Album.updateOne(run.guard, { $set: { "sorting.total": pending.length } });

    for (let i = 0; i < pending.length; i += cfg.batchSize) {
      if (!(await Album.exists(run.guard))) return;
      await Promise.all(pending.slice(i, i + cfg.batchSize).map((p) => classifyOne(run, p, cfg)));
    }

    const done = await Album.findOne(run.guard).lean();
    const failed = done ? done.sorting.failed : 0;
    await finishRun(run, "done", failed > 0
      ? `${failed} photo(s) could not be classified and were placed in Unsorted.`
      : null);
  } catch (err) {
    if (run && err instanceof StopRunError) {
      try {
        if (err.resumeAfterMs != null) {
          const current = await Album.findOne(run.guard).lean();
          const used = current?.sorting?.autoResumes || 0;
          if (current && used < cfg.maxAutoResumes) {
            const resumeAt = new Date(Date.now() + Math.max(err.resumeAfterMs, MIN_RESUME_DELAY_MS));
            if (await finishRun(run, "paused", PAUSED_MESSAGE, { resumeAt, autoResumes: used + 1 })) {
              scheduleResume(albumId, resumeAt);
            }
            return;
          }
        }
        await finishRun(run, "failed", err.message);
      } catch (_) { /* album gone or re-sorted */ }
      return;
    }
    console.error("[album-sort] run failed:", err.message);
    await Album.updateOne(
      run ? run.guard : { _id: albumId },
      { $set: { "sorting.status": "failed", "sorting.finishedAt": new Date(), "sorting.error": "Sorting failed. Please try again." } }
    ).catch(() => {});
  }
};

module.exports = { runSort, resumeSort, resumePausedSorts, isSortRunning, STALE_RUN_MS };
