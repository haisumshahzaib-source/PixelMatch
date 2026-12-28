// Startup guard: .env.example placeholders must not break local setups.
const test = require("node:test");
const assert = require("node:assert");
const { applyDevEnvGuard, isPlaceholder } = require("../config/dev-env-guard");

const quiet = { warn() {} };

test("recognises .env.example placeholder values", () => {
  for (const v of ["your_cloudinary_cloud_name", "your_email@gmail.com", "sk_test_your_stripe_secret_key",
    "pk_test_your_key", "whsec_your_webhook", "your_minimum_32_characters_random_secret_key_here"]) {
    assert.ok(isPlaceholder(v), v);
  }
  for (const v of ["", "dxyz123", "real@gmail.com", "sk_test_51Abc", "pixelmatch", "http://localhost:8000"]) {
    assert.ok(!isPlaceholder(v), v);
  }
});

test("development: placeholder integration keys are treated as unset, real ones kept", () => {
  const env = {
    NODE_ENV: "development",
    CLOUDINARY_CLOUD_NAME: "your_cloudinary_cloud_name",
    SMTP_USER: "your_email@gmail.com",
    STRIPE_SECRET_KEY: "sk_test_your_stripe_secret_key",
    GROQ_API_KEY: "gsk_real",
    JWT_SECRET: "your_minimum_32_characters_random_secret_key_here",
  };
  const cleared = applyDevEnvGuard(env, quiet);
  assert.deepStrictEqual(cleared.sort(), ["CLOUDINARY_CLOUD_NAME", "SMTP_USER", "STRIPE_SECRET_KEY"]);
  assert.strictEqual(env.CLOUDINARY_CLOUD_NAME, undefined);
  assert.strictEqual(env.GROQ_API_KEY, "gsk_real");
  // Required secrets are never removed (the server needs them to start).
  assert.strictEqual(env.JWT_SECRET, "your_minimum_32_characters_random_secret_key_here");
});

test("production: nothing is changed (validate-production-config decides)", () => {
  const env = { NODE_ENV: "production", CLOUDINARY_CLOUD_NAME: "your_cloudinary_cloud_name" };
  assert.deepStrictEqual(applyDevEnvGuard(env, quiet), []);
  assert.strictEqual(env.CLOUDINARY_CLOUD_NAME, "your_cloudinary_cloud_name");
});
