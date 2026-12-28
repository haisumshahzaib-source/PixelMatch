// ============================================================
// PixelMatch - Request Validation & NoSQL Injection Defense
// Uses Zod for schema validation & rejects MongoDB operator injection.
// ============================================================

const { z } = require("zod");
const ApiResponse = require("../utils/api-response");
const { ROLES } = require("../utils/constants");
const { PHOTO_CATEGORIES } = require("../utils/deliverySort");

/**
 * Deep inspection to detect and reject MongoDB operator injection ($gt, $ne, etc.)
 */
const detectNoSQLInjection = (data) => {
  if (!data || typeof data !== "object") return false;

  for (const key of Object.keys(data)) {
    if (key.startsWith("$") || key.includes(".")) {
      return true;
    }
    if (typeof data[key] === "object" && data[key] !== null) {
      if (detectNoSQLInjection(data[key])) {
        return true;
      }
    }
  }
  return false;
};

/**
 * Middleware that scans body, params, and query for NoSQL injection operators ($ne, $gt, etc.)
 */
const sanitizeNoSQL = (req, res, next) => {
  if (detectNoSQLInjection(req.body) || detectNoSQLInjection(req.query) || detectNoSQLInjection(req.params)) {
    return res.status(400).json(
      ApiResponse.error("Invalid request parameters: query operators are not permitted.", 400)
    );
  }
  next();
};

/**
 * Generic Zod schema validation middleware factory
 */
const validate = (schema) => (req, res, next) => {
  try {
    const parsed = schema.parse(req.body);
    req.body = parsed;
    next();
  } catch (error) {
    if (error instanceof z.ZodError || error.name === "ZodError" || error.issues || error.errors) {
      const issues = error.errors || error.issues || [];
      const messages = issues.map((e) => `${(e.path && e.path.length) ? e.path.join(".") : "field"}: ${e.message}`).join(", ");
      return res.status(400).json({
        success: false,
        message: `Validation failed: ${messages || error.message}`,
        errors: issues,
      });
    }
    next(error);
  }
};

// ── Validation Schemas ──────────────────────────────────────────

const signupSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(60).optional(),
  lastName: z.string().trim().max(60).optional(),
  fullName: z.string().trim().max(120).optional(),
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  confirmPassword: z.string().optional(),
  role: z.enum([ROLES.CLIENT, ROLES.PHOTOGRAPHER, "client", "photographer"], {
    errorMap: () => ({ message: "Role must be 'client' or 'photographer'" }),
  }),
  phone: z.string().trim().optional(),
  otp: z.string().trim().optional(),
}).passthrough(); // Handled by controller logic, but rejects injections

const loginSchema = z.object({
  email: z.string().trim().optional(),
  emailOrUsername: z.string().trim().optional(),
  username: z.string().trim().optional(),
  password: z.string().min(1, "Password is required"),
}).refine((data) => data.email || data.emailOrUsername || data.username, {
  message: "Email or username is required",
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
});

const verifyOTPSchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  otp: z.string().trim().length(6, "OTP must be a 6-digit code"),
  purpose: z.string().optional(),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email("Valid email address is required"),
  otp: z.string().trim().min(4, "OTP code is required"),
  password: z.string().min(8, "Password must be at least 8 characters long"),
  confirmPassword: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(8, "New password must be at least 8 characters long"),
  confirmPassword: z.string().optional(),
});

/**
 * Strict whitelist schema for user profile updates.
 * Disallows mass assignment of role, balance, isSuspended, isEmailVerified, etc.
 */
const updateProfileSchema = z.object({
  firstName: z.string().trim().max(60).optional(),
  lastName: z.string().trim().max(60).optional(),
  fullName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.any().optional(),
}).strict("Field cannot be modified via profile update.");

const createPaymentSchema = z.object({
  bookingId: z.string().optional(),
  amount: z.number().positive("Amount must be greater than zero").optional(),
  currency: z.string().max(10).optional(),
  notes: z.string().max(300).optional(),
  metadata: z.record(z.any()).optional(),
  installment: z.boolean().optional(),
});

const albumOrderSchema = z.object({
  photos: z
    .array(
      z.object({
        photoId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid photo id"),
        category: z.enum(PHOTO_CATEGORIES),
      })
    )
    .min(1)
    .max(1000),
});

module.exports = {
  sanitizeNoSQL,
  albumOrderSchema,
  validate,
  signupSchema,
  loginSchema,
  forgotPasswordSchema,
  verifyOTPSchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
  createPaymentSchema,
};
