// ============================================================
// PixelMatch - Photographer Profile Completeness
// Single source of truth for "is this photographer profile ready
// to be shown to clients / allowed to start conversations".
// Every client (web + mobile) renders its setup guide from the
// `steps` array returned here, so the rules live in one place.
// ============================================================

const Post = require("../models/Post");
const { ROLES } = require("./constants");

// Text the signup flow used to pre-fill. Treated as "not written yet".
const PLACEHOLDER_BIOS = ["professional photographer on pixelmatch"];
const MIN_BIO_LENGTH = 30;

/**
 * Business rule behind the stored `isProfileComplete` flag, which gates
 * accepting bookings and submitting for verification: bio, a category,
 * a city, some pricing and a phone number. (The 7-step checklist below is
 * stricter; it drives the setup guide and the messaging gate.)
 */
const computeProfileCompleteness = (profile) => {
    const c = bookingChecks(profile);
    return c.bio && c.categories && c.location && c.pricing && (c.phone || !profile.user);
};

/** The individual checks behind the booking-readiness rule. */
function bookingChecks(profile) {
    const p = profile || {};
    const phoneVal = p.phone || (p.user && p.user.phone);
    return {
        bio:        Boolean(p.bio && p.bio.trim().length >= 10),
        categories: Boolean(p.categories && p.categories.length >= 1),
        location:   Boolean(p.location && p.location.city && p.location.city.trim().length >= 2),
        pricing:    Boolean(p.basePrice > 0 || p.startingPrice > 0 || (p.packages && p.packages.length >= 1)),
        phone:      Boolean(phoneVal && String(phoneVal).trim().length >= 7),
    };
}

/**
 * What a photographer still needs before they can accept bookings, in the
 * same shape as the setup checklist so clients render it with one widget.
 * @param {Object} profile PhotographerProfile (document or lean)
 * @param {Object} [owner] User with `phone`, used when the profile has none
 */
function buildBookingReadiness(profile, owner) {
    const p = profile || {};
    const c = bookingChecks({
        ...((p.toObject && p.toObject()) || p),
        user: { phone: owner && owner.phone },
    });
    const steps = [
        { key: "bio",        label: "Write a short bio",        hint: "At least 10 characters about what you shoot.", done: c.bio },
        { key: "categories", label: "Pick a specialty",         hint: "Choose at least one category.",               done: c.categories },
        { key: "location",   label: "Set your city",            hint: "Clients need to know where you work.",       done: c.location },
        { key: "pricing",    label: "Set your pricing",         hint: "Add a service package or a starting price.", done: c.pricing },
        { key: "phone",      label: "Add your phone number",    hint: "So the client can reach you on the day.",    done: c.phone },
    ];
    const doneCount = steps.filter((s) => s.done).length;
    return {
        isComplete: doneCount === steps.length,
        percent:    Math.round((doneCount / steps.length) * 100),
        completed:  doneCount,
        total:      steps.length,
        missing:    steps.filter((s) => !s.done).map((s) => s.key),
        steps,
    };
}

/**
 * Builds the checklist for a photographer profile.
 * @param {Object} profile  PhotographerProfile document (or lean object)
 * @param {Object} user     User document (needs avatar)
 * @param {number} postCount Number of feed posts authored by the user
 */
function buildCompleteness(profile, user, postCount = 0) {
  const p = profile || {};
  const bio = (p.bio || "").trim();
  const portfolioCount = (p.portfolio || []).length + postCount;

  const steps = [
    {
      key:   "avatar",
      label: "Add a profile photo",
      hint:  "Clients trust a real face. Upload a clear headshot.",
      done:  Boolean(user && user.avatar),
    },
    {
      key:   "bio",
      label: "Write your bio",
      hint:  `Tell clients what you shoot and your style (at least ${MIN_BIO_LENGTH} characters).`,
      done:  bio.length >= MIN_BIO_LENGTH && !PLACEHOLDER_BIOS.includes(bio.toLowerCase()),
    },
    {
      key:   "categories",
      label: "Pick your specialties",
      hint:  "Choose at least one category so clients can find you in search.",
      done:  (p.categories || []).length > 0,
    },
    {
      key:   "location",
      label: "Set your city",
      hint:  "Clients search by city. Tell them where you work.",
      done:  Boolean(p.location && (p.location.city || "").trim()),
    },
    {
      key:   "packages",
      label: "Add a service package",
      hint:  "At least one package with a price, so clients know what to book.",
      done:  (p.packages || []).length > 0,
    },
    {
      key:   "equipment",
      label: "List your equipment",
      hint:  "Add the camera, lenses or lights you bring to a shoot.",
      done:  (p.equipment || []).length > 0,
    },
    {
      key:   "portfolio",
      label: "Upload a portfolio photo",
      hint:  "Show at least one example of your work.",
      done:  portfolioCount > 0,
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  return {
    isComplete: doneCount === steps.length,
    percent:    Math.round((doneCount / steps.length) * 100),
    completed:  doneCount,
    total:      steps.length,
    missing:    steps.filter((s) => !s.done).map((s) => s.key),
    steps,
  };
}

/**
 * Loads what is needed, computes completeness, and keeps the stored
 * `isProfileComplete` flag in sync. Safe to call after any mutation.
 * @param {Object} profile PhotographerProfile mongoose document
 * @param {Object} [user]  User document; loaded if omitted
 */
async function refreshCompleteness(profile, user) {
  if (!profile) return null;
  const User = require("../models/User");
  // profile.user may be a populated document or a bare ObjectId
  const ownerId = (profile.user && profile.user._id) || profile.user;
  let owner = user || (await User.findById(ownerId).select("avatar phone"));
  if (owner && owner.phone === undefined && owner._id) {
    owner = await User.findById(owner._id).select("avatar phone");
  }
  const postCount = await Post.countDocuments({ author: ownerId });
  const result = buildCompleteness(profile, owner, postCount);
  result.booking = buildBookingReadiness(profile, owner);

  const flag = result.booking.isComplete;
  if (profile.isProfileComplete !== flag) {
    profile.isProfileComplete = flag;
    await profile.save();
  }
  return result;
}

/**
 * True when the user is currently acting on the photographer side
 * of the marketplace (primary role or Fiverr-style mode switch).
 */
function isActingAsPhotographer(user) {
  if (!user) return false;
  const mode = user.activeMode || user.role;
  return mode === ROLES.PHOTOGRAPHER;
}

/**
 * Messaging gate for direct conversations.
 * Photographers must finish their profile before they can message,
 * so clients never land in a chat with an empty profile.
 * Returns null when the user may send, or an error payload carrying
 * the checklist so clients can render the setup guide directly.
 * @param {string|Object} userOrId User document or id
 */
async function checkMessagingAllowed(userOrId) {
  const User = require("../models/User");
  const PhotographerProfile = require("../models/PhotographerProfile");

  const user = typeof userOrId === "object" && userOrId.role
    ? userOrId
    : await User.findById(userOrId).select("role activeMode avatar photographerProfile");
  if (!isActingAsPhotographer(user)) return null;

  const profile = await PhotographerProfile.findOne({ user: user._id });
  const completeness = profile
    ? await refreshCompleteness(profile, user)
    : buildCompleteness(null, user, 0);
  if (completeness.isComplete) return null;

  return {
    success: false,
    code:    "PROFILE_INCOMPLETE",
    message: "Finish setting up your photographer profile to start messaging clients.",
    completeness,
  };
}

module.exports = {
  computeProfileCompleteness,
  buildCompleteness,
  buildBookingReadiness,
  refreshCompleteness,
  isActingAsPhotographer,
  checkMessagingAllowed,
  MIN_BIO_LENGTH,
};
