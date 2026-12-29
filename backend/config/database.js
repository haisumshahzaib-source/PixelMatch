const mongoose = require("mongoose");

let mongodServer = null;

const connectDatabase = async () => {
  let mongoUri = process.env.MONGODB_URI;

  // 1. Try configured MONGODB_URI if valid
  if (mongoUri && !mongoUri.includes('<YOUR_CLUSTER>')) {
    try {
      if (mongoUri.startsWith("mongodb+srv")) {
        const dns = require("dns");
        try {
          dns.setServers(["8.8.8.8", "1.1.1.1"]);
        } catch (dnsErr) {}
      }
      const connection = await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 30000,
        ...(process.env.PIXELMATCH_PROFILE === "fyp-demo" ? { dbName: "pixelmatch_fyp_demo" } : {}),
        maxPoolSize: 50,
      });
      const isAtlas = connection.connection.host.includes("mongodb.net") || connection.connection.host.includes("atlas");
      console.log(`[Database] Connected to ${isAtlas ? "MongoDB Atlas" : "MongoDB"}: ${connection.connection.host}`);

      // Seed canonical categories on startup if needed (FR-4 / DEC-12)
      try {
        const { seedCategories } = require("../scripts/seed_categories");
        await seedCategories({ closeConnection: false });
      } catch (seedErr) {
        console.warn("[Database] Notice: Category auto-seed:", seedErr.message);
      }
      return;
    } catch (error) {
      console.error(`[Database] Fatal: Failed to connect to MongoDB: ${error.message}`);
      process.exit(1); // Fail loudly so we know connection failed!
    }
  }

  console.error("[Database] No valid MONGODB_URI provided in .env.");
  process.exit(1);
};

process.on("SIGINT", async () => {
  try {
    await mongoose.connection.close();
    if (mongodServer) await mongodServer.stop();
  } catch (err) {}
  process.exit(0);
});

module.exports = connectDatabase;
