// ============================================================
// PixelMatch - Give the seeded test accounts realistic profile pictures
// Sets the AI-generated faces from scripts/data/seed-avatars.json on:
//   - accounts created by scripts/seed-users.js (isSeedAccount: true), and
//   - the demo freelancer (DEMO_FREELANCER_EMAIL).
// Only a placeholder (initials) picture, no picture, or an older picture from
// this set is replaced: a photo someone uploaded in the app is kept. Accounts
// real people created are never touched.
//
//   node scripts/seed-avatars.js            dry run: prints what would change
//   node scripts/seed-avatars.js --apply    write to MONGODB_URI
// ============================================================

const dns = require("node:dns");
dns.setDefaultResultOrder("ipv4first");
try {
  dns.setServers(["8.8.8.8", "8.8.4.4"]);
} catch (_) { /* keep system DNS */ }

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");
const User = require("../models/User");
const { AVATARS, demoFreelancerAvatar, isPlaceholderAvatar, isSeedAvatar } = require("../utils/seedAvatars");

/**
 * Apply the pictures. Returns counts; writes only when apply is true.
 * @param {{apply?: boolean, log?: (line: string) => void}} [options]
 */
const applySeedAvatars = async ({ apply = false, log = () => {} } = {}) => {
  const targets = [];
  for (const [key, url] of Object.entries(AVATARS)) {
    if (key === "demo:freelancer") {
      const email = (process.env.DEMO_FREELANCER_EMAIL || "").trim().toLowerCase();
      if (email) targets.push({ email, url, seedOnly: false });
    } else {
      targets.push({ email: key, url, seedOnly: true });
    }
  }
  const counts = { updated: 0, alreadySet: 0, keptOwnPhoto: 0, notSeedAccount: 0, missing: 0 };
  for (const t of targets) {
    const user = await User.findOne({ email: t.email }).select("email avatar isSeedAccount fullName");
    if (!user) { counts.missing++; continue; }
    if (t.seedOnly && user.isSeedAccount !== true) { counts.notSeedAccount++; log(`skip ${t.email}: not a seeded account`); continue; }
    if (user.avatar === t.url) { counts.alreadySet++; continue; }
    if (!isPlaceholderAvatar(user.avatar) && !isSeedAvatar(user.avatar)) { counts.keptOwnPhoto++; log(`keep ${t.email}: has its own photo`); continue; }
    counts.updated++;
    log(`${apply ? "set" : "would set"} ${user.fullName} <${t.email}>`);
    if (apply) {
      user.avatar = t.url;
      await user.save();
    }
  }
  return counts;
};

const run = async () => {
  const apply = process.argv.includes("--apply");
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGODB_URI is not set.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  const counts = await applySeedAvatars({ apply, log: (l) => console.log(l) });
  console.log(counts);
  if (!apply) console.log("\nDry run: nothing was written. Re-run with --apply.");
};

if (require.main === module) {
  run()
    .then(() => mongoose.disconnect())
    .catch(async (err) => {
      console.error("Failed:", err.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}

module.exports = { applySeedAvatars, demoFreelancerAvatar };
