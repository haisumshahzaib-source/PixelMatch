// ============================================================
// PixelMatch - Socket.io Configuration (FR-7)
// Real-time chat setup. Called from server.js with the HTTP server.
// ============================================================

const { Server } = require("socket.io");
const chatSocket = require("../sockets/chat.socket");

const configureSocket = (httpServer) => {
  const allowedOrigins = (
    process.env.CORS_ORIGINS ||
    process.env.FRONTEND_URL ||
    process.env.CLIENT_URL ||
    "http://localhost:3000,http://localhost:5173"
  )
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        // Native mobile apps, curl, and server-to-server have no Origin header
        if (!origin) return callback(null, true);

        // Check against allowlist
        if (allowedOrigins.includes(origin)) return callback(null, true);

        // Allow local dev network origins in non-production
        if (
          process.env.NODE_ENV !== "production" &&
          (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin))
        ) {
          return callback(null, true);
        }

        // Allow any origin in non-production
        if (process.env.NODE_ENV !== "production") {
          return callback(null, true);
        }

        callback(new Error(`CORS: origin '${origin}' not allowed for Socket.IO`));
      },
      methods: ["GET", "POST"],
      credentials: true,
    },
    transports: ["websocket", "polling"],
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Attach engine level error logging
  io.engine.on("connection_error", (err) => {
    console.warn(`[SOCKET SERVER ENGINE ERROR] code: ${err.code}, message: ${err.message}, req: ${err.req?.url}`);
  });

  // Attach chat socket handlers
  chatSocket(io);

  return io;
};

module.exports = configureSocket;
