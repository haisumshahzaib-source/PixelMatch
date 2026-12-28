// ============================================================
// PixelMatch - Persistent accounts
// Makes sure the standing accounts (a client, a photographer and, if
// configured, a freelancer photographer) always exist and can sign in, on every server start and on demand.
//
//   Runs automatically after the DB connects (server.js).
//   Manual:  node scripts/ensure-accounts.js
//
// Configured ONLY through backend/.env (git-ignored), never in code:
//   DEMO_CLIENT_EMAIL, DEMO_CLIENT_NAME
//   DEMO_PHOTOGRAPHER_EMAIL, DEMO_PHOTOGRAPHER_NAME
//   DEMO_FREELANCER_EMAIL, DEMO_FREELANCER_NAME   (optional)
//   DEMO_ACCOUNTS_PASSWORD
//
// Idempotent: creates what's missing, re-activates, keeps the password in
// step with .env, and only fills EMPTY photographer-profile fields, so
// anything edited in the app is never overwritten.
// ============================================================

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const mongoose = require("mongoose");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const { ROLES, PHOTOGRAPHER_ROLES } = require("../utils/constants");
const { refreshCompleteness } = require("../utils/profileCompleteness");
const { demoFreelancerAvatar, isPlaceholderAvatar } = require("../utils/seedAvatars");

const STARTER_PORTFOLIO = [
  {
    url: "https://images.unsplash.com/photo-1519741497674-611481863552?w=1200&auto=format&fit=crop&q=80",
    title: "Wedding ceremony",
    category: "Wedding",
    caption: "Wedding ceremony",
  },
  {
    url: "https://images.unsplash.com/photo-1511895426328-dc8714191300?w=1200&auto=format&fit=crop&q=80",
    title: "Golden hour portrait",
    category: "Portrait",
    caption: "Golden hour portrait",
  },
];

const initialsAvatar = (name) =>
  `https://api.dicebear.com/7.x/initials/png?seed=${encodeURIComponent(name)}`;

const readConfig = () => {
  const password = process.env.DEMO_ACCOUNTS_PASSWORD;
  const accounts = [
    {
      email: process.env.DEMO_CLIENT_EMAIL,
      fullName: process.env.DEMO_CLIENT_NAME || "PixelMatch Client",
      role: ROLES.CLIENT,
    },
    {
      email: process.env.DEMO_PHOTOGRAPHER_EMAIL,
      fullName: process.env.DEMO_PHOTOGRAPHER_NAME || "PixelMatch Photographer",
      role: ROLES.PHOTOGRAPHER,
    },
    {
      // A photographer whose profile role is "freelancer", so a contractor can
      // find it in "Hire freelancers" and invite it to a booking's team.
      email: process.env.DEMO_FREELANCER_EMAIL,
      fullName: process.env.DEMO_FREELANCER_NAME || "PixelMatch Freelancer",
      role: ROLES.PHOTOGRAPHER,
      freelancer: true,
    },
  ].filter((a) => a.email);
  return { password, accounts };
};

/** Fill only what's empty, so a ready-to-use profile exists without clobbering edits. */
async function ensurePhotographerProfile(user, { freelancer = false } = {}) {
  let profile = user.photographerProfile
    ? await PhotographerProfile.findById(user.photographerProfile)
    : await PhotographerProfile.findOne({ user: user._id });
  if (!profile) {
    // New profiles default to "both"; the demo freelancer starts as a pure freelancer.
    profile = new PhotographerProfile({
      user: user._id,
      ...(freelancer && { currentRole: PHOTOGRAPHER_ROLES.FREELANCER }),
    });
  }

  const changes = [];
  // Legacy data can hold a role the schema no longer allows, which makes
  // every save of this profile fail. Reset it to the default.
  if (freelancer) {
    // The demo freelancer must stay findable by contractors.
    if (![PHOTOGRAPHER_ROLES.FREELANCER, PHOTOGRAPHER_ROLES.BOTH].includes(profile.currentRole)) {
      profile.currentRole = PHOTOGRAPHER_ROLES.FREELANCER;
      changes.push("role → freelancer");
    }
  } else if (!Object.values(PHOTOGRAPHER_ROLES).includes(profile.currentRole)) {
    profile.currentRole = PHOTOGRAPHER_ROLES.CONTRACTOR;
    changes.push("role reset to contractor");
  }
  if (!profile.bio || profile.bio.trim().length < 30) {
    profile.bio = freelancer
      ? `Hi, I'm ${user.fullName.split(" ")[0]}. I join photography teams as a second shooter for weddings, portraits and events across Lahore.`
      : `Hi, I'm ${user.fullName.split(" ")[0]}. I shoot weddings, portraits and events across Lahore, with natural, story-driven photos delivered fast.`;
    changes.push("bio");
  }
  if (!profile.categories || profile.categories.length === 0) {
    profile.categories = ["Wedding", "Portrait", "Event"];
    changes.push("categories");
  }
  if (!profile.location || !(profile.location.city || "").trim()) {
    profile.location = { city: "Lahore", country: "Pakistan" };
    changes.push("location");
  }
  if (!profile.basePrice) {
    profile.basePrice = 25000;
    changes.push("basePrice");
  }
  if (!profile.experience) profile.experience = 3;
  if (!profile.packages || profile.packages.length === 0) {
    profile.packages = [
      {
        title: "Portrait Session",
        description: "2-hour outdoor or studio session, 30 edited photos.",
        price: 25000,
        durationHours: 2,
        deliverables: ["30 edited photos", "Online gallery"],
      },
    ];
    changes.push("packages");
  }
  if (!profile.equipment || profile.equipment.length === 0) {
    profile.equipment = [
      { category: "Camera Body", name: "Sony A7 IV", brand: "Sony", specs: ["33MP", "4K60"] },
    ];
    changes.push("equipment");
  }
  if (!profile.portfolio || profile.portfolio.length === 0) {
    profile.portfolio = STARTER_PORTFOLIO;
    changes.push("portfolio");
  }
  if (profile.verificationStatus !== "VERIFIED") {
    profile.verificationStatus = "VERIFIED";
    changes.push("verified");
  }

  await profile.save();
  let userChanged = false;
  if (String(user.photographerProfile || "") !== String(profile._id)) {
    user.photographerProfile = profile._id;
    userChanged = true;
  }
  if (freelancer && user.activeRole !== PHOTOGRAPHER_ROLES.FREELANCER) {
    user.activeRole = PHOTOGRAPHER_ROLES.FREELANCER;
    changes.push("acting as freelancer");
    userChanged = true;
  }
  if (userChanged) await user.save();
  if (freelancer) {
    // Without a calendar a photographer counts as working Monday to Friday only,
    // so the demo freelancer would never show up for weekend events. Give it a
    // seven-day week once; a calendar edited in the app is left alone.
    const created = await AvailabilityCalendar.updateOne(
      { photographer: user._id },
      {
        $setOnInsert: {
          photographer: user._id,
          workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
          workingHours: { startTime: "07:00", endTime: "23:00" },
        },
      },
      { upsert: true }
    );
    if (created.upsertedCount) changes.push("7-day availability");
  }
  await refreshCompleteness(profile, user);
  return changes;
}

/**
 * Ensure every configured account exists and can log in.
 * Never throws (a problem here must not take the API down); returns a summary.
 */
async function ensureAccounts({ log = console.log } = {}) {
  const { password, accounts } = readConfig();
  if (!accounts.length || !password) {
    log(
      "[Accounts] Standing client/photographer accounts are NOT set up: add DEMO_CLIENT_EMAIL, " +
      "DEMO_PHOTOGRAPHER_EMAIL and DEMO_ACCOUNTS_PASSWORD to backend/.env (see .env.example), then restart."
    );
    return [];
  }

  const summary = [];
  for (const acc of accounts) {
    try {
      const email = acc.email.trim().toLowerCase();
      let user = await User.findOne({ email }).select("+password");
      let action;

      if (!user) {
        user = await User.create({
          fullName: acc.fullName,
          firstName: acc.fullName.split(" ")[0],
          lastName: acc.fullName.split(" ").slice(1).join(" "),
          email,
          password, // hashed by the User pre-save hook
          role: acc.role,
          activeMode: acc.role,
          isEmailVerified: true,
          isActive: true,
          // The made-up freelancer gets a realistic face; team accounts start with initials.
          avatar: (acc.freelancer && demoFreelancerAvatar()) || initialsAvatar(acc.fullName),
        });
        action = "created";
      } else {
        const fixes = [];
        if (!(await user.comparePassword(password))) {
          user.password = password;
          fixes.push("password");
        }
        if (user.isActive === false) { user.isActive = true; fixes.push("reactivated"); }
        if (!user.isEmailVerified) { user.isEmailVerified = true; fixes.push("verified email"); }
        if (acc.role === ROLES.PHOTOGRAPHER && user.role !== ROLES.PHOTOGRAPHER) {
          user.role = ROLES.PHOTOGRAPHER;
          fixes.push("role");
        }
        if (acc.role === ROLES.CLIENT && user.role !== ROLES.CLIENT && user.role !== ROLES.ADMIN) {
          // Look for a real profile document (the id on the user can dangle)
          const hasStudio = await PhotographerProfile.exists({
            $or: [{ user: user._id }, ...(user.photographerProfile ? [{ _id: user.photographerProfile }] : [])],
          });
          if (!hasStudio) {
            // Registered as photographer but never set one up: make it the client account it's meant to be
            user.role = ROLES.CLIENT;
            user.activeMode = ROLES.CLIENT;
            user.photographerProfile = undefined;
            fixes.push("role → client");
          } else if (user.activeMode !== ROLES.CLIENT) {
            // Has photographer data: keep it, just act as a client
            user.activeMode = ROLES.CLIENT;
            fixes.push("mode → client");
          }
        }
        if (acc.freelancer && demoFreelancerAvatar() && isPlaceholderAvatar(user.avatar)) {
          user.avatar = demoFreelancerAvatar();
          fixes.push("photo");
        } else if (!user.avatar) { user.avatar = initialsAvatar(user.fullName || acc.fullName); fixes.push("avatar"); }
        if (fixes.length) await user.save();
        action = fixes.length ? `updated (${fixes.join(", ")})` : "ok";
      }

      if (acc.role === ROLES.PHOTOGRAPHER) {
        const filled = await ensurePhotographerProfile(user, { freelancer: !!acc.freelancer });
        if (filled.length) action += `; profile filled: ${filled.join(", ")}`;
      }

      const label = acc.freelancer ? "freelancer" : acc.role;
      summary.push({ email, role: label, action });
      log(`[Accounts] ${label} ${email}: ${action}`);
    } catch (err) {
      summary.push({ email: acc.email, role: acc.role, action: `error: ${err.message}` });
      log(`[Accounts] ${acc.role} ${acc.email}: FAILED - ${err.message}`);
    }
  }
  return summary;
}

module.exports = { ensureAccounts };

// Standalone: node scripts/ensure-accounts.js
if (require.main === module) {
  // Same DNS settings as server.js (Atlas SRV lookups)
  const dns = require("node:dns");
  dns.setDefaultResultOrder("ipv4first");
  try { require("node:dns/promises").setServers(["8.8.8.8", "8.8.4.4"]); } catch (_) {}
  (async () => {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      console.error("MONGODB_URI is not set");
      process.exit(1);
    }
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 30000 });
    const res = await ensureAccounts();
    console.log(JSON.stringify(res, null, 2));
    await mongoose.disconnect();
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
