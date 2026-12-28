// ============================================================
// PixelMatch - AI Service Client
// Thin HTTP client for the Python computer-vision microservice (ai-service/).
//
//   AI_SERVICE_URL          default http://localhost:8000
//   AI_SERVICE_ENABLED      set to "false" to switch every call off
//   AI_SERVICE_TIMEOUT_MS   per-request timeout (default 20000)
//   AI_SERVICE_COOLDOWN_MS  pause after the service is unreachable (default 30000)
//   AI_SERVICE_API_KEY      shared secret, sent as X-API-Key (must match the service)
//
// If the service is down, calls fail fast for the cooldown window instead of
// stalling every request (e.g. a 30-image mood board upload).
// ============================================================

class AiServiceError extends Error {
  /**
   * @param {string} message  safe to show to API clients
   * @param {{status?: number, code?: string}} [opts]
   */
  constructor(message, { status = 502, code = "AI_SERVICE_ERROR" } = {}) {
    super(message);
    this.name = "AiServiceError";
    this.status = status;
    this.code = code;
  }
}

let unavailableUntil = 0;
let lastProbeAt = 0;

const config = () => ({
  enabled:    process.env.AI_SERVICE_ENABLED !== "false",
  baseUrl:    normalizeServiceUrl(process.env.AI_SERVICE_URL || "http://localhost:8000"),
  timeoutMs:  Number(process.env.AI_SERVICE_TIMEOUT_MS) || 20000,
  cooldownMs: Number(process.env.AI_SERVICE_COOLDOWN_MS) || 30000,
  // During the cooldown, check /health at most this often so a restarted service is used at once.
  probeIntervalMs: process.env.AI_SERVICE_PROBE_INTERVAL_MS !== undefined
    ? Number(process.env.AI_SERVICE_PROBE_INTERVAL_MS)
    : 3000,
  apiKey:     process.env.AI_SERVICE_API_KEY || "",
});

function normalizeServiceUrl(value) {
  const raw = String(value).trim().replace(/\/+$/, "");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
    ? raw
    : `${process.env.NODE_ENV === "production" ? "https" : "http"}://${raw}`;
  try {
    const parsed = new URL(withScheme);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) throw new Error('invalid scheme');
    return parsed.toString().replace(/\/+$/, "");
  } catch (_) {
    throw new Error("AI_SERVICE_URL must be a valid http(s) URL or hostname.");
  }
}

// Statuses whose `detail` text is written by the AI service for end users.
const PASSTHROUGH = new Set([400, 413, 422, 502]);

const detailOf = (body) => (body && typeof body.detail === "string" ? body.detail : null);

const metrics = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  totalLatencyMs: 0,
  lastCheckedAt: null,
  lastError: null,
};

const request = async (path, { method = "GET", json, form, bypassBreaker = false } = {}) => {
  const cfg = config();
  metrics.totalRequests++;
  metrics.lastCheckedAt = new Date();
  const startTime = Date.now();

  if (!cfg.enabled) {
    metrics.failedRequests++;
    metrics.lastError = "AI features are disabled.";
    throw new AiServiceError("AI features are disabled.", { status: 503, code: "AI_DISABLED" });
  }
  if (!bypassBreaker && Date.now() < unavailableUntil && !(await probeRecovered(cfg))) {
    metrics.failedRequests++;
    metrics.lastError = "AI service is temporarily unavailable.";
    throw new AiServiceError("AI service is temporarily unavailable.", { status: 503, code: "AI_UNAVAILABLE" });
  }

  const headers = {};
  if (cfg.apiKey) headers["X-API-Key"] = cfg.apiKey;
  let body;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form) {
    body = form; // fetch sets the multipart boundary itself
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  let res;
  try {
    res = await fetch(`${cfg.baseUrl}${path}`, { method, headers, body, signal: controller.signal });
  } catch (err) {
    const elapsed = Date.now() - startTime;
    metrics.failedRequests++;
    metrics.lastError = err.message;
    if (Date.now() >= unavailableUntil) {
      console.warn(`[ai] service unreachable (${err.name === "AbortError" ? "timeout" : err.cause?.code || err.message}); pausing AI calls for ${cfg.cooldownMs / 1000}s`);
    }
    unavailableUntil = Date.now() + cfg.cooldownMs;
    lastProbeAt = Date.now();
    throw new AiServiceError("AI service is unreachable.", { status: 503, code: "AI_UNAVAILABLE" });
  } finally {
    clearTimeout(timer);
  }

  const elapsed = Date.now() - startTime;
  let payload = null;
  try {
    payload = await res.json();
  } catch (_) { /* non-JSON body */ }

  if (res.ok) {
    unavailableUntil = 0;
    metrics.successfulRequests++;
    metrics.totalLatencyMs += elapsed;
    if (payload === null) throw new AiServiceError("AI service returned an invalid response.");
    return payload;
  }
  metrics.failedRequests++;
  metrics.lastError = detailOf(payload) || `HTTP ${res.status}`;
  if (PASSTHROUGH.has(res.status)) {
    throw new AiServiceError(detailOf(payload) || "The AI service could not process this request.", {
      status: res.status === 502 ? 502 : res.status,
      code: res.status === 502 ? "AI_SERVICE_ERROR" : "AI_BAD_INPUT",
    });
  }
  if (res.status === 401 || res.status === 403) {
    console.error("[ai] service rejected our credentials - check AI_SERVICE_API_KEY on both sides");
    throw new AiServiceError("AI service is misconfigured.", { status: 502, code: "AI_MISCONFIGURED" });
  }
  throw new AiServiceError("AI service failed to process the request.", { status: 502, code: "AI_SERVICE_ERROR" });
};

/** Shape stored in MongoDB (see models/schemas/aiAnalysisSchema.js). */
const toStoredAnalysis = (data) => {
  if (!data || typeof data !== "object" || !Array.isArray(data.dominantColors) || !Array.isArray(data.tags)) {
    throw new AiServiceError("AI service returned an unexpected analysis format.");
  }
  return {
    dominantColors: data.dominantColors.slice(0, 5).map((c) => ({ hex: String(c.hex), ratio: Number(c.ratio) || 0 })),
    colorTemperature: data.colorTemperature
      ? { label: String(data.colorTemperature.label), score: Number(data.colorTemperature.score) || 0 }
      : undefined,
    tags: data.tags.slice(0, 12).map(String),
    tagScores: data.tagScores && typeof data.tagScores === "object" ? data.tagScores : {},
    sceneType: data.sceneType ? String(data.sceneType) : "General",
    confidence: Number(data.confidence) || 0,
    status: "done",
    error: null,
    retryCount: 0,
    analyzedAt: new Date(),
  };
};

const assertHttpUrl = (value) => {
  let parsed;
  try {
    parsed = new URL(String(value));
  } catch (_) {
    throw new AiServiceError("A valid image URL is required.", { status: 400, code: "AI_BAD_INPUT" });
  }
  if (!["http:", "https:"].includes(parsed.protocol) || String(value).length > 2048) {
    throw new AiServiceError("Only http(s) image URLs are supported.", { status: 400, code: "AI_BAD_INPUT" });
  }
  return parsed.toString();
};

/**
 * During the cooldown: a quick, throttled /health check. Returns true (and ends the
 * cooldown) when the service answers again, e.g. right after it was restarted.
 */
async function probeRecovered(cfg) {
  if (Date.now() - lastProbeAt < cfg.probeIntervalMs) return false;
  lastProbeAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(2000, cfg.timeoutMs));
  try {
    const headers = cfg.apiKey ? { "X-API-Key": cfg.apiKey } : {};
    const res = await fetch(`${cfg.baseUrl}/health`, { headers, signal: controller.signal });
    if (!res.ok) return false;
    unavailableUntil = 0;
    console.info("[ai] service is reachable again; resuming AI calls");
    return true;
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** GET /health of the AI service (bypasses the cooldown and resets it on success). */
const health = () => request("/health", { bypassBreaker: true });

/** Analyze image bytes. Returns the stored-analysis shape. */
const analyzeBuffer = async (buffer, { filename = "image", mimeType = "application/octet-stream" } = {}) => {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mimeType }), filename);
  return toStoredAnalysis(await request("/analyze", { method: "POST", form }));
};

/** Analyze an image by URL (the AI service downloads it, blocking private addresses). */
const analyzeUrl = async (url) => {
  const form = new FormData();
  form.append("url", assertHttpUrl(url));
  return toStoredAnalysis(await request("/analyze", { method: "POST", form }));
};

/** Like analyzeBuffer but never throws: returns null when analysis is not possible. */
const tryAnalyzeBuffer = async (buffer, opts) => {
  try {
    return await analyzeBuffer(buffer, opts);
  } catch (err) {
    if (!(err instanceof AiServiceError) || !["AI_UNAVAILABLE", "AI_DISABLED"].includes(err.code)) {
      console.warn(`[ai] analysis skipped: ${err.message}`);
    }
    return null;
  }
};

/**
 * Rank candidate portfolios against a reference.
 * @param {{referenceFeatures?: object, referenceImageUrl?: string, candidatePortfolios: object[], limit?: number, minScore?: number}} payload
 */
const recommend = (payload) => request("/recommend", { method: "POST", json: payload });

/** Aggregate data for the AI admin monitoring dashboard (FR-17, T6.4). */
const getAdminMonitorData = async () => {
  let healthStatus = null;
  let latencyMs = 0;
  const start = Date.now();
  try {
    healthStatus = await health();
    latencyMs = Date.now() - start;
  } catch (err) {
    healthStatus = { status: "unreachable", error: err.message };
    latencyMs = Date.now() - start;
  }

  let totalImages = 0;
  let completed = 0;
  let failed = 0;
  let pending = 0;
  const tagCounts = {};
  let profilesWithAiPortfolio = 0;

  try {
    const MoodBoard = require("../models/MoodBoard");
    const PhotographerProfile = require("../models/PhotographerProfile");

    const moodBoards = await MoodBoard.find({}, "images").lean();
    for (const mb of moodBoards) {
      for (const img of mb.images || []) {
        totalImages++;
        const st = img.aiAnalysis?.status || (img.aiAnalysis?.tags?.length ? "done" : "pending");
        if (st === "done") completed++;
        else if (st === "failed") failed++;
        else pending++;

        for (const t of img.aiAnalysis?.tags || []) {
          tagCounts[t] = (tagCounts[t] || 0) + 1;
        }
      }
    }

    profilesWithAiPortfolio = await PhotographerProfile.countDocuments({
      "portfolio.aiAnalysis.tags": { $exists: true, $ne: [] },
    });
  } catch (dbErr) {
    console.warn("[ai] admin monitor could not aggregate DB counts:", dbErr.message);
  }

  const topTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }));

  return {
    service: {
      status: healthStatus.status === "ok" ? "healthy" : "degraded",
      url: config().baseUrl,
      enabled: config().enabled,
      latencyMs,
      detector: healthStatus.detector || null,
      version: healthStatus.version || "unknown",
      error: healthStatus.error || null,
    },
    metrics: {
      totalRequests: metrics.totalRequests,
      successfulRequests: metrics.successfulRequests,
      failedRequests: metrics.failedRequests,
      avgLatencyMs: metrics.successfulRequests > 0 ? Math.round(metrics.totalLatencyMs / metrics.successfulRequests) : 0,
      lastCheckedAt: metrics.lastCheckedAt,
      lastError: metrics.lastError,
    },
    counts: {
      totalImagesAnalyzed: totalImages,
      completed,
      failed,
      pending,
      profilesWithAiPortfolio,
    },
    topTags,
  };
};

/** Test helper: clear the unavailable-cooldown and reset metrics. */
const _resetForTests = () => {
  unavailableUntil = 0;
  lastProbeAt = 0;
  metrics.totalRequests = 0;
  metrics.successfulRequests = 0;
  metrics.failedRequests = 0;
  metrics.totalLatencyMs = 0;
  metrics.lastCheckedAt = null;
  metrics.lastError = null;
};

module.exports = {
  AiServiceError,
  health,
  analyzeBuffer,
  analyzeUrl,
  tryAnalyzeBuffer,
  recommend,
  toStoredAnalysis,
  getAdminMonitorData,
  _resetForTests,
};
