function validateProductionConfig(env = process.env) {
  if (env.NODE_ENV !== "production") return;

  const fypDemo = env.PIXELMATCH_PROFILE === "fyp-demo";
  const required = [
    ["MONGODB_URI", env.MONGODB_URI],
    ["JWT_ACCESS_SECRET or JWT_SECRET", env.JWT_ACCESS_SECRET || env.JWT_SECRET],
    ["JWT_REFRESH_SECRET or REFRESH_TOKEN_SECRET", env.JWT_REFRESH_SECRET || env.REFRESH_TOKEN_SECRET],
    ["FRONTEND_URL", env.FRONTEND_URL],
    ["CORS_ORIGINS", env.CORS_ORIGINS],
    ...((fypDemo && env.AI_SERVICE_ENABLED === "false") ? [] : [["AI_SERVICE_URL", env.AI_SERVICE_URL]]),
    ["GOOGLE_CLIENT_ID", env.GOOGLE_CLIENT_ID],
    ["GOOGLE_CLIENT_SECRET", env.GOOGLE_CLIENT_SECRET],
    ["GOOGLE_CALLBACK_URL", env.GOOGLE_CALLBACK_URL],
    ...(fypDemo ? [] : [
      ["STRIPE_SECRET_KEY", env.STRIPE_SECRET_KEY],
      ["STRIPE_WEBHOOK_SECRET", env.STRIPE_WEBHOOK_SECRET],
      ["STRIPE_PUBLISHABLE_KEY", env.STRIPE_PUBLISHABLE_KEY],
    ]),
    ["FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH", env.FIREBASE_SERVICE_ACCOUNT_JSON || env.FIREBASE_SERVICE_ACCOUNT_PATH || env.GOOGLE_APPLICATION_CREDENTIALS],
    ...(env.BREVO_API_KEY?.trim() && env.BREVO_SENDER_EMAIL?.trim() ? [] : [
      ["SMTP_HOST", env.SMTP_HOST],
      ["SMTP_USER", env.SMTP_USER],
      ["SMTP_PASS", env.SMTP_PASS],
    ]),
    ["CLOUDINARY_CLOUD_NAME", env.CLOUDINARY_CLOUD_NAME],
    ["CLOUDINARY_API_KEY", env.CLOUDINARY_API_KEY],
    ["CLOUDINARY_API_SECRET", env.CLOUDINARY_API_SECRET],
  ];
  const missing = required.filter(([, value]) => !String(value || "").trim()).map(([name]) => name);
  const weakSecrets = [env.JWT_ACCESS_SECRET || env.JWT_SECRET, env.JWT_REFRESH_SECRET || env.REFRESH_TOKEN_SECRET]
    .filter((value) => !value || String(value).length < 32);
  const errors = [];
  if (missing.length) errors.push(`missing: ${missing.join(", ")}`);
  if (weakSecrets.length) errors.push("JWT secrets must each be at least 32 characters");
  if (fypDemo) {
    if (env.PAYMENTS_MODE !== "demo") errors.push("FYP demo requires PAYMENTS_MODE=demo");
    if (env.STRIPE_SECRET_KEY || env.STRIPE_WEBHOOK_SECRET || env.STRIPE_PUBLISHABLE_KEY) errors.push("Remove Stripe credentials from FYP demo");
  } else if (String(env.PAYMENTS_MODE || "live").toLowerCase() !== "live") errors.push("PAYMENTS_MODE must be live");
  if (env.FRONTEND_URL && !/^https:\/\//i.test(env.FRONTEND_URL)) errors.push("FRONTEND_URL must use https://");
  if (env.GOOGLE_CALLBACK_URL && !/^https:\/\//i.test(env.GOOGLE_CALLBACK_URL)) errors.push("GOOGLE_CALLBACK_URL must use https://");
  if (env.AI_SERVICE_URL && !/^(https?:\/\/|[a-z0-9.-]+(?::\d+)?$)/i.test(env.AI_SERVICE_URL)) errors.push("AI_SERVICE_URL must be a valid URL or hostname");
  if (errors.length) {
    throw new Error(`Production configuration invalid — ${errors.join("; ")}`);
  }
}

module.exports = { validateProductionConfig };
