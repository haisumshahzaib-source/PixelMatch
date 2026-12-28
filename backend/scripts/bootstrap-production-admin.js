#!/usr/bin/env node

/**
 * PixelMatch - Production Admin & Catalog Bootstrap Utility
 *
 * Safe and idempotent: creates or verifies the platform administrator
 * account and default categories without deleting any customer or production data.
 */

const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');
try {
  require('node:dns/promises').setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}

const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const User = require('../models/User');
const Category = require('../models/Category');

const DEFAULT_CATEGORIES = [
  { name: 'Wedding', description: 'Bridal, Barat, Walima, and traditional ceremony photography' },
  { name: 'Portrait', description: 'Studio portraits, individual modeling, and creative headshots' },
  { name: 'Event', description: 'Corporate gatherings, birthday celebrations, and live conferences' },
  { name: 'Fashion', description: 'Apparel lookbooks, editorial campaigns, and fashion shoots' },
  { name: 'Commercial', description: 'Product advertising, e-commerce listings, and brand assets' },
  { name: 'Architecture', description: 'Real estate, interior design, and architectural documentation' },
  { name: 'Drone & Aerial', description: 'High-altitude landscape and 4K aerial videography' },
];

async function bootstrapAdminAndCatalog(options = {}) {
  const adminEmail = (options.adminEmail || process.env.ADMIN_EMAIL || 'admin@pixelmatch.com').toLowerCase();
  const adminPassword = options.adminPassword || process.env.ADMIN_PASSWORD || 'Admin@12345';

  const results = {
    admin: { email: adminEmail, created: false, verified: false },
    categories: { created: 0, existing: 0 },
  };

  // 1. Ensure Admin User
  let admin = await User.findOne({ email: adminEmail }).select('+password');
  if (!admin) {
    admin = await User.create({
      firstName: 'Platform',
      lastName: 'Administrator',
      email: adminEmail,
      password: adminPassword, // User schema pre-save hook handles hashing with salt 12
      role: 'admin',
      isVerified: true,
      status: 'active',
      phone: '+923001234567',
    });
    results.admin.created = true;
    results.admin.verified = true;
  } else {
    // Ensure admin role, verified status, and valid password
    let dirty = false;
    const matches = admin.password ? await bcrypt.compare(adminPassword, admin.password) : false;
    if (!matches) {
      admin.password = adminPassword; // pre-save hook will hash it
      dirty = true;
    }
    if (admin.role !== 'admin') { admin.role = 'admin'; dirty = true; }
    if (!admin.isVerified) { admin.isVerified = true; dirty = true; }
    if (admin.status !== 'active') { admin.status = 'active'; dirty = true; }
    if (dirty) await admin.save();
    results.admin.verified = true;
  }

  // 2. Ensure Categories
  for (const cat of DEFAULT_CATEGORIES) {
    const existing = await Category.findOne({ name: cat.name });
    if (!existing) {
      await Category.create(cat);
      results.categories.created++;
    } else {
      results.categories.existing++;
    }
  }

  return results;
}

if (require.main === module) {
  (async () => {
    try {
      const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/pixelmatch';
      console.log(`[Bootstrap] Connecting to database...`);
      await mongoose.connect(uri);
      console.log(`[Bootstrap] Connected.`);

      const report = await bootstrapAdminAndCatalog();
      console.log(`\n================ Bootstrap Summary ================`);
      console.log(`Admin Account: ${report.admin.email} (Created: ${report.admin.created}, Verified: ${report.admin.verified})`);
      console.log(`Categories: ${report.categories.created} created, ${report.categories.existing} verified existing.`);
      console.log(`Production bootstrap complete.`);
    } catch (err) {
      console.error(`Bootstrap failed:`, err);
      process.exitCode = 1;
    } finally {
      await mongoose.connection.close();
      console.log(`Database connection closed.`);
    }
  })();
}

module.exports = { bootstrapAdminAndCatalog, DEFAULT_CATEGORIES };
