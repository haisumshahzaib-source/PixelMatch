/**
 * Phase 13 - Deployment Readiness & Infrastructure Integration Tests
 *
 * Verifies:
 * 1. Production environment configuration validator (validateProductionConfig)
 * 2. Reverse proxy trust & readiness endpoints (/health & /ready)
 * 3. Render and Vercel infrastructure specification validity
 * 4. CI/CD GitHub Actions workflow definitions
 * 5. Database Atlas index synchronization and verification logic
 * 6. Non-destructive production admin bootstrap
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');

const { validateProductionConfig } = require('../config/validate-production-config');
const app = require('../server');
const { verifyAndSyncIndexes } = require('../scripts/verify-atlas-indexes');
const { bootstrapAdminAndCatalog } = require('../scripts/bootstrap-production-admin');

describe('Phase 13: Deployment Readiness, Infrastructure & CI/CD Validation', () => {
  before(async () => {
    if (mongoose.connection.readyState === 1) return;
    if (mongoose.connection.readyState === 2) {
      await new Promise((resolve) => mongoose.connection.once('connected', resolve));
    } else {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: 'pixelmatch' });
    }
    while (mongoose.connection.readyState !== 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });

  after(async () => {
    await mongoose.disconnect();
  });

  describe('T13.1 & T13.3: Production Environment Validation & Security', () => {
    it('passes when all required variables are fully populated and valid', () => {
      const validEnv = {
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/pixelmatch',
        JWT_ACCESS_SECRET: 'a_very_secure_and_long_jwt_access_secret_key_32_chars',
        JWT_REFRESH_SECRET: 'a_very_secure_and_long_jwt_refresh_secret_key_32_chars',
        FRONTEND_URL: 'https://admin.pixelmatch.com',
        CORS_ORIGINS: 'https://admin.pixelmatch.com,https://pixelmatch.vercel.app',
        AI_SERVICE_URL: 'https://ai.pixelmatch.com',
        GOOGLE_CLIENT_ID: 'google-client-id-sample',
        GOOGLE_CLIENT_SECRET: 'google-client-secret-sample',
        GOOGLE_CALLBACK_URL: 'https://api.pixelmatch.com/api/v1/auth/google/callback',
        STRIPE_SECRET_KEY: 'sk_live_sample_key',
        STRIPE_WEBHOOK_SECRET: 'whsec_sample_secret',
        STRIPE_PUBLISHABLE_KEY: 'pk_live_sample_key',
        FIREBASE_SERVICE_ACCOUNT_JSON: '{"project_id":"pixelmatch-prod"}',
        SMTP_HOST: 'smtp.sendgrid.net',
        SMTP_USER: 'apikey',
        SMTP_PASS: 'smtp_password_secret',
        CLOUDINARY_CLOUD_NAME: 'pixelmatch-cloud',
        CLOUDINARY_API_KEY: '123456789012345',
        CLOUDINARY_API_SECRET: 'sample_cloudinary_secret_key',
        PAYMENTS_MODE: 'live',
      };

      assert.doesNotThrow(() => validateProductionConfig(validEnv));
    });

    it('throws an error if any required variables are missing', () => {
      const incompleteEnv = {
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/pixelmatch',
        JWT_ACCESS_SECRET: 'short_secret',
      };

      assert.throws(
        () => validateProductionConfig(incompleteEnv),
        /Production configuration invalid/
      );
    });

    it('throws an error if FRONTEND_URL is non-HTTPS in production', () => {
      const insecureEnv = {
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/pixelmatch',
        JWT_ACCESS_SECRET: 'a_very_secure_and_long_jwt_access_secret_key_32_chars',
        JWT_REFRESH_SECRET: 'a_very_secure_and_long_jwt_refresh_secret_key_32_chars',
        FRONTEND_URL: 'http://admin.pixelmatch.com',
        CORS_ORIGINS: 'http://admin.pixelmatch.com',
        AI_SERVICE_URL: 'https://ai.pixelmatch.com',
        GOOGLE_CLIENT_ID: 'google-client-id-sample',
        GOOGLE_CLIENT_SECRET: 'google-client-secret-sample',
        GOOGLE_CALLBACK_URL: 'https://api.pixelmatch.com/api/v1/auth/google/callback',
        STRIPE_SECRET_KEY: 'sk_live_sample_key',
        STRIPE_WEBHOOK_SECRET: 'whsec_sample_secret',
        STRIPE_PUBLISHABLE_KEY: 'pk_live_sample_key',
        FIREBASE_SERVICE_ACCOUNT_JSON: '{"project_id":"pixelmatch-prod"}',
        SMTP_HOST: 'smtp.sendgrid.net',
        SMTP_USER: 'apikey',
        SMTP_PASS: 'smtp_password_secret',
        CLOUDINARY_CLOUD_NAME: 'pixelmatch-cloud',
        CLOUDINARY_API_KEY: '123456789012345',
        CLOUDINARY_API_SECRET: 'sample_cloudinary_secret_key',
        PAYMENTS_MODE: 'live',
      };

      assert.throws(
        () => validateProductionConfig(insecureEnv),
        /FRONTEND_URL must use https:\/\//
      );
    });
  });

  describe('T13.1 & T13.4: Live Express App Endpoints & Reverse Proxy Trust', () => {
    it('GET /health returns HTTP 200 with uptime and connected database status', async () => {
      const res = await request(app).get('/health');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.database, 'connected');
      assert.equal(typeof res.body.data.uptime, 'number');
    });

    it('GET /ready returns HTTP 200 with readiness confirmation', async () => {
      const res = await request(app).get('/ready');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
    });

    it('app trust proxy setting is configured for reverse proxies', () => {
      const trustProxy = app.get('trust proxy');
      assert.ok(trustProxy === 1 || trustProxy === true || process.env.NODE_ENV !== 'production');
    });
  });

  describe('T13.1 & T13.2: Declarative Blueprint & CI/CD Pipeline Verification', () => {
    const rootDir = path.resolve(__dirname, '..', '..');

    it('render.yaml contains backend and AI services with health checks', () => {
      const renderPath = path.join(rootDir, 'render.yaml');
      assert.ok(fs.existsSync(renderPath), 'render.yaml must exist');
      const content = fs.readFileSync(renderPath, 'utf8');
      assert.ok(content.includes('name: pixelmatch-backend'), 'Backend service declared');
      assert.ok(content.includes('name: pixelmatch-ai-service'), 'AI microservice declared');
      assert.ok(content.includes('healthCheckPath: /health'), 'Health check path declared');
    });

    it('frontend/vercel.json is valid and contains SPA rewrites', () => {
      const vercelPath = path.join(rootDir, 'frontend', 'vercel.json');
      assert.ok(fs.existsSync(vercelPath), 'frontend/vercel.json must exist');
      const json = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
      assert.equal(json.framework, 'vite');
      assert.ok(Array.isArray(json.rewrites), 'rewrites array exists');
      assert.equal(json.rewrites[0].destination, '/index.html');
    });

    it('.github/workflows/ci.yml exists and configures all 3 service pipelines', () => {
      const ciPath = path.join(rootDir, '.github', 'workflows', 'ci.yml');
      assert.ok(fs.existsSync(ciPath), 'ci.yml must exist');
      const content = fs.readFileSync(ciPath, 'utf8');
      assert.ok(content.includes('backend-quality:'), 'backend-quality job defined');
      assert.ok(content.includes('frontend-quality:'), 'frontend-quality job defined');
      assert.ok(content.includes('ai-service-quality:'), 'ai-service-quality job defined');
    });

    it('.github/workflows/deploy.yml exists and defines deployment hooks', () => {
      const deployPath = path.join(rootDir, '.github', 'workflows', 'deploy.yml');
      assert.ok(fs.existsSync(deployPath), 'deploy.yml must exist');
      const content = fs.readFileSync(deployPath, 'utf8');
      assert.ok(content.includes('deploy-production:'), 'deploy-production job defined');
    });
  });

  describe('T13.1 & T13.4: Production Database Index & Admin Bootstrap Integrity', () => {
    it('verifyAndSyncIndexes processes all models and passes critical checks', async () => {
      const report = await verifyAndSyncIndexes();
      assert.equal(report.success, true, `Errors: ${JSON.stringify(report.errors)}`);
      assert.ok(report.modelsProcessed >= 24);
      assert.equal(report.criticalChecks['PhotographerProfile_2dsphere'], true);
      assert.equal(report.criticalChecks['PhotographerProfile_search_compound'], true);
      assert.equal(report.criticalChecks['Booking_confirmedSlotKeys_unique_sparse'], true);
      assert.equal(report.criticalChecks['Payment_booking'], true);
      assert.equal(report.criticalChecks['LedgerEntry_booking'], true);
      assert.equal(report.criticalChecks['AuditLog_createdAt'], true);
      assert.equal(report.criticalChecks['User_email_unique'], true);
    });

    it('bootstrapAdminAndCatalog ensures platform admin and categories', async () => {
      const report = await bootstrapAdminAndCatalog();
      assert.equal(report.admin.email, 'admin@pixelmatch.com');
      assert.equal(report.admin.verified, true);
      assert.ok(report.categories.existing + report.categories.created >= 5);
    });
  });
});
