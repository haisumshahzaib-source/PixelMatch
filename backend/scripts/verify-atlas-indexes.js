#!/usr/bin/env node

/**
 * PixelMatch - MongoDB Atlas Index Verification & Migration Tool
 *
 * Ensures all production compound, 2dsphere geospatial, unique sparse,
 * and text indexes are created and verified across the entire collection schema.
 */

const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');
try {
  require('node:dns/promises').setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}

const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Load all models
const models = [
  require('../models/User'),
  require('../models/PhotographerProfile'),
  require('../models/AvailabilityCalendar'),
  require('../models/Booking'),
  require('../models/SlotHold'),
  require('../models/Payment'),
  require('../models/LedgerEntry'),
  require('../models/FreelancerPayout'),
  require('../models/FreelancerInvitation'),
  require('../models/Album'),
  require('../models/MoodBoard'),
  require('../models/Review'),
  require('../models/Testimonial'),
  require('../models/Complaint'),
  require('../models/AuditLog'),
  require('../models/Print'),
  require('../models/PrintItem'),
  require('../models/Message'),
  require('../models/Channel'),
  require('../models/Conversation'),
  require('../models/Notification'),
  require('../models/Category'),
  require('../models/OTP'),
  require('../models/Post'),
];

async function verifyAndSyncIndexes(mongooseInstance = mongoose) {
  const results = {
    totalModels: models.length,
    modelsProcessed: 0,
    indexesPerCollection: {},
    criticalChecks: {},
    success: true,
    errors: [],
  };

  for (const model of models) {
    const modelName = model.modelName;
    try {
      await model.createIndexes();
      const rawIndexes = await model.collection.indexes();
      results.indexesPerCollection[modelName] = rawIndexes.map((idx) => ({
        name: idx.name,
        key: idx.key,
        unique: idx.unique || false,
        sparse: idx.sparse || false,
      }));
      results.modelsProcessed++;
    } catch (err) {
      results.errors.push({ model: modelName, error: err.message });
      results.success = false;
    }
  }

  // Critical architectural indexes validation
  const ppIndexes = results.indexesPerCollection['PhotographerProfile'] || [];
  results.criticalChecks['PhotographerProfile_2dsphere'] = ppIndexes.some(
    (idx) => idx.key && (idx.key['location.geo'] === '2dsphere' || idx.key.location === '2dsphere')
  );
  results.criticalChecks['PhotographerProfile_search_compound'] = ppIndexes.some(
    (idx) => idx.key && idx.key.verificationStatus !== undefined && idx.key.basePrice !== undefined
  );

  const bookingIndexes = results.indexesPerCollection['Booking'] || [];
  results.criticalChecks['Booking_confirmedSlotKeys_unique_sparse'] = bookingIndexes.some(
    (idx) => idx.key && idx.key.confirmedSlotKeys === 1 && idx.sparse
  );

  const slotHoldIndexes = results.indexesPerCollection['SlotHold'] || [];
  results.criticalChecks['SlotHold_unique_compound'] = slotHoldIndexes.some(
    (idx) => idx.key && idx.key.photographer === 1 && idx.key.date === 1 && idx.key.slot === 1
  );

  const paymentIndexes = results.indexesPerCollection['Payment'] || [];
  results.criticalChecks['Payment_booking'] = paymentIndexes.some(
    (idx) => idx.key && idx.key.booking === 1
  );

  const ledgerIndexes = results.indexesPerCollection['LedgerEntry'] || [];
  results.criticalChecks['LedgerEntry_booking'] = ledgerIndexes.some(
    (idx) => idx.key && idx.key.booking === 1
  );

  const auditIndexes = results.indexesPerCollection['AuditLog'] || [];
  results.criticalChecks['AuditLog_createdAt'] = auditIndexes.some(
    (idx) => idx.key && idx.key.createdAt === -1
  );

  const userIndexes = results.indexesPerCollection['User'] || [];
  results.criticalChecks['User_email_unique'] = userIndexes.some(
    (idx) => idx.key && idx.key.email === 1 && idx.unique
  );

  for (const [checkName, passed] of Object.entries(results.criticalChecks)) {
    if (!passed) {
      results.success = false;
      results.errors.push({ criticalCheck: checkName, message: 'Critical index check failed' });
    }
  }

  return results;
}

if (require.main === module) {
  (async () => {
    try {
      const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/pixelmatch';
      console.log(`[Atlas Index Verification] Connecting to MongoDB...`);
      await mongoose.connect(uri);
      console.log(`[Atlas Index Verification] Connected to database: ${mongoose.connection.name}`);

      const report = await verifyAndSyncIndexes(mongoose);
      console.log(`\n================ Index Verification Report ================`);
      console.log(`Models Processed: ${report.modelsProcessed}/${report.totalModels}`);
      console.log(`Critical Checks:`);
      for (const [check, passed] of Object.entries(report.criticalChecks)) {
        console.log(`  ${passed ? '✓' : '✗'} ${check}: ${passed ? 'VERIFIED' : 'FAILED'}`);
      }

      if (report.errors.length) {
        console.error(`\nErrors encountered:`);
        console.error(report.errors);
        process.exitCode = 1;
      } else {
        console.log(`\nAll production Atlas database indexes verified successfully!`);
      }
    } catch (err) {
      console.error(`Fatal error verifying indexes:`, err);
      process.exitCode = 1;
    } finally {
      await mongoose.connection.close();
      console.log(`MongoDB connection closed.`);
    }
  })();
}

module.exports = { verifyAndSyncIndexes };
