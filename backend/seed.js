// ============================================================
// PixelMatch - Seed entry point
// The old version of this file wiped every collection and created
// @demo.com mock accounts. It now runs the non-destructive seeder:
// 50 users with Pakistani names and complete profiles.
//
//   node seed.js            dry run
//   node seed.js --apply    write to MONGODB_URI
//
// See scripts/seed-users.js for details, and scripts/remove-demo-data.js
// to remove the old @demo.com data from a database.
// ============================================================

const mongoose = require("mongoose");
const { run } = require("./scripts/seed-users");

run()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error("Failed:", err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
