const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');
try {
  require('node:dns/promises').setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {
  // Fallback
}

const express = require("express");
const http = require("http");
const cors = require("cors");
const path = require("path");
const dotenv = require("dotenv");
dotenv.config(); // Must be called BEFORE requiring routes/config
require("./config/dev-env-guard").applyDevEnvGuard(); // old Node / .env.example placeholders

const connectDB = require("./config/database");
const { validateProductionConfig } = require("./config/validate-production-config");
const configureSocket = require("./config/socket");
const routes = require("./routes");

const helmet = require("helmet");
const mongoSanitize = require("express-mongo-sanitize");
const { generalRateLimiter } = require("./middleware/rate-limit.middleware");
const { sanitizeNoSQL } = require("./middleware/validate.middleware");

// Refuse to boot with an incomplete production configuration.
validateProductionConfig();

// Initialize DB, then make sure the standing accounts from .env exist
// (scripts/ensure-accounts.js; idempotent, never wipes data).
connectDB()
  .then(() => require("./scripts/ensure-accounts").ensureAccounts())
  .catch((err) => console.error("[Accounts] startup check failed:", err.message));

const app = express();
const httpServer = http.createServer(app);

// ── Reverse Proxy Trust (Render, Vercel, Cloudflare, AWS ALB) ───────────────
if (process.env.NODE_ENV === "production" || process.env.TRUST_PROXY === "true") {
  app.set("trust proxy", 1);
}

// ── Production HTTP Security Headers via Helmet ────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    dnsPrefetchControl: { allow: false },
    frameguard: { action: "deny" },
    hidePoweredBy: true,
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    ieNoOpen: true,
    noSniff: true,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    xssFilter: true,
  })
);

const io = configureSocket(httpServer);
app.set("io", io);
require("./utils/realtime").setIo(io);
require("./services/bookingRealtimeBridge").initBookingRealtimeBridge(io);

// ── Request Body Parsers & Request Size Limits ──────────────────────────────
// Raw body is preserved for Stripe Webhook signature verification
app.use(
  express.json({
    limit: "5mb",
    verify: (req, res, buf) => {
      if (req.originalUrl && req.originalUrl.includes("/webhook")) {
        req.rawBody = buf;
      }
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "5mb" }));

// ── NoSQL Injection Sanitization & Rejection ────────────────────────────────
// Reject malicious request bodies containing MongoDB operators ($gt, $ne, etc.)
app.use(sanitizeNoSQL);

// express-mongo-sanitize removes keys starting with $ or containing .
app.use(
  mongoSanitize({
    replaceWith: "_",
    onSanitize: ({ req, key }) => {
      console.warn(`[Security] Stripped NoSQL injection character on key: ${key}`);
    },
  })
);

// ── CORS ──────────────────────────────────────────────────────────────────
// Allowlist driven by CORS_ORIGINS (comma-separated) in .env.
// Requests with no Origin header (native mobile, curl, server-to-server) are permitted.
const corsOriginEnv = process.env.CORS_ORIGINS || process.env.FRONTEND_URL || "http://localhost:5173";
const allowedOrigins = corsOriginEnv.split(",").map((o) => o.trim()).filter(Boolean);

const corsOptions = {
  origin: function (origin, callback) {
    // No-Origin = native mobile / server-to-server — always allow
    if (!origin) return callback(null, true);

    // Exact match against allowlist
    if (allowedOrigins.includes(origin)) return callback(null, true);

    // Any localhost or local LAN IP in non-production
    if (
      process.env.NODE_ENV !== "production" &&
      (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin))
    ) {
      return callback(null, true);
    }

    callback(new Error(`CORS: origin '${origin}' not allowed`));
  },
  credentials: true,
};

app.use(cors(corsOptions));

// ── Static uploads directory (for media fallback) ───────────────────────────
app.use("/uploads", express.static(path.join(__dirname, "public/uploads")));

// ── Global API Rate Limiting ───────────────────────────────────────────────
app.use("/api", generalRateLimiter);

// ── Health Check ───────────────────────────────────────────────────────────
const healthHandler = (req, res) => {
  const mongoose = require("mongoose");
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: "Database not connected",
      timestamp: new Date().toISOString(),
    });
  }
  res.status(200).json({
    success: true,
    message: "PixelMatch API is live and healthy.",
    data: {
      database: "connected",
      uptime: Math.floor(process.uptime()),
    },
    timestamp: new Date().toISOString(),
  });
};

app.get("/health", healthHandler);
app.get("/ready", healthHandler);
app.get("/api/v1/health", healthHandler);
app.get("/api/v1/ready", healthHandler);
app.get("/api/health", healthHandler);
app.get("/api/ready", healthHandler);

process.on("unhandledRejection", (err) => {
  console.error("Unhandled Promise Rejection:", err);
});

const gracefulShutdown = (signal) => {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  httpServer.close(async () => {
    console.log("HTTP server closed.");
    try {
      const mongoose = require("mongoose");
      await mongoose.connection.close();
      console.log("MongoDB connection closed.");
    } catch (err) {
      console.error("Error closing MongoDB connection:", err);
    }
    process.exit(0);
  });
  setTimeout(() => {
    console.error("Forceful shutdown after timeout.");
    process.exit(1);
  }, 10000).unref();
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// ── API Routes ─────────────────────────────────────────────────────────────
app.use("/api/v1", routes);
app.use("/api", routes);

app.use("*", (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found on PixelMatch Server.`,
  });
});

// ── Error Handler (Hides Stack Traces & DB Internals in Production) ────────
app.use((err, req, res, next) => {
  console.error("Global Server Error:", err);
  const isProduction = process.env.NODE_ENV === "production";

  // Hide detailed internal database errors in production
  let clientMessage = err.message || "Internal Server Error";
  if (isProduction && (!err.status || err.status === 500)) {
    clientMessage = "Internal Server Error. Please contact support.";
  }

  res.status(err.status || 500).json({
    success: false,
    message: clientMessage,
    ...(!isProduction && { stack: err.stack }),
  });
});

if (require.main === module) {
  if (process.env.PIXELMATCH_PROFILE === "fyp-demo" && process.env.RUN_DEMO_CHECKS === "true") {
    setTimeout(() => require("./services/demoChecks")(), 3000).unref();
  }
  const PORT = process.env.PORT || 5000;
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`PixelMatch Server running on PORT: ${PORT} (0.0.0.0)`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  });

  // Album sorts paused on a provider usage limit resume on their own; re-arm
  // their timers after a restart once the database is reachable.
  const mongoose = require("mongoose");
  const { resumePausedSorts } = require("./services/albumSortService");
  const rearm = () => resumePausedSorts().catch((err) => console.error("[album-sort] could not re-arm paused sorts:", err.message));
  if (mongoose.connection.readyState === 1) rearm();
  else mongoose.connection.once("open", rearm);
}

module.exports = app;
