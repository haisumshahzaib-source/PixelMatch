/**
 * PixelMatch - Password Reset Utility Script
 * 
 * Usage:
 *   node scripts/reset-password.js <email> <newPassword>
 * 
 * Example:
 *   node scripts/reset-password.js yahyakhokhar47@gmail.com Password123
 *   node scripts/reset-password.js yahyakhokhar49@gmail.com Password123
 */

require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt   = require("bcryptjs");
const User     = require("../models/User");

async function resetPassword() {
  const args = process.argv.slice(2);
  const emailInput = args[0];
  const newPassword = args[1];

  if (!emailInput || !newPassword) {
    console.error("\n❌ Error: Missing arguments.\n");
    console.log("Usage:");
    console.log("  node scripts/reset-password.js <email> <newPassword>\n");
    console.log("Example:");
    console.log("  node scripts/reset-password.js user@example.com MyNewPassword123\n");
    process.exit(1);
  }

  const cleanEmail = emailInput.trim().toLowerCase();
  const cleanPassword = newPassword.trim();

  if (cleanPassword.length < 8) {
    console.error("❌ Error: Password must be at least 8 characters long.");
    process.exit(1);
  }

  const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch";

  try {
    console.log(`\nConnecting to MongoDB (${mongoUri})...`);
    await mongoose.connect(mongoUri);
    console.log("✓ Connected to MongoDB.");

    const user = await User.findOne({ email: cleanEmail }).select("+password");

    if (!user) {
      console.error(`\n❌ User not found with email: "${cleanEmail}"`);
      await mongoose.disconnect();
      process.exit(1);
    }

    console.log(`\nFound user:`);
    console.log(`- ID: ${user._id}`);
    console.log(`- Email: ${user.email}`);
    console.log(`- Name: ${user.fullName || (user.firstName + ' ' + (user.lastName || ''))}`);
    console.log(`- Role: ${user.role}`);
    console.log(`- Google ID: ${user.googleId || "None"}`);
    console.log(`- Had Existing Password: ${!!user.password}`);

    // Setting user.password triggers userSchema.pre('save') which hashes with bcrypt (salt rounds 12)
    user.password = cleanPassword;
    await user.save();

    // Verify hash in database
    const verifiedUser = await User.findById(user._id).select("+password");
    const isBcrypt = verifiedUser.password && (
      verifiedUser.password.startsWith("$2a$") ||
      verifiedUser.password.startsWith("$2b$") ||
      verifiedUser.password.startsWith("$2y$")
    );
    const testMatch = await bcrypt.compare(cleanPassword, verifiedUser.password);

    console.log("\n Password Reset Result:");
    console.log(`- Stored Password Length: ${verifiedUser.password ? verifiedUser.password.length : 0}`);
    console.log(`- Valid Bcrypt Hash: ${isBcrypt}`);
    console.log(`- Hash Prefix: ${verifiedUser.password ? verifiedUser.password.substring(0, 10) : 'none'}...`);
    console.log(`- Bcrypt Verification: ${testMatch ? "PASSED (Password matches hash)" : "FAILED"}`);

    if (testMatch) {
      console.log(`\n Successfully updated password for "${cleanEmail}"!`);
      console.log(`You can now log in using this email and your new password.\n`);
    } else {
      console.error("\n❌ Warning: Password comparison failed after save.");
    }

    await mongoose.disconnect();
  } catch (err) {
    console.error("\n❌ Error during password reset:", err.message);
    try { await mongoose.disconnect(); } catch (_) {}
    process.exit(1);
  }
}

resetPassword();
