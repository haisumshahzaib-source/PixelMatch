// ============================================================
// PixelMatch - AI Controller
// Image analysis and portfolio-based photographer recommendations,
// backed by the Python AI microservice (see services/aiService.js).
// ============================================================

const detectFileType = async (buffer) => {
  const { fileTypeFromBuffer } = await import("file-type");
  return fileTypeFromBuffer(buffer);
};
const ApiResponse = require("../utils/api-response");
const PhotographerProfile = require("../models/PhotographerProfile");
const aiService = require("../services/aiService");

const { AiServiceError } = aiService;

const MAX_PROFILES = 200;          // candidate photographers scored per request
const IMAGES_PER_PROFILE = 12;     // portfolio images considered per photographer
const ANALYZE_CONCURRENCY = 4;
const maxFreshAnalyses = () => Number(process.env.AI_RECOMMEND_MAX_ANALYSES) || 24;

const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"];

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const sendError = (res, err) => {
  if (err instanceof AiServiceError) {
    return res.status(err.status).json(ApiResponse.error(err.message, err.status, { code: err.code }));
  }
  console.error("[ai] unexpected error:", err);
  return res.status(500).json(ApiResponse.error("AI request failed.", 500));
};

// Run fn over items with bounded concurrency; never rejects (fn errors are returned as {error}).
const mapLimit = async (items, limit, fn) => {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { value: await fn(items[i]) };
      } catch (error) {
        out[i] = { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
};

// Reference image from the request: an uploaded file (preferred) or a URL.
const analyzeReference = async (req) => {
  if (req.file) {
    const type = await detectFileType(req.file.buffer);
    if (!type || !ALLOWED_MIME.includes(type.mime)) {
      throw new AiServiceError("Invalid image file.", { status: 400, code: "AI_BAD_INPUT" });
    }
    return aiService.analyzeBuffer(req.file.buffer, { filename: req.file.originalname, mimeType: type.mime });
  }
  const url = req.body?.referenceImageUrl || req.body?.imageUrl;
  if (url) return aiService.analyzeUrl(url);
  throw new AiServiceError("Provide an image file (field 'image') or an image URL.", { status: 400, code: "AI_BAD_INPUT" });
};

// ------------------------------------------------------------
// GET /ai/health
// ------------------------------------------------------------
exports.health = async (req, res) => {
  try {
    const status = await aiService.health();
    return res.status(200).json(ApiResponse.success("AI service is healthy.", { available: true, ...status }));
  } catch (err) {
    if (err instanceof AiServiceError) {
      return res.status(503).json(ApiResponse.error("AI service is not available.", 503, { code: err.code, available: false }));
    }
    return sendError(res, err);
  }
};

// ------------------------------------------------------------
// POST /ai/analyze-image   (multipart "image" or JSON { imageUrl })
// ------------------------------------------------------------
exports.analyzeImage = async (req, res) => {
  try {
    const analysis = await analyzeReference(req);
    return res.status(200).json(ApiResponse.success("Image analyzed.", analysis));
  } catch (err) {
    return sendError(res, err);
  }
};

// ------------------------------------------------------------
// POST /ai/recommend-photographers
// multipart "image" or JSON { referenceImageUrl }; optional limit, minScore, city, category
// ------------------------------------------------------------
exports.recommendPhotographers = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.body?.limit, 10) || 10, 1), 30);
    const minScore = Math.min(Math.max(Number(req.body?.minScore) || 0, 0), 100);
    const { city, category } = req.body || {};

    const reference = await analyzeReference(req);

    // Only admin-approved photographers with a portfolio can be recommended (FR-4 / FR-13).
    const filter = { verificationStatus: "VERIFIED", "portfolio.0": { $exists: true } };
    if (city) filter["location.city"] = new RegExp(escapeRegex(String(city).trim()), "i");
    if (category) {
      filter.categories = { $elemMatch: { $regex: new RegExp(`^${escapeRegex(String(category).trim())}$`, "i") } };
    }

    const profiles = (await PhotographerProfile.find(filter)
      .sort({ averageRating: -1 })
      .limit(MAX_PROFILES)
      .populate({ path: "user", select: "fullName avatar isActive", match: { isActive: { $ne: false } } })
      .lean()).filter((p) => p.user);

    // Portfolio images without cached features are analyzed now (bounded) and cached.
    const hasFeatures = (item) => item.aiAnalysis && Array.isArray(item.aiAnalysis.tags) && item.aiAnalysis.dominantColors?.length;
    const pending = [];
    for (const profile of profiles) {
      for (const item of profile.portfolio.slice(0, IMAGES_PER_PROFILE)) {
        if (!hasFeatures(item)) pending.push({ profile, item });
      }
    }
    const batch = pending.slice(0, maxFreshAnalyses());
    const outcomes = await mapLimit(batch, ANALYZE_CONCURRENCY, async ({ profile, item }) => {
      const analysis = await aiService.analyzeUrl(item.url);
      item.aiAnalysis = analysis;
      await PhotographerProfile.updateOne(
        { _id: profile._id, "portfolio._id": item._id },
        { $set: { "portfolio.$.aiAnalysis": analysis } }
      ).catch((e) => console.warn("[ai] could not cache portfolio analysis:", e.message));
    });
    const analyzedNow = outcomes.filter((o) => !o.error).length;

    const candidatePortfolios = [];
    const byId = new Map();
    for (const profile of profiles) {
      const images = profile.portfolio
        .slice(0, IMAGES_PER_PROFILE)
        .filter(hasFeatures)
        .map((item) => ({
          url: item.url,
          tags: item.aiAnalysis.tags,
          tagScores: item.aiAnalysis.tagScores || undefined,
          dominantColors: item.aiAnalysis.dominantColors,
        }));
      if (images.length) {
        candidatePortfolios.push({ photographerId: String(profile._id), images });
        byId.set(String(profile._id), profile);
      }
    }

    const referenceSummary = {
      tags: reference.tags,
      tagScores: reference.tagScores,
      dominantColors: reference.dominantColors,
      colorTemperature: reference.colorTemperature,
      sceneType: reference.sceneType,
      confidence: reference.confidence,
    };
    const meta = {
      candidatesConsidered: profiles.length,
      candidatesScored: candidatePortfolios.length,
      imagesAnalyzedNow: analyzedNow,
      imagesPending: pending.length - analyzedNow,
    };

    if (candidatePortfolios.length === 0) {
      return res.status(200).json(ApiResponse.success("No analyzable portfolios found yet.", { reference: referenceSummary, results: [], meta }));
    }

    const ranked = await aiService.recommend({
      referenceFeatures: {
        tags: reference.tags,
        tagScores: reference.tagScores,
        dominantColors: reference.dominantColors,
      },
      candidatePortfolios,
      limit,
      minScore,
    });

    const results = (ranked.results || []).map((r) => {
      const p = byId.get(r.photographerId);
      return {
        photographerId: r.photographerId,       // PhotographerProfile _id (use with /photographers/profile/:id)
        userId: p.user._id,
        name: p.user.fullName,
        avatar: p.user.avatar || null,
        city: p.location?.city || "",
        categories: p.categories || [],
        averageRating: p.averageRating || 0,
        basePrice: p.basePrice || 0,
        matchScore: r.score,                    // 0-100
        matchedTags: r.matchedTags,
        bestImageUrl: r.bestImageUrl,
        imagesCompared: r.imagesCompared,
      };
    });

    return res.status(200).json(ApiResponse.success("Photographer recommendations.", { reference: referenceSummary, results, meta }));
  } catch (err) {
    return sendError(res, err);
  }
};
