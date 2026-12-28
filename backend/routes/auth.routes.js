// ============================================================
// PixelMatch - Auth Routes (Hardened)
// Registration, login, OTP, password management, refresh token.
// ============================================================

const express = require("express");
const router = express.Router();
const authController = require("../controllers/auth.controller");
const { authenticate } = require("../middleware/auth.middleware");
const { authRateLimiter: authLimiter } = require("../middleware/rate-limit.middleware");
const {
  validate,
  signupSchema,
  loginSchema,
  forgotPasswordSchema,
  verifyOTPSchema,
  resetPasswordSchema,
  changePasswordSchema,
} = require("../middleware/validate.middleware");

router.post("/send-otp", authLimiter, authController.sendOTP);
router.post("/signup", authLimiter, validate(signupSchema), authController.signup);
router.post("/register", authLimiter, validate(signupSchema), authController.signup);
router.post("/login", authLimiter, validate(loginSchema), authController.login);
router.get("/demo-login", authController.getDemoAccounts);           // dev only: which one-tap accounts exist
router.post("/demo-login", authLimiter, authController.demoLogin);     // dev only: one-tap sign-in (off in production)
router.post("/refresh-token", authLimiter, authController.refreshToken);
router.post("/logout", authenticate, authController.logout);
router.post("/change-password", authenticate, validate(changePasswordSchema), authController.changePassword);
router.post("/forgot-password", authLimiter, validate(forgotPasswordSchema), authController.forgotPasswordToken);
router.post("/verify-otp", authLimiter, validate(verifyOTPSchema), authController.verifyOTP);
router.post("/reset-password", authLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.get("/me", authenticate, authController.getCurrentUser);
router.post("/fcm-token", authenticate, authController.saveFCMToken);
router.delete("/fcm-token", authenticate, authController.removeFCMToken);

// Google OAuth
router.get("/google", authController.googleRedirect);
router.get("/google/callback", authController.googleCallback);
router.post("/oauth/exchange", authLimiter, authController.exchangeOAuthCode);
router.post("/google", authLimiter, authController.googleTokenLogin);

module.exports = router;
