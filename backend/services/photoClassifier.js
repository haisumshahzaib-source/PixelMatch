// ============================================================
// PixelMatch - Delivery Photo Classifier
// Vision-model call that labels a photo as solo/couple and
// half/full body for album delivery sorting.
//
// Providers are tried in order. When one is rate-limited, out of quota,
// rejects our key/model, or is down, it is put on hold and the next one
// is used for the same photo; it is tried again once its hold expires.
// Every provider must speak the OpenAI-compatible chat/completions API.
//
// Primary (Groq):
//   GROQ_API_KEY                  required (server-side only)
//   GROQ_VISION_MODEL             default qwen/qwen3.8-27b (must accept image input)
//   GROQ_VISION_REASONING_EFFORT  default "none" ("" to omit for non-reasoning models)
//
// Fallbacks, N = 1..20 in the order they should be tried:
//   PHOTO_CLASSIFIER_FALLBACK_N_API_KEY           required
//   PHOTO_CLASSIFIER_FALLBACK_N_MODEL             required (must accept image input)
//   PHOTO_CLASSIFIER_FALLBACK_N_BASE_URL          default Groq (https://api.groq.com/openai/v1)
//   PHOTO_CLASSIFIER_FALLBACK_N_REASONING_EFFORT  default "none" on Groq, unset elsewhere
//   PHOTO_CLASSIFIER_FALLBACK_N_JSON_MODE         default true (send response_format json_object)
//   PHOTO_CLASSIFIER_FALLBACK_N_INLINE_IMAGES     default false (send Cloudinary photos as
//                                                 base64 for providers that cannot fetch URLs)
//
//   PHOTO_CLASSIFY_TIMEOUT_MS     per-provider call timeout (default 30000)
// ============================================================

const fs = require("fs");
const path = require("path");
const { z } = require("zod");

const PUBLIC_UPLOADS = path.resolve(__dirname, "../public/uploads");
const MAX_EDGE_PX = 1024;
const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
const MAX_FALLBACKS = 20;
// How long a provider is skipped after it rejects our key/model, or errors/times out.
const FATAL_HOLD_MS = 60 * 60 * 1000;
const TRANSIENT_HOLD_MS = 15 * 1000;
// A rate-limit or outage wait up to this long is preferred over failing the photo.
const SHORT_WAIT_MS = 60 * 1000;
// Remote photos are inlined (for providers that cannot fetch URLs) only from
// our own Cloudinary account, without redirects, and up to this size.
const MAX_INLINE_BYTES = 20 * 1024 * 1024;
const isOwnCloudinaryUrl = (url) => {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "res.cloudinary.com" && u.pathname.startsWith(`/${cloud}/`);
  } catch (_) {
    return false;
  }
};

const resultSchema = z.object({
  subjects: z.enum(["solo", "couple", "other"]),
  framing: z.enum(["half", "full", "other"]),
  confidence: z.coerce.number().min(0).max(1),
});

const PROMPT = [
  "Classify this event photograph for album sorting.",
  'subjects: "solo" if exactly one person is the subject, "couple" if exactly two people are the subjects, otherwise "other" (groups, no people, objects, venues).',
  'framing: "full" only if the subjects are shown head to feet (feet visible or cut off at the ankles at most).',
  '"half" for any closer framing: head-and-shoulders, chest-up, waist-up, thigh-up, knee-up, three-quarter length, or seated with the legs cropped.',
  'Use "other" only if you cannot tell how the subjects are framed.',
  "confidence: your confidence from 0 to 1 that BOTH labels are correct.",
  'Respond with only a JSON object: {"subjects": "...", "framing": "...", "confidence": 0.0}',
].join("\n");

class ClassifierError extends Error {
  constructor(message, { retryable = true, retryAfterMs = null, fatal = false, transient = false, detail = null } = {}) {
    super(message);
    // Provider-supplied text: logged, never stored or shown to users.
    this.detail = detail;
    this.name = "ClassifierError";
    this.retryable = retryable;
    // Set when the provider rate-limited us (HTTP 429).
    this.retryAfterMs = retryAfterMs;
    // Set when every photo would fail the same way (bad key, unknown model),
    // so the sort run should stop instead of filling Unsorted.
    this.fatal = fatal;
    // Set for provider outages: 5xx, network errors, timeouts.
    this.transient = transient;
  }
}

/**
 * Pull the JSON object out of the model's reply. Reasoning models can wrap
 * the answer in <think>…</think> or add text around it.
 */
const extractJson = (content) => {
  const text = String(content || "").replace(/<think>[\s\S]*?(<\/think>|$)/gi, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("no JSON object in reply");
  return JSON.parse(text.slice(start, end + 1));
};

/** Wait requested by a 429: retry-after header, else "try again in 1h2m3.5s" in the message. */
const retryAfterMs = (err) => {
  const header = err?.headers?.["retry-after"] ?? err?.headers?.get?.("retry-after");
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const match = /try again in ((?:\d+(?:\.\d+)?(?:ms|h|m|s))+)/i.exec(String(err?.message || ""));
  if (match) {
    const units = { ms: 1, h: 3600000, m: 60000, s: 1000 };
    const ms = [...match[1].matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/gi)]
      .reduce((sum, [, n, unit]) => sum + Number(n) * units[unit.toLowerCase()], 0);
    if (ms > 0) return Math.ceil(ms);
  }
  return 10000;
};

// ------------------------------------------------------------
// Provider list
// ------------------------------------------------------------
const isGroq = (baseUrl) => /(^|\.)groq\.com$/i.test(safeHost(baseUrl));
const safeHost = (url) => {
  try {
    return new URL(url).hostname;
  } catch (_) {
    return "";
  }
};
const flag = (value, fallback) =>
  value == null || value === "" ? fallback : !["false", "0", "no", "off"].includes(String(value).toLowerCase());

const providers = () => {
  const env = process.env;
  const timeoutMs = Number(env.PHOTO_CLASSIFY_TIMEOUT_MS) || 30000;
  const list = [];
  if (env.GROQ_API_KEY) {
    list.push({
      id: "primary",
      baseUrl: GROQ_BASE_URL,
      apiKey: env.GROQ_API_KEY,
      model: env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b",
      // Qwen 3.x reasons before answering unless told not to; reasoning tokens
      // eat the small output budget and leave no JSON.
      reasoningEffort: env.GROQ_VISION_REASONING_EFFORT ?? "none",
      jsonMode: true,
      inlineImages: false,
      timeoutMs,
    });
  }
  for (let n = 1; n <= MAX_FALLBACKS; n++) {
    const prefix = `PHOTO_CLASSIFIER_FALLBACK_${n}_`;
    const apiKey = env[`${prefix}API_KEY`];
    const model = env[`${prefix}MODEL`];
    if (!apiKey || !model) continue;
    const baseUrl = (env[`${prefix}BASE_URL`] || GROQ_BASE_URL).replace(/\/+$/, "");
    if (!/^https:\/\//i.test(baseUrl)) {
      console.error(`[photo-classifier] ${prefix}BASE_URL must use https://; fallback ${n} ignored.`);
      continue;
    }
    list.push({
      id: `fallback${n}`,
      baseUrl,
      apiKey,
      model,
      reasoningEffort: env[`${prefix}REASONING_EFFORT`] ?? (isGroq(baseUrl) ? "none" : ""),
      jsonMode: flag(env[`${prefix}JSON_MODE`], true),
      inlineImages: flag(env[`${prefix}INLINE_IMAGES`], false),
      timeoutMs,
    });
  }
  for (const p of list) p.label = `${p.id} (${safeHost(p.baseUrl)} ${p.model})`;
  return list;
};

const isConfigured = () => providers().length > 0;
const providerCount = () => providers().length;
/** Worst-case time for one failover pass: each call, plus a download for inlining providers. */
const timeoutBudgetMs = () =>
  providers().reduce((sum, p) => sum + p.timeoutMs * (p.inlineImages ? 2 : 1), 0) + 5000;

// In-process holds: provider id -> { until, kind: "rate_limit" | "fatal" | "error" }
const holds = new Map();

const hold = (provider, ms, kind, err) => {
  holds.set(provider.id, { until: Date.now() + ms, kind });
  const detail = err?.detail ? ` | ${String(err.detail).slice(0, 300)}` : "";
  console.warn(`[photo-classifier] ${provider.label} on hold for ${Math.round(ms / 1000)}s (${kind}): ${err?.message}${detail}`);
};

/** Current holds, for logs and tests. */
const providerStatus = () =>
  providers().map((p) => {
    const h = holds.get(p.id);
    return { id: p.id, label: p.label, available: !h || h.until <= Date.now(), hold: h && h.until > Date.now() ? { ...h } : null };
  });

const resetProviderState = () => holds.clear();

// ------------------------------------------------------------
// Image input
// ------------------------------------------------------------
/** Files saved by the local-storage fallback, which no provider can reach. */
const localUploadPath = (url) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch (_) {
    return null;
  }
  if (!pathname.startsWith("/uploads/")) return null;
  const filePath = path.resolve(PUBLIC_UPLOADS, pathname.slice("/uploads/".length));
  if (!filePath.startsWith(PUBLIC_UPLOADS + path.sep) || !fs.existsSync(filePath)) return null;
  return filePath;
};

const toJpegDataUrl = async (input) => {
  const sharp = require("sharp");
  const jpeg = await sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize(MAX_EDGE_PX, MAX_EDGE_PX, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
};

/** Builds each image form at most once per photo, shared across providers. */
const imageSource = (url) => {
  let local;
  let inlined;
  const filePath = localUploadPath(url);
  return async (provider) => {
    if (filePath) return (local ??= toJpegDataUrl(filePath));
    if (!provider.inlineImages || !isOwnCloudinaryUrl(url)) return url;
    inlined ??= (async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(provider.timeoutMs), redirect: "error" });
      if (!res.ok) throw new ClassifierError(`Could not download photo for inlining (HTTP ${res.status}).`, { retryable: false });
      if (Number(res.headers.get("content-length")) > MAX_INLINE_BYTES) {
        throw new ClassifierError("Photo is too large to send.", { retryable: false });
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > MAX_INLINE_BYTES) throw new ClassifierError("Photo is too large to send.", { retryable: false });
        chunks.push(chunk);
      }
      return toJpegDataUrl(Buffer.concat(chunks));
    })();
    return inlined;
  };
};

// ------------------------------------------------------------
// One provider call
// ------------------------------------------------------------
const imageFor = async (image, provider) => {
  try {
    return await image(provider);
  } catch (err) {
    if (err instanceof ClassifierError) throw err;
    throw new ClassifierError("Could not prepare the photo.", { transient: true, detail: err?.message });
  }
};
const callProvider = async (provider, image) => {
  const groq = isGroq(provider.baseUrl);
  const body = {
    model: provider.model,
    temperature: 0,
    // The answer is ~25 tokens; a small cap keeps us under output-token rate limits.
    [groq ? "max_completion_tokens" : "max_tokens"]: 200,
    ...(provider.jsonMode ? { response_format: { type: "json_object" } } : {}),
    ...(provider.reasoningEffort
      ? { reasoning_effort: provider.reasoningEffort, ...(groq ? { reasoning_format: "hidden" } : {}) }
      : {}),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: PROMPT },
          { type: "image_url", image_url: { url: await imageFor(image, provider) } },
        ],
      },
    ],
  };

  let res;
  try {
    res = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(provider.timeoutMs),
    });
  } catch (err) {
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    throw new ClassifierError(timedOut ? "Classification timed out." : "Classifier unreachable.", { transient: true, detail: err?.message });
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = text;
    try {
      message = JSON.parse(text)?.error?.message || text;
    } catch (_) { /* not JSON */ }
    message = String(message).slice(0, 300);
    const status = res.status;
    if (status === 429) {
      throw new ClassifierError("Classifier rate limit reached.", {
        retryAfterMs: retryAfterMs({ headers: res.headers, message }),
        detail: message,
      });
    }
    if ([401, 402, 403, 404].includes(status)) {
      // 402: provider credit exhausted (e.g. OpenRouter).
      throw new ClassifierError(`Classifier rejected the request (HTTP ${status}): check the API key, model, and credit.`, {
        retryable: false,
        fatal: true,
        detail: message,
      });
    }
    if (status >= 400 && status < 500) {
      // e.g. 400 for an unreadable or oversized image.
      throw new ClassifierError(`Classifier rejected the photo (HTTP ${status}).`, { retryable: false, detail: message });
    }
    throw new ClassifierError(`Classifier error (HTTP ${status}).`, { transient: true, detail: message });
  }

  const completion = await res.json().catch(() => null);
  const choice = completion?.choices?.[0];
  try {
    return resultSchema.parse(extractJson(choice?.message?.content));
  } catch (_) {
    throw new ClassifierError(
      choice?.finish_reason === "length"
        ? "Classifier reply was cut off before the answer."
        : "Classifier returned an invalid response."
    );
  }
};

// ------------------------------------------------------------
// Classify with failover
// ------------------------------------------------------------
/**
 * Classify one photo, trying providers in order and skipping any on hold.
 * When none can answer, the error tells the caller what to do:
 *   retryAfterMs  every usable provider is rate-limited/held; wait this long
 *   fatal         every provider rejected our key/model
 *   retryable     a provider outage; back off and retry
 *   otherwise     every provider rejected this photo
 * @param {string} url
 * @returns {Promise<{subjects: string, framing: string, confidence: number, provider: string}>}
 */
const classifyPhoto = async (url) => {
  const list = providers();
  if (!list.length) throw new ClassifierError("Photo classifier is not configured.", { retryable: false });

  const image = imageSource(url);
  let soonest = Infinity;
  let fatal = 0;
  let photoErr = null;

  for (const provider of list) {
    const h = holds.get(provider.id);
    if (h && h.until > Date.now()) {
      if (h.kind === "fatal") fatal++;
      else soonest = Math.min(soonest, h.until);
      continue;
    }
    try {
      const result = await callProvider(provider, image);
      if (h) holds.delete(provider.id);
      return { ...result, provider: provider.label };
    } catch (err) {
      if (err?.retryAfterMs != null) {
        hold(provider, err.retryAfterMs, "rate_limit", err);
        soonest = Math.min(soonest, Date.now() + err.retryAfterMs);
      } else if (err?.fatal) {
        hold(provider, FATAL_HOLD_MS, "fatal", err);
        fatal++;
      } else if (err?.transient) {
        hold(provider, TRANSIENT_HOLD_MS, "error", err);
        soonest = Math.min(soonest, Date.now() + TRANSIENT_HOLD_MS);
      } else if (err instanceof ClassifierError) {
        // Photo-specific (bad image, invalid reply): another provider may cope.
        photoErr = err;
      } else {
        throw err;
      }
    }
  }

  if (fatal === list.length) {
    throw new ClassifierError("Every photo classifier provider rejected its API key or model.", { retryable: false, fatal: true });
  }
  // A provider back soon (short rate limit or outage hold) beats giving up on
  // the photo; a long quota wait does not.
  if (photoErr && !(soonest - Date.now() <= SHORT_WAIT_MS)) throw photoErr;
  if (soonest < Infinity) {
    throw new ClassifierError("All photo classifier providers are rate-limited.", {
      retryAfterMs: Math.max(1000, soonest - Date.now()),
    });
  }
  throw new ClassifierError("Photo classifier failed.");
};

module.exports = {
  classifyPhoto,
  isConfigured,
  providerCount,
  timeoutBudgetMs,
  providerStatus,
  resetProviderState,
  ClassifierError,
  resultSchema,
  extractJson,
};
