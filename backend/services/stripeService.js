// ============================================================
// PixelMatch - Stripe Payment Gateway Service
// Secret key resides ONLY on the backend.
// ============================================================

const Stripe = require("stripe");

let stripeClient = null;

function getPaymentsMode() {
    if (process.env.NODE_ENV === "production" && !process.env.PAYMENTS_MODE) {
        throw new Error("PAYMENTS_MODE must be explicitly configured in production environment (e.g. 'live' or 'test').");
    }

    const mode = String(process.env.PAYMENTS_MODE || (process.env.NODE_ENV === "test" ? "mock" : "test")).toLowerCase();
    if (!new Set(["live", "test", "demo", "mock"]).has(mode)) {
        throw new Error("PAYMENTS_MODE must be one of live, test, demo, or mock.");
    }
    const fypDemo = process.env.PIXELMATCH_PROFILE === "fyp-demo";
    if (fypDemo && mode !== "demo") throw new Error("FYP demo requires simulated payments.");
    if (mode === "demo" && process.env.NODE_ENV === "production" && !fypDemo) {
        throw new Error("PAYMENTS_MODE=demo is not allowed in production; use live (or test with Stripe test keys).");
    }
    // DEC-14: Reject ONLY mock outside tests
    if (process.env.NODE_ENV !== "test" && mode === "mock") {
        throw new Error("PAYMENTS_MODE=mock is strictly prohibited outside automated test suites (NODE_ENV must be 'test').");
    }
    return mode;
}

function getStripe() {
    if (process.env.PIXELMATCH_PROFILE === "fyp-demo") throw new Error("Stripe disabled for FYP demo.");
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
        throw new Error("STRIPE_SECRET_KEY is not configured in backend environment (.env).");
    }
    if (!stripeClient) {
        stripeClient = new Stripe(secretKey, {
            apiVersion: "2023-10-16",
        });
    }
    return stripeClient;
}

/**
 * Creates a Stripe PaymentIntent for the client.
 * 
 * @param {Object} params
 * @param {number} params.amount - Amount in standard currency units (e.g. 50.00 USD)
 * @param {string} [params.currency='usd'] - Three-letter ISO currency code
 * @param {string} params.orderId - Internal Payment/Order MongoDB ID
 * @param {Object} [params.metadata] - Key-value metadata
 * @param {string} [params.customerEmail] - Receipt email
 * @returns {Promise<Object>} PaymentIntent with client_secret
 */
// Stripe expects amounts in the smallest unit (paisa for PKR, cents for USD),
// except zero-decimal currencies, which use whole units.
const ZERO_DECIMAL_CURRENCIES = ["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf"];
function toUnitAmount(amount, currency) {
    const c = String(currency || "").toLowerCase();
    return ZERO_DECIMAL_CURRENCIES.includes(c) ? Math.round(Number(amount)) : Math.round(Number(amount) * 100);
}

async function createPaymentIntent({ amount, currency = "pkr", orderId, metadata = {}, customerEmail }) {
    const mode = getPaymentsMode();

    const normalizedCurrency = (currency || "pkr").toLowerCase();
    const unitAmount = toUnitAmount(amount, normalizedCurrency);

    if (unitAmount <= 0) {
        throw new Error("Payment amount must be greater than zero.");
    }

    if (mode === "demo") {
        const id = `pi_demo_${orderId || Date.now()}`;
        return {
            id,
            clientSecret: `${id}_secret_${require("crypto").randomBytes(12).toString("hex")}`,
            amount: unitAmount,
            currency: normalizedCurrency,
            status: "requires_payment_method",
        };
    }

    if (mode === "mock") {
        return {
            id: `pi_mock_${orderId || Date.now()}`,
            clientSecret: `pi_mock_secret_${orderId || Date.now()}`,
            amount,
            currency: normalizedCurrency,
            status: "requires_payment_method",
        };
    }

    const paymentIntent = await getStripe().paymentIntents.create({
        amount: unitAmount,
        currency: normalizedCurrency,
        receipt_email: customerEmail || undefined,
        metadata: {
            orderId: String(orderId),
            ...metadata,
        },
        automatic_payment_methods: {
            enabled: true,
        },
    });

    return {
        id: paymentIntent.id,
        clientSecret: paymentIntent.client_secret,
        amount: paymentIntent.amount,
        currency: paymentIntent.currency,
        status: paymentIntent.status,
    };
}

/**
 * Verify Stripe webhook signature and construct event using raw body buffer.
 * 
 * @param {Buffer|string} rawBody - Raw unparsed HTTP request body
 * @param {string} signature - Value of 'stripe-signature' header
 * @returns {Stripe.Event} Verified Stripe Event
 */
function constructWebhookEvent(rawBody, signature) {
    const stripe = getStripe();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret) {
        throw new Error("STRIPE_WEBHOOK_SECRET is not configured in backend environment (.env).");
    }

    return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
}

/**
 * Retrieve a PaymentIntent from Stripe.
 */
const isDemoIntent = (id) => String(id || "").startsWith("pi_demo_");

async function retrievePaymentIntent(paymentIntentId) {
    if (isDemoIntent(paymentIntentId)) return { id: paymentIntentId, status: "requires_payment_method" };
    const stripe = getStripe();
    return stripe.paymentIntents.retrieve(paymentIntentId);
}

/**
 * Refund a PaymentIntent (escrow refund)
 */
async function createRefund({ paymentIntentId, amount, reason = "requested_by_customer" }) {
    if (isDemoIntent(paymentIntentId)) {
        return { id: `re_demo_${Date.now()}`, status: "succeeded", payment_intent: paymentIntentId, amount };
    }
    const stripe = getStripe();
    const params = { payment_intent: paymentIntentId, reason };
    if (amount) {
        params.amount = Math.round(amount * 100);
    }
    return stripe.refunds.create(params);
}

module.exports = {
    toUnitAmount,
    isDemoIntent,
    getPaymentsMode,
    getStripe,
    createPaymentIntent,
    constructWebhookEvent,
    retrievePaymentIntent,
    createRefund,
};
