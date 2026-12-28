// Phase 1: Role separation and authentication test suite
const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const authController = require("../controllers/auth.controller");
const adminController = require("../controllers/admin.controller");
const { authenticate, isAdmin } = require("../middleware/auth.middleware");

const JWT_SECRET = process.env.JWT_SECRET || "pixelmatch_jwt_super_secret_key_2026";

const mockRes = () => {
  let statusCode = 200;
  let body = null;
  const res = {
    status(code) { statusCode = code; return this; },
    json(data) { body = data; return this; },
    cookie() { return this; },
    getStatus() { return statusCode; },
    getBody() { return body; }
  };
  return res;
};

test("Phase 1: Public registration with role='admin' must be rejected with 403", async () => {
  const req = {
    body: {
      firstName: "Hacker",
      lastName: "Admin",
      email: "hacker_admin@test.com",
      password: "Password123!",
      confirmPassword: "Password123!",
      role: "admin"
    },
    app: { get: () => null }
  };
  const res = mockRes();
  await authController.register(req, res);
  assert.strictEqual(res.getStatus(), 403, "Public registration with role='admin' must return 403 Forbidden");
  assert.match(res.getBody().message, /cannot be registered publicly|admin/i);
});

test("Phase 1: Admin API endpoints reject client tokens with 403", async () => {
  const req = {
    headers: { authorization: `Bearer ${jwt.sign({ id: new mongoose.Types.ObjectId(), role: "client" }, JWT_SECRET)}` },
    user: { role: "client" }
  };
  const res = mockRes();
  let nextCalled = false;
  isAdmin(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false, "Admin middleware must not call next() for client");
  assert.strictEqual(res.getStatus(), 403, "Client token must receive 403 Forbidden on admin endpoint");
});

test("Phase 1: Admin API endpoints reject photographer tokens with 403", async () => {
  const req = {
    headers: { authorization: `Bearer ${jwt.sign({ id: new mongoose.Types.ObjectId(), role: "photographer" }, JWT_SECRET)}` },
    user: { role: "photographer" }
  };
  const res = mockRes();
  let nextCalled = false;
  isAdmin(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false, "Admin middleware must not call next() for photographer");
  assert.strictEqual(res.getStatus(), 403, "Photographer token must receive 403 Forbidden on admin endpoint");
});

test("Phase 1: Admin API endpoints allow admin tokens", async () => {
  const req = {
    user: { role: "admin" }
  };
  const res = mockRes();
  let nextCalled = false;
  isAdmin(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true, "Admin middleware must call next() for admin role");
});

test("Phase 1: Unauthenticated request to protected endpoint returns 401", async () => {
  const req = { headers: {} };
  const res = mockRes();
  let nextCalled = false;
  await authenticate(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false);
  assert.strictEqual(res.getStatus(), 401);
});
