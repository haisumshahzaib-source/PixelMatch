// ============================================================
// PixelMatch - Category Seeder (FR-4, FR-13)
// Seeds the canonical photography categories if missing.
// ============================================================

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const dns = require("dns");
try { dns.setServers(["8.8.8.8", "1.1.1.1"]); } catch (e) {}
const mongoose = require("mongoose");
const Category = require("../models/Category");

const CANONICAL_CATEGORIES = [
  { name: "Wedding", description: "Wedding ceremonies, receptions, and bridal shoots" },
  { name: "Portrait", description: "Individual, family, and executive portraiture" },
  { name: "Fashion", description: "Model portfolios, editorial, and runway coverage" },
  { name: "Corporate", description: "Corporate conferences, headshots, and annual events" },
  { name: "Product", description: "E-commerce, catalog, and commercial product photography" },
  { name: "Landscape", description: "Nature, architecture, and scenic outdoor shoots" },
  { name: "Event", description: "Parties, concerts, sports, and cultural festivals" },
  { name: "Commercial", description: "Advertising campaigns, brand stories, and promo media" },
  { name: "Weddings", description: "Alternative wedding taxonomy alias" },
  { name: "Portraits", description: "Alternative portrait taxonomy alias" },
  { name: "Photography", description: "General photography and creative shoots" },
];

async function seedCategories(options = { closeConnection: true }) {
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch";
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri);
  }

  let seededCount = 0;
  for (const item of CANONICAL_CATEGORIES) {
    const existing = await Category.findOne({ name: { $regex: new RegExp(`^${item.name}$`, "i") } });
    if (!existing) {
      await Category.create({ ...item, isActive: true });
      seededCount++;
    }
  }

  const total = await Category.countDocuments();
  console.log(`[Seed Categories] Seeded ${seededCount} new categories. Total active categories in DB: ${total}`);

  if (options.closeConnection) {
    await mongoose.disconnect();
  }
  return { seededCount, total };
}

if (require.main === module) {
  seedCategories({ closeConnection: true }).catch((err) => {
    console.error("Failed to seed categories:", err);
    process.exit(1);
  });
}

module.exports = { seedCategories, CANONICAL_CATEGORIES };
