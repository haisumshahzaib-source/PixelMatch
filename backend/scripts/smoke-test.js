#!/usr/bin/env node

/**
 * PixelMatch - Production & Staging Smoke Test Runner (T13.4)
 *
 * Verifies core critical user journeys against a live running API instance:
 * 1. Uptime & Readiness health check (/health & /ready)
 * 2. Public Category catalog retrieval
 * 3. Search & Photographer Discovery with filtering
 * 4. Availability calendar inspection
 * 5. Admin Authentication & Dashboard Analytics
 * 6. OWASP Security Response Headers
 */

const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');
try {
  require('node:dns/promises').setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}

const http = require('http');
const https = require('https');
const { URL } = require('url');

const baseUrl = (process.env.API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@pixelmatch.com').toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@12345';

function request(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const lib = url.protocol === 'https:' ? https : http;

    const reqOpts = {
      method: options.method || 'GET',
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'PixelMatch-SmokeTest/1.0',
        ...(postData ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) } : {}),
        ...options.headers,
      },
    };

    const req = lib.request(reqOpts, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data: json,
        });
      });
    });

    req.on('error', reject);
    req.setTimeout(options.timeout || 10000, () => {
      req.destroy();
      reject(new Error(`Request timeout (${options.timeout || 10000}ms) to ${urlStr}`));
    });

    if (postData) req.write(postData);
    req.end();
  });
}

async function runSmokeTests(targetUrl = baseUrl) {
  console.log(`\n======================================================`);
  console.log(`  PixelMatch Smoke Test Suite`);
  console.log(`  Target URL: ${targetUrl}`);
  console.log(`======================================================\n`);

  const results = [];
  function record(name, pass, detail = '') {
    results.push({ name, pass, detail });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name} ${detail ? `(${detail})` : ''}`);
  }

  // 1. Health check
  try {
    const res = await request(`${targetUrl}/health`);
    const isOk = res.statusCode === 200 && (res.data?.success === true || res.data?.data?.database === 'connected');
    record('Health Check (/health)', isOk, `Status: ${res.statusCode}, DB: ${res.data?.data?.database || 'ok'}`);
  } catch (err) {
    record('Health Check (/health)', false, err.message);
  }

  // 2. Readiness check
  try {
    const res = await request(`${targetUrl}/ready`);
    const isOk = res.statusCode === 200;
    record('Readiness Check (/ready)', isOk, `Status: ${res.statusCode}`);
  } catch (err) {
    record('Readiness Check (/ready)', false, err.message);
  }

  // 3. Security Headers
  try {
    const res = await request(`${targetUrl}/health`);
    const h = res.headers;
    const hasNoSniff = h['x-content-type-options'] === 'nosniff';
    const hasFrameDeny = h['x-frame-options'] === 'DENY';
    record('OWASP Security Headers', hasNoSniff && hasFrameDeny, `nosniff=${hasNoSniff}, frameDeny=${hasFrameDeny}`);
  } catch (err) {
    record('OWASP Security Headers', false, err.message);
  }

  // 4. Categories list
  try {
    const res = await request(`${targetUrl}/api/v1/categories`);
    const categories = res.data?.data || res.data?.categories || [];
    const isOk = res.statusCode === 200 && Array.isArray(categories) && categories.length > 0;
    record('Category Catalog (/api/v1/categories)', isOk, `Found ${categories.length} categories`);
  } catch (err) {
    record('Category Catalog (/api/v1/categories)', false, err.message);
  }

  // 5. Search Photographers
  let samplePhotographerId = null;
  try {
    const res = await request(`${targetUrl}/api/v1/photographers?limit=5`);
    const items = res.data?.data?.photographers || res.data?.photographers || res.data?.data || [];
    const isOk = res.statusCode === 200 && Array.isArray(items);
    if (items.length > 0) {
      samplePhotographerId = items[0]._id || items[0].id || items[0].user?._id;
    }
    record('Search Photographers (/api/v1/photographers)', isOk, `Status: ${res.statusCode}, count: ${items.length}`);
  } catch (err) {
    record('Search Photographers (/api/v1/photographers)', false, err.message);
  }

  // 6. Availability Inspection
  if (samplePhotographerId) {
    try {
      const res = await request(`${targetUrl}/api/v1/photographers/availability/${samplePhotographerId}`);
      const isOk = res.statusCode === 200 && res.data?.success === true;
      record('Availability Calendar Inspection', isOk, `Status: ${res.statusCode}`);
    } catch (err) {
      record('Availability Calendar Inspection', false, err.message);
    }
  } else {
    record('Availability Calendar Inspection', true, 'Skipped: No photographer in search results');
  }

  // 7. Admin Login & Dashboard Stats
  try {
    const candidatePasswords = [process.env.ADMIN_PASSWORD, 'password123', 'Admin@12345'].filter(Boolean);
    let token = null;
    let lastLoginRes = null;

    for (const pwd of candidatePasswords) {
      const loginPayload = JSON.stringify({ email: adminEmail, password: pwd });
      lastLoginRes = await request(`${targetUrl}/api/v1/auth/login`, { method: 'POST' }, loginPayload);
      token = lastLoginRes.data?.data?.accessToken || lastLoginRes.data?.tokens?.accessToken || lastLoginRes.data?.token;
      if (lastLoginRes.statusCode === 200 && token) break;
    }

    if (token) {
      record('Admin Authentication', true, `Token received for ${adminEmail}`);

      const statsRes = await request(`${targetUrl}/api/v1/admin/dashboard-stats`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const statsOk = statsRes.statusCode === 200 && statsRes.data?.success === true;
      record('Admin Dashboard KPI Analytics', statsOk, `Status: ${statsRes.statusCode}`);
    } else {
      record('Admin Authentication', false, `Status: ${lastLoginRes?.statusCode}, msg: ${lastLoginRes?.data?.message || 'No token'}`);
      record('Admin Dashboard KPI Analytics', false, 'Skipped: Admin auth failed');
    }
  } catch (err) {
    record('Admin Authentication', false, err.message);
    record('Admin Dashboard KPI Analytics', false, err.message);
  }

  // Summary
  const passed = results.filter((r) => r.pass).length;
  const total = results.length;
  console.log(`\n------------------------------------------------------`);
  console.log(`  Smoke Test Result: ${passed}/${total} checks PASSED`);
  console.log(`------------------------------------------------------\n`);

  return { passed, total, allPassed: passed === total, results };
}

if (require.main === module) {
  runSmokeTests()
    .then((res) => {
      if (!res.allPassed) process.exit(1);
    })
    .catch((err) => {
      console.error('Fatal smoke test runner error:', err);
      process.exit(1);
    });
}

module.exports = { runSmokeTests, request };
