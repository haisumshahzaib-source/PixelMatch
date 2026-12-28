// ============================================================
// PixelMatch - Seed demo reviews (development data)
// Gives every verified photographer a handful of believable reviews so the
// feed and profiles look like a live marketplace while we build.
//
// Each review is written by one of the seeded client accounts
// (scripts/seed-users.js, isSeedAccount: true) and sits on its own past,
// completed booking, exactly like a real review would. Ratings on the
// profiles are recomputed afterwards.
//
//   node scripts/seed-reviews.js             dry run: shows what it would add
//   node scripts/seed-reviews.js --apply     write to MONGODB_URI
//   node scripts/seed-reviews.js --remove    delete everything this script added
//
// Safe to re-run: photographers that already have seeded reviews are skipped.
// Everything it writes is tagged (booking.idempotencyKey "seed_review_..."),
// so --remove takes out exactly that and nothing else.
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
const Booking = require("../models/Booking");
const Review = require("../models/Review");
const PhotographerProfile = require("../models/PhotographerProfile");
const { recomputePhotographerRating } = require("../utils/photographerRating");

const TAG = "seed_review_";
const DAY = 24 * 60 * 60 * 1000;

// Small deterministic PRNG so the same photographer always gets the same set.
function rng(seedText) {
  let h = 2166136261;
  for (const ch of String(seedText)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6D2B79F5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

const EVENTS = ["Wedding", "Mehndi", "Baraat", "Walima", "Engagement", "Birthday", "Portrait Session", "Product Shoot", "Corporate Event", "Graduation"];

// Comments by rating. {event} and {name} are filled in; written to read like
// different people (length, tone and detail vary on purpose).
const COMMENTS = {
  5: [
    "{name} covered our {event} and honestly every single photo is frame-worthy. Calm, punctual and so good with the elders in the family.",
    "Booked {name} for our {event}. The candid shots are my favourite, they caught moments we didn't even notice on the day.",
    "Super professional from the first message. Gallery arrived two days early and the colours are gorgeous.",
    "Our {event} was chaotic but {name} somehow stayed relaxed and got all the family groups without anyone getting annoyed. Highly recommend.",
    "Fantastic eye for light. The golden hour portraits look like they're from a magazine.",
    "Very easy to work with. Shared a mood board beforehand and the final photos matched it perfectly.",
    "Worth every rupee. My parents keep sending the pictures to everyone in the family group.",
    "Came prepared with backup gear and a shot list. We didn't have to worry about anything during the {event}.",
    "Already recommended {name} to two friends. Careful, consistent work and a really kind person.",
    "Quick replies, clear pricing, no hidden charges, and the edits are tasteful rather than over-filtered.",
  ],
  4: [
    "Really happy with the {event} photos. Delivery took a few days longer than promised but the quality made up for it.",
    "Great photos and very polite. Would have liked a few more wide shots of the venue, otherwise excellent.",
    "{name} was friendly and the portraits came out beautifully. Some of the indoor shots were a little dark but most were spot on.",
    "Good value for money. Communication before the {event} was a bit slow but on the day everything went smoothly.",
    "Lovely natural style. A couple of edits needed small changes and {name} fixed them the same day.",
    "Solid work overall. The highlights album is beautiful, I'd book again for our next family event.",
  ],
  3: [
    "Decent photos for the price. Arrived about 30 minutes late to the {event}, which was stressful, but the final edits were nice.",
    "Mixed feelings. The posed shots are good, the candid ones less so. {name} was responsive when we asked for re-edits though.",
  ],
};

function ratingFor(rand) {
  const r = rand();
  if (r < 0.58) return 5;
  if (r < 0.9) return 4;
  return 3;
}

async function seed({ apply }) {
  const reviewers = await User.find({ isSeedAccount: true, role: "client", isActive: { $ne: false } })
    .select("_id fullName").lean();
  if (reviewers.length < 3) {
    console.log("Need the seeded client accounts first: run  node scripts/seed-users.js --apply");
    return;
  }

  const profiles = await PhotographerProfile.find({ verificationStatus: "VERIFIED" })
    .populate("user", "fullName isActive isSuspended isBlocked").lean();
  let photographers = 0, total = 0;

  for (const profile of profiles) {
    const owner = profile.user;
    if (!owner || owner.isActive === false || owner.isSuspended || owner.isBlocked) continue;
    const already = await Booking.exists({ contractor: owner._id, idempotencyKey: new RegExp(`^${TAG}`) });
    if (already) { console.log(`  skip  ${owner.fullName} (already has seeded reviews)`); continue; }

    const rand = rng(String(owner._id));
    const count = 3 + Math.floor(rand() * 5); // 3..7
    const pool = reviewers.filter((r) => String(r._id) !== String(owner._id));
    const chosen = [];
    while (chosen.length < count && chosen.length < pool.length) {
      const r = pick(rand, pool);
      if (!chosen.includes(r)) chosen.push(r);
    }
    const firstName = (owner.fullName || "They").split(" ")[0];
    const lines = [];
    const usedComments = new Set(); // never the same words twice on one profile

    for (let i = 0; i < chosen.length; i++) {
      const reviewer = chosen[i];
      const rating = ratingFor(rand);
      const event = pick(rand, EVENTS);
      const fresh = COMMENTS[rating].filter((c) => !usedComments.has(c));
      const template = pick(rand, fresh.length ? fresh : COMMENTS[rating]);
      usedComments.add(template);
      const comment = template.replace(/\{name\}/g, firstName).replace(/\{event\}/g, event.toLowerCase());
      const daysAgo = 6 + Math.floor(rand() * 240);
      const shootDay = new Date(Date.now() - daysAgo * DAY);
      shootDay.setUTCHours(5, 0, 0, 0); // 10:00 in Pakistan
      const reviewedAt = new Date(shootDay.getTime() + (2 + Math.floor(rand() * 5)) * DAY);
      const price = Math.max(8000, Math.round(((profile.basePrice || 20000) * (0.8 + rand() * 0.6)) / 500) * 500);
      lines.push(`${rating}★  ${reviewer.fullName.padEnd(18)} ${event.padEnd(17)} "${comment.slice(0, 60)}..."`);

      if (!apply) continue;
      const bookingId = new mongoose.Types.ObjectId();
      await Booking.collection.insertOne({
        _id: bookingId,
        client: reviewer._id,
        contractor: owner._id,
        eventDate: shootDay,
        startTime: "10:00",
        timeSlot: "morning",
        timeZone: "Asia/Karachi",
        startsAt: shootDay,
        duration: 3,
        eventType: event,
        location: (profile.location && profile.location.city) || "Lahore",
        notes: "Seeded demo booking (scripts/seed-reviews.js)",
        agreedPrice: price,
        totalAmount: price,
        status: "completed",
        completedAt: new Date(shootDay.getTime() + DAY),
        idempotencyKey: `${TAG}${owner._id}_${i}`,
        freelancers: [],
        createdAt: new Date(shootDay.getTime() - 14 * DAY),
        updatedAt: reviewedAt,
      });
      await Review.collection.insertOne({
        booking: bookingId,
        reviewer: reviewer._id,
        target: owner._id,
        targetType: "photographer",
        rating,
        comment,
        createdAt: reviewedAt,
        updatedAt: reviewedAt,
      });
    }

    photographers++;
    total += chosen.length;
    console.log(`  ${apply ? "added" : "would add"} ${chosen.length} reviews for ${owner.fullName}`);
    for (const l of lines) console.log(`      ${l}`);
    if (apply) await recomputePhotographerRating(owner._id);
  }

  console.log(`\n${apply ? "Added" : "Would add"} ${total} reviews across ${photographers} photographers.`);
  if (!apply) console.log("Dry run only. Re-run with --apply to write them.");
}

async function remove() {
  const bookings = await Booking.find({ idempotencyKey: new RegExp(`^${TAG}`) }).select("_id contractor").lean();
  const ids = bookings.map((b) => b._id);
  const reviews = await Review.deleteMany({ booking: { $in: ids } });
  const removed = await Booking.deleteMany({ _id: { $in: ids } });
  const owners = [...new Set(bookings.map((b) => String(b.contractor)))];
  for (const o of owners) await recomputePhotographerRating(o);
  console.log(`Removed ${reviews.deletedCount} seeded reviews and ${removed.deletedCount} seeded bookings; ratings recomputed for ${owners.length} photographers.`);
}

async function main() {
  const args = process.argv.slice(2);
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGODB_URI is not set (backend/.env).");
  await mongoose.connect(uri);
  try {
    if (args.includes("--remove")) await remove();
    else await seed({ apply: args.includes("--apply") });
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { seed, remove, TAG };
