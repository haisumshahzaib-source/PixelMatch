// ============================================================
// PixelMatch - Repair a missing photographer profile
// An account in photographer mode must have a PhotographerProfile, or the
// photographer screens have nothing to load. Older code (and deleted
// profiles) left some accounts without one. This creates the same empty,
// PENDING profile that sign-up creates, and fixes a dangling reference.
// Safe to call on every request: it does nothing when all is in order.
// ============================================================

const PhotographerProfile = require("../models/PhotographerProfile");
const User = require("../models/User");
const { ROLES, PHOTOGRAPHER_ROLES } = require("./constants");

const needsProfile = (user) =>
  Boolean(user) && (user.role === ROLES.PHOTOGRAPHER || user.activeMode === ROLES.PHOTOGRAPHER);

/**
 * @param {object} user  User document or lean object (needs _id, role, activeMode, photographerProfile)
 * @returns {Promise<{ profileId: any, repaired: boolean }>}
 */
async function ensurePhotographerProfile(user) {
  if (!needsProfile(user)) return { profileId: user?.photographerProfile || null, repaired: false };

  const refId = user.photographerProfile?._id || user.photographerProfile || null;
  let profile = refId ? await PhotographerProfile.findById(refId).select("_id user").lean() : null;
  if (profile && String(profile.user) !== String(user._id)) profile = null; // reference to someone else's profile
  if (!profile) profile = await PhotographerProfile.findOne({ user: user._id }).select("_id").lean();

  let created = false;
  if (!profile) {
    try {
      profile = await PhotographerProfile.create({
        user: user._id,
        location: { city: "", country: "Pakistan" },
        currentRole: PHOTOGRAPHER_ROLES.BOTH,
        // verificationStatus stays PENDING: an admin approves it once it is filled in (FR-13).
      });
      created = true;
    } catch (err) {
      if (err?.code !== 11000) throw err; // another request created it first
      profile = await PhotographerProfile.findOne({ user: user._id }).select("_id").lean();
    }
  }

  const repaired = created || String(refId || "") !== String(profile._id);
  if (repaired) {
    await User.updateOne({ _id: user._id }, { $set: { photographerProfile: profile._id } });
    if (typeof user.set === "function") user.set("photographerProfile", profile._id);
    else user.photographerProfile = profile._id;
    console.info(`[profile] repaired photographer profile for user ${user._id}${created ? " (created an empty, pending profile)" : " (fixed reference)"}`);
  }
  return { profileId: profile._id, repaired };
}

module.exports = { ensurePhotographerProfile, needsProfile };
