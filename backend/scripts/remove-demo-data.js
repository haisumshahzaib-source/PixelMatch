// ============================================================
// PixelMatch - Remove Demo (Mock) Data
// Finds the @demo.com accounts created by the old seed script and every
// document linked to them, backs them all up to a JSON file, then deletes
// them. Real accounts are kept; references to demo users inside real
// accounts (followers, likes, read receipts) are removed.
//
//   node scripts/remove-demo-data.js            dry run: counts only
//   node scripts/remove-demo-data.js --apply    back up, then delete
//
// Restore: node scripts/restore-demo-data.js backups/<file>.json
// Audit logs are never deleted: they are the security record.
// ============================================================

const dns = require("node:dns");
dns.setDefaultResultOrder("ipv4first");
try {
  dns.setServers(["8.8.8.8", "8.8.4.4"]);
} catch (_) { /* keep system DNS */ }

const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");

const { EJSON } = mongoose.mongo.BSON;
const DEMO_EMAIL = /@demo\.com$/i;
const BACKUP_DIR = path.join(__dirname, "../backups");

const inIds = (ids, ...fields) => ({ $or: fields.map((f) => ({ [f]: { $in: ids } })) });

/**
 * Builds the delete plan: collection -> filter. Order matters only for the
 * id sets (bookings -> payments, conversations -> messages).
 */
const buildPlan = async (db) => {
  const users = await db.collection("users").find({ email: DEMO_EMAIL }, { projection: { _id: 1, email: 1 } }).toArray();
  const userIds = users.map((u) => u._id);
  const ids = async (collection, filter) =>
    (await db.collection(collection).find(filter, { projection: { _id: 1 } }).toArray()).map((d) => d._id);

  // Only bookings where every participant is a demo user. Bookings shared with
  // a real user are kept (and reported), so real users never lose their history.
  const demoOnly = await db.collection("bookings")
    .find(inIds(userIds, "client", "contractor", "freelancers", "freelancer"), { projection: { client: 1, contractor: 1, freelancers: 1, freelancer: 1 } })
    .toArray();
  const isDemoId = (id) => userIds.some((u) => u.equals(id));
  const everyoneDemo = (b) => [b.client, b.contractor, b.freelancer, ...(b.freelancers || [])].filter(Boolean).every(isDemoId);
  const bookingIds = demoOnly.filter(everyoneDemo).map((b) => b._id);
  const sharedBookings = demoOnly.length - bookingIds.length;
  const paymentFilter = { $or: [inIds(bookingIds, "booking"), inIds(userIds, "payer", "payee", "userId")] };
  const paymentIds = await ids("payments", paymentFilter);
  // Conversations where every participant is a demo user (or tied to a demo-only booking).
  const conversations = await db.collection("conversations")
    .find({ $or: [inIds(userIds, "participants"), inIds(bookingIds, "booking")] }, { projection: { participants: 1, booking: 1 } })
    .toArray();
  const conversationIds = conversations
    .filter((c) => (c.booking && bookingIds.some((b) => b.equals(c.booking))) || (c.participants || []).every(isDemoId))
    .map((c) => c._id);

  const plan = {
    users: { _id: { $in: userIds } },
    photographerprofiles: inIds(userIds, "user"),
    availabilitycalendars: inIds(userIds, "photographer"),
    bookings: { _id: { $in: bookingIds } },
    payments: { _id: { $in: paymentIds } },
    ledgerentries: { $or: [inIds(bookingIds, "booking"), inIds(paymentIds, "payment"), inIds(userIds, "fromUser", "toUser")] },
    freelancerpayouts: { $or: [inIds(bookingIds, "booking"), inIds(userIds, "contractor", "freelancer")] },
    freelancerinvitations: { $or: [inIds(bookingIds, "booking"), inIds(userIds, "contractor", "freelancer")] },
    reviews: { $or: [inIds(bookingIds, "booking"), inIds(userIds, "reviewer", "target")] },
    testimonials: { $or: [inIds(bookingIds, "booking"), inIds(userIds, "client", "photographer")] },
    complaints: { $or: [inIds(bookingIds, "booking"), inIds(userIds, "reporter", "submittedBy", "targetUser", "target")] },
    conversations: { _id: { $in: conversationIds } },
    messages: { $or: [inIds(conversationIds, "conversation"), inIds(bookingIds, "booking"), inIds(userIds, "sender")] },
    channels: inIds(bookingIds, "booking"),
    moodboards: { $or: [inIds(bookingIds, "booking")] },
    albums: { $or: [inIds(bookingIds, "booking"), inIds(userIds, "client", "contractor")] },
    notifications: { $or: [inIds(userIds, "recipient", "sender"), inIds(bookingIds, "data.bookingId")] },
    posts: inIds(userIds, "author", "user"),
    printitems: inIds(userIds, "photographer"),
    prints: inIds(userIds, "contractorId"),
    slotHolds: { $or: [inIds(userIds, "photographer", "clientId"), inIds(bookingIds, "bookingId")] },
    oauthauthorizationcodes: inIds(userIds, "user"),
    otps: { email: DEMO_EMAIL },
  };

  // References to demo users inside documents that stay.
  const pulls = [
    ["users", { followers: { $in: userIds } }, { $pull: { followers: { $in: userIds } } }],
    ["users", { following: { $in: userIds } }, { $pull: { following: { $in: userIds } } }],
    ["posts", { likes: { $in: userIds } }, { $pull: { likes: { $in: userIds } } }],
    ["posts", { "comments.user": { $in: userIds } }, { $pull: { comments: { user: { $in: userIds } } } }],
    ["messages", { readBy: { $in: userIds } }, { $pull: { readBy: { $in: userIds } } }],
    ["moodboards", { accessList: { $in: userIds } }, { $pull: { accessList: { $in: userIds } } }],
    ["availabilitycalendars", { "dates.bookingId": { $in: bookingIds } }, { $set: { "dates.$[d].bookingId": null, "dates.$[d].status": "available" } }, { arrayFilters: [{ "d.bookingId": { $in: bookingIds } }] }],
  ];

  return { users, plan, pulls, sharedBookings };
};

const run = async () => {
  const apply = process.argv.includes("--apply");
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGODB_URI is not set.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  const db = mongoose.connection.db;
  const existing = new Set((await db.listCollections().toArray()).map((c) => c.name));

  const { users, plan, pulls, sharedBookings } = await buildPlan(db);
  if (sharedBookings) {
    console.log(`Note: ${sharedBookings} booking(s) involve a real user and a demo user; they are kept.`);
  }
  console.log(`Demo accounts found: ${users.length}${users.length ? ` (${users.map((u) => u.email).join(", ")})` : ""}`);
  if (!users.length) {
    console.log("Nothing to remove.");
    return;
  }

  const backup = { createdAt: new Date().toISOString(), database: db.databaseName, collections: {}, pulls: [] };
  for (const [collection, filter] of Object.entries(plan)) {
    if (!existing.has(collection)) continue;
    const docs = await db.collection(collection).find(filter).toArray();
    if (docs.length) backup.collections[collection] = docs;
    console.log(`  ${collection.padEnd(24)} ${String(docs.length).padStart(4)} to delete`);
  }
  for (const [collection, filter] of pulls) {
    if (!existing.has(collection)) continue;
    const docs = await db.collection(collection).find(filter).toArray();
    if (docs.length) backup.pulls.push({ collection, docs });
    if (docs.length) console.log(`  ${collection.padEnd(24)} ${String(docs.length).padStart(4)} kept, demo references removed`);
  }

  if (!apply) {
    console.log("\nDry run: nothing was changed. Re-run with --apply to back up and delete.");
    return;
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, `demo-data-${backup.createdAt.replace(/[:.]/g, "-")}.json`);
  // Owner-only permissions where the OS supports them (contains personal data).
  fs.writeFileSync(file, EJSON.stringify(backup, { relaxed: false }), { mode: 0o600 });
  // Verify the backup is readable before deleting anything.
  const check = EJSON.parse(fs.readFileSync(file, "utf8"), { relaxed: false });
  const backedUp = Object.values(check.collections).reduce((n, docs) => n + docs.length, 0);
  console.log(`\nBackup written: ${file} (${backedUp} documents)`);

  for (const [collection, docs] of Object.entries(backup.collections)) {
    const res = await db.collection(collection).deleteMany({ _id: { $in: docs.map((d) => d._id) } });
    console.log(`  deleted ${String(res.deletedCount).padStart(4)} from ${collection}`);
  }
  for (const [collection, filter, update, options] of pulls) {
    if (!existing.has(collection)) continue;
    const res = await db.collection(collection).updateMany(filter, update, options);
    if (res.modifiedCount) console.log(`  cleaned ${String(res.modifiedCount).padStart(4)} in ${collection}`);
  }
  // Ratings of real photographers who lost reviews written by demo users.
  const reviewTargets = [...new Set((backup.collections.reviews || []).map((r) => String(r.target)))];
  for (const target of reviewTargets) {
    const id = new mongoose.Types.ObjectId(target);
    const [agg] = await db.collection("reviews").aggregate([{ $match: { target: id } }, { $group: { _id: null, avg: { $avg: "$rating" }, n: { $sum: 1 } } }]).toArray();
    await db.collection("photographerprofiles").updateOne(
      { user: id },
      { $set: { averageRating: agg ? Math.round(agg.avg * 10) / 10 : 0, totalReviews: agg ? agg.n : 0 } }
    );
  }

  console.log("\nDone. Restore with: node scripts/restore-demo-data.js " + path.relative(path.join(__dirname, ".."), file));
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

module.exports = { buildPlan };
