// ============================================================
// PixelMatch - Profile pictures for made-up accounts
// Realistic faces of people who do not exist (AI-generated), stored in
// Cloudinary, for the seeded test accounts (scripts/seed-users.js) and the
// demo freelancer. Never used for an account a real person created.
// Map: scripts/data/seed-avatars.json (seed email, or "demo:freelancer").
// ============================================================

const AVATARS = require("../scripts/data/seed-avatars.json");

/** Picture for a seeded account's email, or null. */
const seedAvatarFor = (email) => AVATARS[String(email || "").trim().toLowerCase()] || null;

/** Picture for the demo freelancer account. */
const demoFreelancerAvatar = () => AVATARS["demo:freelancer"] || null;

/** True for a placeholder (initials) picture or none: safe to replace. */
const isPlaceholderAvatar = (url) => !url || /ui-avatars\.com|api\.dicebear\.com/.test(url);

/** True for a picture from this set (re-running may refresh it). */
const isSeedAvatar = (url) => typeof url === "string" && url.includes("/pixelmatch/seed-avatars/");

module.exports = { seedAvatarFor, demoFreelancerAvatar, isPlaceholderAvatar, isSeedAvatar, AVATARS };
