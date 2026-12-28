// ============================================================
// PixelMatch - Restore Demo Data from a remove-demo-data.js backup
//   node scripts/restore-demo-data.js backups/demo-data-<timestamp>.json
// Re-inserts deleted documents (existing _ids are skipped) and puts back
// the documents whose demo references were removed.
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

const run = async () => {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: node scripts/restore-demo-data.js <backup.json>");
  const backup = EJSON.parse(fs.readFileSync(path.resolve(file), "utf8"), { relaxed: false });
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
  const db = mongoose.connection.db;

  for (const [collection, docs] of Object.entries(backup.collections)) {
    let inserted = 0;
    for (const doc of docs) {
      const res = await db.collection(collection).updateOne({ _id: doc._id }, { $setOnInsert: doc }, { upsert: true });
      inserted += res.upsertedCount;
    }
    console.log(`  restored ${String(inserted).padStart(4)} into ${collection}`);
  }
  // Re-add only the demo references that were removed, so edits made since the
  // removal (new follows, likes, read receipts) are kept.
  const demoIds = (backup.collections.users || []).map((u) => String(u._id));
  const isDemo = (id) => demoIds.includes(String(id));
  const ARRAY_FIELDS = { users: ["followers", "following"], posts: ["likes"], messages: ["readBy"], moodboards: ["accessList"] };
  for (const { collection, docs } of backup.pulls || []) {
    const fields = ARRAY_FIELDS[collection] || [];
    let updated = 0;
    for (const doc of docs) {
      const add = {};
      for (const f of fields) {
        const ids = (doc[f] || []).filter(isDemo);
        if (ids.length) add[f] = { $each: ids };
      }
      if (Object.keys(add).length) {
        const res = await db.collection(collection).updateOne({ _id: doc._id }, { $addToSet: add });
        updated += res.modifiedCount;
      }
    }
    console.log(`  re-linked ${String(updated).padStart(4)} in ${collection}`);
  }
};

run()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error("Failed:", err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
