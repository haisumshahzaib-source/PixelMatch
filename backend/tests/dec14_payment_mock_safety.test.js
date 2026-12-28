// ============================================================
// PixelMatch - DEC-14 Payment Mock Safety Test
// Verifies that:
// 1. PAYMENTS_MODE=mock is strictly prohibited outside test environment (NODE_ENV !== 'test')
// 2. Production environment requires explicit PAYMENTS_MODE in config
// 3. PAYMENTS_MODE=test (Stripe test keys) is permitted in dev/prod
// 4. PAYMENTS_MODE=mock returns safe mock intent in test suites
// ============================================================

const test = require("node:test");
const assert = require("node:assert/strict");
const stripeService = require("../services/stripeService");

test("DEC-14 Payment Mock Safety Suite", async (t) => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalMode = process.env.PAYMENTS_MODE;

  t.after(() => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.PAYMENTS_MODE = originalMode;
  });

  await t.test("PAYMENTS_MODE=mock is strictly rejected in development", async () => {
    process.env.NODE_ENV = "development";
    process.env.PAYMENTS_MODE = "mock";

    await assert.rejects(
      async () => {
        await stripeService.createPaymentIntent({
          amount: 5000,
          currency: "usd",
          orderId: "test_order_123",
        });
      },
      /strictly prohibited outside automated test suites/i,
      "Must throw when mock is attempted in development"
    );
  });

  await t.test("PAYMENTS_MODE=mock is strictly rejected in production", async () => {
    process.env.NODE_ENV = "production";
    process.env.PAYMENTS_MODE = "mock";

    await assert.rejects(
      async () => {
        await stripeService.createPaymentIntent({
          amount: 5000,
          currency: "usd",
          orderId: "test_order_123",
        });
      },
      /strictly prohibited outside automated test suites/i,
      "Must throw when mock is attempted in production"
    );
  });

  await t.test("Production environment requires explicit PAYMENTS_MODE", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.PAYMENTS_MODE;

    assert.throws(
      () => {
        stripeService.getPaymentsMode();
      },
      /PAYMENTS_MODE must be explicitly configured in production/i,
      "Must throw when PAYMENTS_MODE is missing in production"
    );
  });

  await t.test("PAYMENTS_MODE=test is allowed in development", async () => {
    process.env.NODE_ENV = "development";
    process.env.PAYMENTS_MODE = "test";

    const mode = stripeService.getPaymentsMode();
    assert.strictEqual(mode, "test", "getPaymentsMode must allow 'test' in development");
  });

  await t.test("PAYMENTS_MODE=test is allowed in production", async () => {
    process.env.NODE_ENV = "production";
    process.env.PAYMENTS_MODE = "test";

    const mode = stripeService.getPaymentsMode();
    assert.strictEqual(mode, "test", "getPaymentsMode must allow 'test' in production");
  });

  await t.test("PAYMENTS_MODE=mock is permitted when NODE_ENV=test", async () => {
    process.env.NODE_ENV = "test";
    process.env.PAYMENTS_MODE = "mock";

    const res = await stripeService.createPaymentIntent({
      amount: 5000,
      currency: "usd",
      orderId: "test_order_123",
    });

    assert.ok(res.id.startsWith("pi_mock_"), "Mock payment intent returned in test mode");
    assert.strictEqual(res.amount, 5000);
  });
});
