// ============================================================
// PixelMatch - Rate Limiter Middleware
// Protects auth endpoints from brute-force attacks.
// ============================================================

const rateLimit = require("express-rate-limit");

const isDev = process.env.NODE_ENV !== "production";

/**
 * Rate limiter for sensitive authentication endpoints (login, register, forgot-password).
 * Generous in development, 30 requests per 15 minutes in production.
 */
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || (isDev ? 500 : 30),
  message: {
    success: false,
    message: "Too many authentication attempts from this IP. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders:   false,
  skip: (req) => isDev && process.env.DISABLE_RATE_LIMIT === "true",
});

/**
 * General API rate limiter across all endpoints.
 * Prevents DDoS and API scraping while allowing normal mobile app usage.
 * 5,000 in dev, 1,000 in prod per 15 minutes.
 */
const generalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.GENERAL_RATE_LIMIT_MAX, 10) || (isDev ? 5000 : 1000),
  message: {
    success: false,
    message: "Too many requests. Please slow down.",
  },
  standardHeaders: true,
  legacyHeaders:   false,
  skip: (req) => isDev && process.env.DISABLE_RATE_LIMIT === "true",
});

/**
 * AI endpoints are CPU-heavy on the AI service: 30 requests per 10 minutes per user.
 * Mount after `authenticate` so req.user is available (falls back to IP).
 */
const aiRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max:      30,
  keyGenerator: (req) => String(req.user?._id || req.user?.id || req.ip),
  message: {
    success: false,
    message: "Too many AI requests. Please try again in a few minutes.",
  },
  standardHeaders: true,
  legacyHeaders:   false,
});

module.exports = { authRateLimiter, generalRateLimiter, aiRateLimiter };
