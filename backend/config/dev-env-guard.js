// ============================================================
// PixelMatch - development environment guard
// Runs right after dotenv. Catches the two setup mistakes new developers hit
// most: an old Node.js, and placeholder values copied from .env.example
// ("your_cloudinary_cloud_name", "sk_test_your_..."), which make uploads,
// email and payments fail in confusing ways. Outside production, placeholder
// values for optional integrations are treated as unset (with a warning), so
// the built-in fallbacks are used (local uploads, OTP in the console, ...).
// In production nothing is changed: validate-production-config.js decides.
// ============================================================

const MIN_NODE_MAJOR = 22;
const PLACEHOLDER = /^(your[_-]|sk_(test|live)_your|pk_(test|live)_your|whsec_your)|_here$/i;
// Secrets the server cannot start without; never cleared, only reported by `npm run doctor`.
const KEEP = /^(JWT_|REFRESH_TOKEN_SECRET$|MONGODB_URI$|MONGO_URI$)/;

function isPlaceholder(value) {
  return PLACEHOLDER.test(String(value || "").trim());
}

function applyDevEnvGuard(env = process.env, log = console) {
  const major = Number(String(process.versions.node).split(".")[0]);
  if (major < MIN_NODE_MAJOR) {
    log.warn(
      `[Setup] Node.js ${process.versions.node} detected; PixelMatch needs Node ${MIN_NODE_MAJOR}+ ` +
      "(see .nvmrc). Some features (uploads, push, Google sign-in) may crash. Run: npm run doctor"
    );
  }
  if (env.NODE_ENV === "production") return [];

  const cleared = [];
  for (const [name, value] of Object.entries(env)) {
    if (KEEP.test(name) || !isPlaceholder(value)) continue;
    delete env[name];
    cleared.push(name);
  }
  if (cleared.length) {
    log.warn(
      `[Setup] Ignoring placeholder values from .env.example: ${cleared.join(", ")}. ` +
      "Fill them in or leave them empty."
    );
  }
  return cleared;
}

module.exports = { applyDevEnvGuard, isPlaceholder, MIN_NODE_MAJOR };
