// ============================================================
// PixelMatch - Delivery photo classifier: request shape, reply parsing,
// and failover between providers. Uses a fake fetch; no network or DB.
// ============================================================

const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert");

const realFetch = global.fetch;
const calls = [];
// host+model -> handler(body) returning { status, json?, text?, headers? }
let routes;

const respond = ({ status = 200, json, text, headers = {} }) => {
  const bodyText = text ?? JSON.stringify(json ?? {});
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: async () => bodyText,
    json: async () => JSON.parse(bodyText),
  };
};
const answer = (content, finish_reason = "stop") => ({ json: { choices: [{ message: { content }, finish_reason }] } });
const ok = (subjects = "solo", framing = "half", confidence = 0.9) =>
  answer(JSON.stringify({ subjects, framing, confidence }));

const FALLBACK_ENV = /^PHOTO_CLASSIFIER_FALLBACK_|^GROQ_/;
const clearEnv = () => {
  for (const key of Object.keys(process.env)) if (FALLBACK_ENV.test(key)) delete process.env[key];
};

describe("Photo classifier", () => {
  let classifier;

  before(() => {
    global.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, body, auth: init.headers.Authorization });
      const key = `${new URL(url).hostname} ${body.model}`;
      const handler = routes[key];
      if (!handler) throw new Error(`unexpected call ${key}`);
      return respond(await handler(body));
    };
    classifier = require("../services/photoClassifier");
  });

  beforeEach(() => {
    clearEnv();
    process.env.GROQ_API_KEY = "primary-key";
    calls.length = 0;
    routes = { "api.groq.com qwen/qwen3.8-27b": () => ok() };
    classifier.resetProviderState();
  });

  afterEach(() => clearEnv());

  after(() => {
    global.fetch = realFetch;
  });

  // ---------------- request & reply ----------------
  it("turns off model reasoning so the JSON answer fits in the output budget", async () => {
    await classifier.classifyPhoto("https://res.cloudinary.com/x/image/upload/a.jpg");
    const { url, body, auth } = calls[0];
    assert.strictEqual(url, "https://api.groq.com/openai/v1/chat/completions");
    assert.strictEqual(auth, "Bearer primary-key");
    assert.strictEqual(body.reasoning_effort, "none");
    assert.strictEqual(body.reasoning_format, "hidden");
    assert.strictEqual(body.max_completion_tokens, 200);
    assert.deepStrictEqual(body.response_format, { type: "json_object" });
    assert.strictEqual(body.messages[0].content[1].image_url.url, "https://res.cloudinary.com/x/image/upload/a.jpg");
  });

  it("omits reasoning parameters when GROQ_VISION_REASONING_EFFORT is empty", async () => {
    process.env.GROQ_VISION_REASONING_EFFORT = "";
    await classifier.classifyPhoto("https://x/a.jpg");
    assert.ok(!("reasoning_effort" in calls[0].body));
    assert.ok(!("reasoning_format" in calls[0].body));
  });

  it("tells the model that thigh-up and knee-up shots are half body, and only head-to-feet is full", async () => {
    await classifier.classifyPhoto("https://x/a.jpg");
    const prompt = calls[0].body.messages[0].content[0].text;
    assert.match(prompt, /"half" for any closer framing:.*thigh-up, knee-up/);
    assert.match(prompt, /"full" only if the subjects are shown head to feet/);
    assert.doesNotMatch(prompt, /knees[^\n]*use "other"/);
  });

  it("parses plain JSON and answers wrapped in <think> tags, and reports which provider answered", async () => {
    routes["api.groq.com qwen/qwen3.8-27b"] = () =>
      answer('<think>Two people {not json}</think>\nHere: {"subjects":"couple","framing":"full","confidence":"0.8"}');
    const result = await classifier.classifyPhoto("https://x/a.jpg");
    assert.deepStrictEqual(
      { subjects: result.subjects, framing: result.framing, confidence: result.confidence },
      { subjects: "couple", framing: "full", confidence: 0.8 }
    );
    assert.match(result.provider, /^primary \(api\.groq\.com qwen\/qwen3\.8-27b\)$/);
  });

  it("reports a cut-off reply as a retryable error", async () => {
    routes["api.groq.com qwen/qwen3.8-27b"] = () => answer("<think>The subject appears", "length");
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => {
      assert.match(err.message, /cut off/);
      assert.strictEqual(err.retryable, true);
      return true;
    });
  });

  it("with one provider: 401/403/404 are fatal, 400 is not retried, 429 asks to wait", async () => {
    for (const status of [401, 403, 404]) {
      classifier.resetProviderState();
      routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status, json: { error: { message: "nope" } } });
      await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.fatal === true && err.retryable === false);
    }
    classifier.resetProviderState();
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status: 400, json: { error: { message: "bad image" } } });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryable === false && !err.fatal);

    classifier.resetProviderState();
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status: 429, headers: { "retry-after": "3" }, json: { error: { message: "slow down" } } });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryAfterMs >= 2000 && err.retryAfterMs <= 3000);
  });

  it("reads the wait from Groq's message when there is no retry-after header", async () => {
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({
      status: 429,
      json: { error: { message: "Rate limit reached on tokens per day (TPD). Please try again in 1h2m3.5s." } },
    });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryAfterMs > 3_700_000 && err.retryAfterMs <= 3_723_500);
  });

  it("reads sub-second waits ('try again in 860ms') as milliseconds, not minutes", async () => {
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status: 429, json: { error: { message: "Rate limit reached. Please try again in 860ms." } } });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryAfterMs >= 1000 && err.retryAfterMs <= 1000);
    classifier.resetProviderState();
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status: 429, json: { error: { message: "Please try again in 2m30.5s." } } });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryAfterMs > 149_000 && err.retryAfterMs <= 150_500);
  });

  it("keeps provider error text out of the error message (it is logged, not stored)", async () => {
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status: 400, json: { error: { message: "org_secretish details here" } } });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => {
      assert.doesNotMatch(err.message, /org_secretish/);
      assert.match(err.detail, /org_secretish/);
      return true;
    });
  });

  // ---------------- failover ----------------
  const withFallbacks = () => {
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_API_KEY = "groq-key-2";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_MODEL = "qwen/qwen3.6-27b";
    process.env.PHOTO_CLASSIFIER_FALLBACK_2_API_KEY = "router-key";
    process.env.PHOTO_CLASSIFIER_FALLBACK_2_MODEL = "some/vision-model";
    process.env.PHOTO_CLASSIFIER_FALLBACK_2_BASE_URL = "https://openrouter.ai/api/v1/";
    routes["api.groq.com qwen/qwen3.6-27b"] = () => ok("couple", "half");
    routes["openrouter.ai some/vision-model"] = () => ok("couple", "full");
  };
  const rateLimited = (seconds) => () => ({ status: 429, headers: { "retry-after": String(seconds) }, json: { error: { message: "limit" } } });

  it("reads fallbacks in order, with Groq defaults only for Groq endpoints", async () => {
    withFallbacks();
    process.env.PHOTO_CLASSIFIER_FALLBACK_4_API_KEY = "gap-ok";
    process.env.PHOTO_CLASSIFIER_FALLBACK_4_MODEL = "m4";
    process.env.PHOTO_CLASSIFIER_FALLBACK_5_API_KEY = "no-model-ignored";
    const status = classifier.providerStatus();
    assert.deepStrictEqual(status.map((s) => s.id), ["primary", "fallback1", "fallback2", "fallback4"]);
    assert.ok(status.every((s) => s.available));
    assert.strictEqual(classifier.providerCount(), 4);
  });

  it("switches to the next provider for the same photo when the primary is rate-limited", async () => {
    withFallbacks();
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(300);
    const result = await classifier.classifyPhoto("https://x/a.jpg");
    assert.strictEqual(result.subjects, "couple");
    assert.match(result.provider, /^fallback1 /);
    assert.deepStrictEqual(calls.map((c) => c.body.model), ["qwen/qwen3.8-27b", "qwen/qwen3.6-27b"]);
    assert.strictEqual(calls[1].auth, "Bearer groq-key-2");

    // The held primary is skipped for later photos instead of being called again.
    calls.length = 0;
    await classifier.classifyPhoto("https://x/b.jpg");
    assert.deepStrictEqual(calls.map((c) => c.body.model), ["qwen/qwen3.6-27b"]);
    const primary = classifier.providerStatus()[0];
    assert.strictEqual(primary.available, false);
    assert.strictEqual(primary.hold.kind, "rate_limit");
  });

  it("goes back to the primary once its hold expires", async () => {
    withFallbacks();
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(1);
    await classifier.classifyPhoto("https://x/a.jpg");
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ok();
    await new Promise((r) => setTimeout(r, 1100));
    calls.length = 0;
    const result = await classifier.classifyPhoto("https://x/b.jpg");
    assert.match(result.provider, /^primary /);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(classifier.providerStatus()[0].available, true);
  });

  it("sends non-Groq providers standard parameters (no Groq reasoning fields, max_tokens)", async () => {
    withFallbacks();
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(300);
    routes["api.groq.com qwen/qwen3.6-27b"] = rateLimited(300);
    const result = await classifier.classifyPhoto("https://x/a.jpg");
    assert.match(result.provider, /^fallback2 \(openrouter\.ai some\/vision-model\)/);
    const body = calls[2].body;
    assert.strictEqual(calls[2].url, "https://openrouter.ai/api/v1/chat/completions");
    assert.strictEqual(body.max_tokens, 200);
    assert.ok(!("max_completion_tokens" in body));
    assert.ok(!("reasoning_effort" in body));
    assert.ok(!("reasoning_format" in body));
    assert.deepStrictEqual(body.response_format, { type: "json_object" });
  });

  it("skips a provider with a bad key or no credit (401/402) and keeps working on the others", async () => {
    withFallbacks();
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status: 401, json: { error: { message: "invalid key" } } });
    routes["api.groq.com qwen/qwen3.6-27b"] = () => ({ status: 402, json: { error: { message: "no credit" } } });
    const result = await classifier.classifyPhoto("https://x/a.jpg");
    assert.match(result.provider, /^fallback2 /);
    const kinds = classifier.providerStatus().map((s) => s.hold?.kind ?? null);
    assert.deepStrictEqual(kinds, ["fatal", "fatal", null]);
  });

  it("fails over on outages (5xx, network errors) and invalid replies", async () => {
    withFallbacks();
    routes["api.groq.com qwen/qwen3.8-27b"] = () => ({ status: 503, text: "down" });
    routes["api.groq.com qwen/qwen3.6-27b"] = () => answer("I think it is a couple");
    const result = await classifier.classifyPhoto("https://x/a.jpg");
    assert.match(result.provider, /^fallback2 /);

    classifier.resetProviderState();
    routes["api.groq.com qwen/qwen3.8-27b"] = () => { throw new TypeError("fetch failed"); };
    routes["api.groq.com qwen/qwen3.6-27b"] = () => ok("couple", "half");
    const second = await classifier.classifyPhoto("https://x/b.jpg");
    assert.match(second.provider, /^fallback1 /);
  });

  it("when every provider is rate-limited, asks the caller to wait until the first one frees up", async () => {
    withFallbacks();
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(600);
    routes["api.groq.com qwen/qwen3.6-27b"] = rateLimited(120);
    routes["openrouter.ai some/vision-model"] = rateLimited(900);
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => {
      assert.ok(err.retryAfterMs > 110_000 && err.retryAfterMs <= 120_000, `got ${err.retryAfterMs}`);
      assert.ok(!err.fatal);
      return true;
    });
    // While all are held, nothing is called at all.
    calls.length = 0;
    await assert.rejects(classifier.classifyPhoto("https://x/b.jpg"), (err) => err.retryAfterMs > 100_000);
    assert.strictEqual(calls.length, 0);
  });

  it("waits for a briefly rate-limited provider instead of failing the photo when a fallback rejects it", async () => {
    withFallbacks();
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(5);
    routes["api.groq.com qwen/qwen3.6-27b"] = () => ({ status: 400, json: { error: { message: "unsupported parameter" } } });
    routes["openrouter.ai some/vision-model"] = () => ({ status: 400, json: { error: { message: "unsupported parameter" } } });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryAfterMs > 3000 && err.retryAfterMs <= 5000);

    // But a long quota wait does not hold the photo hostage: it fails and goes to Unsorted.
    classifier.resetProviderState();
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(3600);
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryable === false && err.retryAfterMs == null);
  });

  it("treats an outage on one provider plus a long quota on another as a short wait, not a failed photo", async () => {
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_API_KEY = "groq-key-2";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_MODEL = "qwen/qwen3.6-27b";
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(7200);
    routes["api.groq.com qwen/qwen3.6-27b"] = () => ({ status: 503, text: "down" });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.retryAfterMs > 10_000 && err.retryAfterMs <= 15_000);
  });

  it("only inlines photos from our own Cloudinary account, and image errors fail over instead of escaping", async () => {
    process.env.CLOUDINARY_CLOUD_NAME = "ourcloud";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_API_KEY = "gem-key";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_MODEL = "gem/vision";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_BASE_URL = "https://gem.example/v1";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_INLINE_IMAGES = "true";
    process.env.PHOTO_CLASSIFIER_FALLBACK_2_API_KEY = "router-key";
    process.env.PHOTO_CLASSIFIER_FALLBACK_2_MODEL = "some/vision-model";
    process.env.PHOTO_CLASSIFIER_FALLBACK_2_BASE_URL = "https://openrouter.ai/api/v1";
    routes["api.groq.com qwen/qwen3.8-27b"] = rateLimited(3600);
    routes["gem.example gem/vision"] = () => ok("couple", "full");
    routes["openrouter.ai some/vision-model"] = () => ok("solo", "full");
    try {
      // Another Cloudinary account's photo is passed by URL, never downloaded by us.
      const other = await classifier.classifyPhoto("https://res.cloudinary.com/attacker/image/upload/huge.jpg");
      assert.match(other.provider, /^fallback1 /);
      assert.strictEqual(calls.at(-1).body.messages[0].content[1].image_url.url, "https://res.cloudinary.com/attacker/image/upload/huge.jpg");

      // Our own photo: the download fails with a network error -> that provider is skipped, the next one answers.
      const result = await classifier.classifyPhoto("https://res.cloudinary.com/ourcloud/image/upload/a.jpg");
      assert.match(result.provider, /^fallback2 /);
      assert.strictEqual(classifier.providerStatus()[1].hold.kind, "error");
    } finally {
      delete process.env.CLOUDINARY_CLOUD_NAME;
    }
  });

  it("ignores a fallback whose base URL is not https", async () => {
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_API_KEY = "k";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_MODEL = "m";
    process.env.PHOTO_CLASSIFIER_FALLBACK_1_BASE_URL = "http://plain.example/v1";
    assert.deepStrictEqual(classifier.providerStatus().map((s) => s.id), ["primary"]);
  });

  it("is fatal only when every provider rejects its key or model", async () => {
    withFallbacks();
    for (const key of Object.keys(routes)) routes[key] = () => ({ status: 403, json: { error: { message: "forbidden" } } });
    await assert.rejects(classifier.classifyPhoto("https://x/a.jpg"), (err) => err.fatal === true);
  });

  it("works with fallbacks only (no Groq primary)", async () => {
    delete process.env.GROQ_API_KEY;
    assert.strictEqual(classifier.isConfigured(), false);
    withFallbacks();
    assert.strictEqual(classifier.isConfigured(), true);
    const result = await classifier.classifyPhoto("https://x/a.jpg");
    assert.match(result.provider, /^fallback1 /);
  });
});
