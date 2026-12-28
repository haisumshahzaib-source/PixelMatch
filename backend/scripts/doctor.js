#!/usr/bin/env node
// ============================================================
// PixelMatch - setup doctor
//   cd backend && npm run doctor
// Checks everything a new developer needs before `npm run dev` and says
// exactly how to fix what is missing. Read-only: it never writes to the
// database or to .env, and never prints secret values.
// Exit code 1 when something blocks the backend from working.
// ============================================================

const fs = require("fs");
const path = require("path");
const net = require("net");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const ENV_FILE = path.join(ROOT, ".env");

let errors = 0;
let warnings = 0;
const ok = (msg) => console.log(`  OK    ${msg}`);
const warn = (msg, fix) => { warnings++; console.log(`  WARN  ${msg}${fix ? `\n        -> ${fix}` : ""}`); };
const fail = (msg, fix) => { errors++; console.log(`  FAIL  ${msg}${fix ? `\n        -> ${fix}` : ""}`); };
const section = (title) => console.log(`\n${title}`);

function hasCommand(cmd) {
  try {
    execSync(process.platform === "win32" ? `where ${cmd}` : `command -v ${cmd}`, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.setTimeout(1000);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("timeout", () => { socket.destroy(); resolve(false); });
    socket.once("error", () => resolve(false));
  });
}

async function main() {
  console.log("PixelMatch setup doctor");

  // ── Runtime ──────────────────────────────────────────────
  section("Runtime");
  const major = Number(process.versions.node.split(".")[0]);
  if (major >= 22) ok(`Node.js ${process.versions.node}`);
  else fail(`Node.js ${process.versions.node} is too old`, "Install Node.js 22 or newer (the repo's .nvmrc says 22; with nvm: nvm install 22 && nvm use 22)");

  if (fs.existsSync(path.join(ROOT, "node_modules", "express"))) ok("backend dependencies installed");
  else { fail("backend dependencies are not installed", "Run: cd backend && npm install"); return finish(); }

  // ── .env ─────────────────────────────────────────────────
  section("backend/.env");
  if (!fs.existsSync(ENV_FILE)) {
    fail("backend/.env does not exist", "Run: cp .env.example .env   (Windows: copy .env.example .env), then set MONGODB_URI");
    return finish();
  }
  ok("backend/.env found");
  require("dotenv").config({ path: ENV_FILE });
  const { isPlaceholder } = require("../config/dev-env-guard");
  const env = process.env;
  const set = (name) => Boolean(String(env[name] || "").trim()) && !isPlaceholder(env[name]);

  if (!env.NODE_ENV) warn("NODE_ENV is not set", "Set NODE_ENV=development for local work");
  else if (env.NODE_ENV === "production") warn("NODE_ENV=production: demo login and demo payments are off, and every production key is required");
  else ok(`NODE_ENV=${env.NODE_ENV}`);

  const access = env.JWT_ACCESS_SECRET || env.JWT_SECRET;
  const refresh = env.JWT_REFRESH_SECRET || env.REFRESH_TOKEN_SECRET;
  if (!access || !refresh) fail("JWT_SECRET / JWT_REFRESH_SECRET missing", "Set both to long random strings: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"");
  else if (String(access).length < 32 || String(refresh).length < 32) warn("JWT secrets are shorter than 32 characters (refused in production)");
  else if (isPlaceholder(access) || isPlaceholder(refresh)) warn("JWT secrets are still the .env.example placeholders", "Fine for local work; generate real ones for any shared server");
  else ok("JWT secrets set");

  const mode = String(env.PAYMENTS_MODE || "test").toLowerCase();
  if (!["demo", "test", "live", "mock"].includes(mode)) fail(`PAYMENTS_MODE=${env.PAYMENTS_MODE} is not valid`, "Use demo for local work");
  else if (mode === "mock") fail("PAYMENTS_MODE=mock only works inside the test suite", "Use PAYMENTS_MODE=demo for local work");
  else if ((mode === "test" || mode === "live") && !set("STRIPE_SECRET_KEY")) fail(`PAYMENTS_MODE=${mode}${env.PAYMENTS_MODE ? "" : " (default when unset)"} needs STRIPE_SECRET_KEY`, "For local work set PAYMENTS_MODE=demo (Stripe test cards, no Stripe account)");
  else ok(`PAYMENTS_MODE=${mode}`);

  // ── Optional integrations ───────────────────────────────
  section("Optional integrations (the app works without them)");
  const optional = [
    [["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"], "Cloudinary", "uploads are stored in backend/public/uploads"],
    [["SMTP_USER", "SMTP_PASS"], "SMTP email", "no emails; sign-up and reset codes are printed in the backend terminal"],
    [["GOOGLE_CLIENT_ID"], "Google sign-in", "Google buttons won't work; email login does"],
    [["GROQ_API_KEY"], "Groq photo sorting", "album photos are not auto-sorted"],
    [["FIREBASE_SERVICE_ACCOUNT_JSON|FIREBASE_SERVICE_ACCOUNT_PATH|GOOGLE_APPLICATION_CREDENTIALS"], "Firebase push", "in-app notifications only, no phone push"],
  ];
  for (const [names, label, without] of optional) {
    const missing = names.filter((n) => !n.split("|").some(set));
    const placeholders = names.flatMap((n) => n.split("|")).filter((n) => env[n] && isPlaceholder(env[n]));
    if (placeholders.length) warn(`${label}: ${placeholders.join(", ")} still hold .env.example placeholders (ignored)`, `Fill in real values or leave them empty; meanwhile ${without}`);
    else if (missing.length === 0) ok(`${label} configured`);
    else if (missing.length < names.length) warn(`${label} partly configured (missing ${missing.join(", ")})`, `Set all of: ${names.join(", ")}`);
    else console.log(`  --    ${label} not configured: ${without}`);
  }

  // Email: actually log in to the SMTP server, so a wrong password shows up here
  // instead of as "the reset code never arrived".
  const { isEmailConfigured, getTransporter } = require("../services/emailService");
  if (isEmailConfigured()) {
    try {
      await Promise.race([
        getTransporter().verify(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timed out after 15s")), 15000)),
      ]);
      ok(`SMTP login works (${env.SMTP_HOST || env.EMAIL_HOST || "smtp.gmail.com"}): sign-up and password-reset codes will be emailed`);
    } catch (err) {
      const msg = String(err.message || err).split("\n")[0].slice(0, 160);
      let fix = "Check SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS";
      if (/535|Invalid login|Username and Password not accepted|EAUTH/i.test(msg)) fix = "Wrong SMTP_USER/SMTP_PASS. Gmail needs a 16-character App Password (Google Account -> Security -> App passwords), not the normal password";
      else if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|timed out/i.test(msg)) fix = "Can't reach the SMTP server: the network/firewall may block port 587; try another network or SMTP_PORT=465";
      fail(`SMTP login failed: ${msg}`, `${fix}. Until fixed, codes are only printed in the backend terminal (development)`);
    }
  } else {
    console.log("  --    email codes are not emailed: in development the backend terminal prints them ([AUTH OTP GENERATED] / [AUTH RESET CODE])");
  }

  const demo = ["DEMO_CLIENT_EMAIL", "DEMO_PHOTOGRAPHER_EMAIL", "DEMO_ACCOUNTS_PASSWORD"];
  const demoMissing = demo.filter((n) => !set(n));
  if (demoMissing.length === 0) ok("demo accounts configured (Quick demo login will show in development)");
  else if (demoMissing.length < demo.length) warn(`demo accounts partly configured (missing ${demoMissing.join(", ")})`, "Ask the team for the values, or clear all DEMO_* lines");
  else console.log("  --    demo accounts not configured: no Quick demo login buttons (sign up normally instead)");

  // ── Database ────────────────────────────────────────────
  section("Database");
  const uri = env.MONGODB_URI || env.MONGO_URI;
  if (!uri) {
    fail("MONGODB_URI is not set", "Set MONGODB_URI to a MongoDB Atlas connection string or mongodb://127.0.0.1:27017/pixelmatch");
  } else if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
    fail("MONGODB_URI must start with mongodb:// or mongodb+srv://");
  } else {
    const dns = require("node:dns");
    dns.setDefaultResultOrder("ipv4first");
    try { require("node:dns/promises").setServers(["8.8.8.8", "8.8.4.4"]); } catch { /* keep system DNS */ }
    const mongoose = require("mongoose");
    const where = uri.startsWith("mongodb+srv://") ? "Atlas" : "local/remote MongoDB";
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
      await mongoose.connection.db.admin().ping();
      const users = await mongoose.connection.db.collection("users").estimatedDocumentCount();
      ok(`connected to ${where} (database "${mongoose.connection.name}", ${users} users)`);
      if (users === 0) console.log("  --    empty database: start the backend once, then optionally `node seed.js --apply` for sample photographers");
    } catch (err) {
      const msg = String(err.message || err);
      let fix = "Check the connection string and that the database is running";
      if (/auth/i.test(msg)) fix = "Wrong username/password in MONGODB_URI (URL-encode special characters in the password)";
      else if (/ECONNREFUSED/.test(msg)) fix = "No MongoDB listening there. Start mongod, or use an Atlas URI";
      else if (/querySrv|ENOTFOUND|ETIMEOUT/i.test(msg)) fix = "DNS lookup failed: check your internet connection/VPN and the cluster host name";
      else if (/closed/i.test(msg)) fix = "Atlas closed the connection: usually your current IP is not in Atlas -> Network Access (or a short network blip; run the doctor again)";
      else if (/whitelist|IP|Server selection timed out/i.test(msg)) fix = "Atlas is not reachable: add your IP in Atlas -> Network Access, or check the network";
      fail(`cannot connect to ${where}: ${msg.split("\n")[0].slice(0, 160)}`, fix);
    } finally {
      await mongoose.disconnect().catch(() => {});
    }
  }

  // ── Ports and running services ──────────────────────────
  section("Ports");
  const port = Number(env.PORT || 5000);
  if (await portInUse(port)) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/health`, { signal: AbortSignal.timeout(3000) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) ok(`a PixelMatch backend is already running on :${port} (database ${body?.data?.database || "?"}); use it instead of starting another`);
      else warn(`backend on :${port} answers but is unhealthy (HTTP ${res.status}: ${body.message || "?"})`, "Restart it; 503 usually means the database connection dropped");
    } catch {
      fail(`port ${port} is used by another program`, `Stop that program or set PORT in .env (then point the apps at the new port)`);
    }
  } else {
    ok(`port ${port} is free (start the backend with: npm run dev)`);
  }
  for (const [p, what] of [[3000, "admin dashboard (npm run dev in frontend/)"], [8000, "AI service"], [8081, "mobile web build server"]]) {
    console.log(`  --    :${p} ${what}: ${(await portInUse(p)) ? "running" : "not running"}`);
  }

  // ── Other tools ─────────────────────────────────────────
  section("Other tools (only needed for the parts you work on)");
  for (const [cmd, why, fix] of [
    ["flutter", "mobile app", "Install Flutter 3.32+ and add flutter/bin to PATH"],
    ["adb", "running on an Android phone (adb reverse tcp:5000 tcp:5000)", "Install Android platform-tools"],
    ["python", "AI service and serving the web build", "Install Python 3.10+"],
  ]) {
    if (hasCommand(cmd)) ok(`${cmd} found (${why})`);
    else console.log(`  --    ${cmd} not found (${why}): ${fix}`);
  }

  return finish();
}

function finish() {
  console.log(
    `\n${errors ? `${errors} problem(s) to fix` : "Ready"}${warnings ? `, ${warnings} warning(s)` : ""}.` +
    (errors ? " Fix the FAIL lines above, then run npm run doctor again." : " Start the backend with: npm run dev")
  );
  process.exit(errors ? 1 : 0);
}

main().catch((err) => {
  console.error("doctor crashed:", err);
  process.exit(1);
});
