// Regression test for D-05: root /health and database log accuracy
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const express = require("express");

test("D-05: Root /health must return 200 with live status", async () => {
  // Test directly against the live backend server running at 127.0.0.1:5000 if available,
  // or via express handler verification.
  const res = await fetch("http://127.0.0.1:5000/health");
  assert.strictEqual(res.status, 200, "Root /health must return status 200");
  const data = await res.json();
  assert.strictEqual(data.success, true);
  assert.match(data.message, /healthy/i);
});

test("D-05: /api/v1/health and /api/health must also return 200", async () => {
  const resV1 = await fetch("http://127.0.0.1:5000/api/v1/health");
  assert.strictEqual(resV1.status, 200);

  const resApi = await fetch("http://127.0.0.1:5000/api/health");
  assert.strictEqual(resApi.status, 200);
});
