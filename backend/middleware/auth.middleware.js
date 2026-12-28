// ============================================================
// PixelMatch - Auth Middleware (FR-1)
// Verifies JWT access token and enforces role-based access.
// ============================================================

const jwt = require("jsonwebtoken");
const User = require("../models/User");
const ApiResponse = require("../utils/api-response");

/**
 * Verifies the JWT access token in the Authorization header.
 * Attaches the decoded user to req.user on success.
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      if (process.env.NODE_ENV !== "production") {
        // Diagnostics only: which request arrived without a token (never logs token values).
        console.warn(
          `[AUTH 401] ${req.method} ${req.originalUrl} | auth header: ${authHeader ? "present, not Bearer" : "missing"}` +
          ` | content-type: ${req.headers["content-type"] || "-"} | origin: ${req.headers.origin || "-"} | ua: ${(req.headers["user-agent"] || "-").slice(0, 60)}`
        );
      }
      return res
        .status(401)
        .json(ApiResponse.error("Access token is required", 401));
    }

    const token = authHeader.split(" ")[1];
    const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error("FATAL: JWT_SECRET or JWT_ACCESS_SECRET environment variable is missing or shorter than 32 characters.");
    }
    const decoded = jwt.verify(token, secret);
    const userId = decoded.userId || decoded.id || decoded._id;

    const user = await User.findById(userId).select("-password -refreshToken");

    if (!user) {
      return res.status(401).json(ApiResponse.error("User not found", 401));
    }

    if (!user.isActive || user.isSuspended || user.isBlocked) {
      return res
        .status(403)
        .json(ApiResponse.error("Account is blocked, suspended or inactive", 403));
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json(ApiResponse.error("Access token expired", 401));
    }
    if (error.name === "JsonWebTokenError") {
      return res.status(401).json(ApiResponse.error("Invalid access token", 401));
    }
    return res.status(500).json(ApiResponse.error("Authentication error", 500));
  }
};

/**
 * Role-based access control middleware factory.
 * Usage: authorize("admin", "photographer")
 * @param {...string} roles - Allowed roles
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json(ApiResponse.error("Not authenticated", 401));
    }
    // A user acting in a switched mode (e.g. photographer in client mode)
    // also gets that mode's permissions.
    if (!roles.includes(req.user.role) && !roles.includes(req.user.activeMode)) {
      return res
        .status(403)
        .json(
          ApiResponse.error(
            `Access denied. Required roles: ${roles.join(", ")}`,
            403
          )
        );
    }
    next();
  };
};

const isClient = authorize("client", "CLIENT");
const isPhotographer = authorize("photographer", "PHOTOGRAPHER");
const isAdmin = authorize("admin", "ADMIN");

module.exports = { authenticate, authorize, isClient, isPhotographer, isAdmin };
