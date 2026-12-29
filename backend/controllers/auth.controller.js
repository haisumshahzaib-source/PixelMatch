// ============================================================
// PixelMatch - Authentication Controller (FR-1)
// Handles user registration, OTP generation/verification, login,
// password reset, and role handling (Client, Contractor, Freelancer, Admin).
// ============================================================

const User = require("../models/User");
const OAuthAuthorizationCode = require("../models/OAuthAuthorizationCode");
const OTP = require("../models/OTP");
const PhotographerProfile = require("../models/PhotographerProfile");
const { ensurePhotographerProfile } = require("../utils/ensurePhotographerProfile");
const otpGenerator = require("otp-generator");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const mailSender = require("../utils/mailSender");
const { sendEmail } = require("../services/emailService");
const otpEmailTemplate = require("../mail/templates/otpEmailTemplate");
const { notifyWelcomeOnSignup, notifyPasswordChanged } = require("../services/eventNotificationService");
const { registerFCMToken, removeFCMToken } = require("../services/pushNotificationService");
const passwordResetTemplate = require("../mail/templates/passwordResetTemplate");
const { ROLES, PHOTOGRAPHER_ROLES } = require("../utils/constants");

// ------------------------------------------------------------
// Send OTP for Registration
// ------------------------------------------------------------
exports.sendOTP = async (req, res) => {
    try {
        let { email } = req.body;

        if (!email) {
            return res.status(400).json({ success: false, message: "Email address is required." });
        }

        const cleanEmail = email.trim().toLowerCase();

        // Check if user already exists
        const existingUser = await User.findOne({ email: cleanEmail });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: "User with this email is already registered. If you already have an account, please log in and switch to photographer mode in your profile.",
            });
        }

        // Generate 6-digit cryptographically secure numeric OTP
        const otp = crypto.randomInt(100000, 999999).toString();

        // Hash OTP with bcrypt before saving (salt rounds = 10)
        const salt = await bcrypt.genSalt(10);
        const otpHash = await bcrypt.hash(otp, salt);

        // Remove any prior active OTPs for this email and purpose
        await OTP.deleteMany({ email: cleanEmail, purpose: "email_verification" });

        await OTP.create({
            email: cleanEmail,
            otpHash,
            purpose: "email_verification",
            attempts: 0,
            maxAttempts: 5,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
        });

        if (process.env.NODE_ENV !== "production") {
            console.log(`\n======================================================`);
            console.log(`[AUTH OTP GENERATED] Recipient: ${cleanEmail}`);
            console.log(`[AUTH OTP GENERATED] OTP Code:  ${otp}`);
            console.log(`[AUTH OTP GENERATED] Expiration: 10 minutes`);
            console.log(`======================================================\n`);
        }

        // Send Email via emailService using HTML template
        const emailHtml = otpEmailTemplate({
            otp,
            purpose: "Email Verification",
            expiryMinutes: 10,
        });

        try {
            await sendEmail({
                to: cleanEmail,
                subject: "PixelMatch - Email Verification Code",
                html: emailHtml,
            });
        } catch (mailErr) {
            console.error("[Auth] sendOTP mail delivery failed:", mailErr.message);
            if (process.env.NODE_ENV !== "production") {
                return res.status(200).json({
                    success: true,
                    message: "Verification code generated (email send error, see devOtp). Please check your spam folder.",
                    devOtp: otp,
                });
            }
            return res.status(500).json({
                success: false,
                message: "Failed to send verification email. Please verify your SMTP settings or try again.",

            });
        }

        return res.status(200).json({
            success: true,
            message: "Verification code sent successfully to your email. Please check your inbox and spam folder.",
            devOtp: process.env.NODE_ENV !== "production" ? otp : undefined,
        });
    } catch (error) {
        console.error("Send OTP Error:", error);
        return res.status(500).json({ success: false, message: "Failed to send OTP: " + error.message });
    }
};

// ------------------------------------------------------------
// User Signup
// ------------------------------------------------------------
exports.signup = async (req, res) => {
    try {
        let { firstName, lastName, fullName, email, password, confirmPassword, role, phone, otp } = req.body;

        // Normalize email: trim and lowercase
        if (email) {
            email = email.trim().toLowerCase();
        }

        // Parse fullName into firstName and lastName if they are not provided
        if (fullName && (!firstName || !lastName)) {
            const parts = fullName.trim().split(" ");
            firstName = parts[0] || "User";
            lastName = parts.slice(1).join(" ") || "";
        }

        // Default confirmPassword to password if not provided
        if (!confirmPassword) {
            confirmPassword = password;
        }

        // Same rule as login and password reset: spaces around a password are
        // not part of it (stored untrimmed, they made later logins fail).
        if (typeof password === "string") password = password.trim();
        if (typeof confirmPassword === "string") confirmPassword = confirmPassword.trim();

        if (!firstName || !email || !password || !confirmPassword || !role) {
            return res.status(400).json({ success: false, message: "All required fields must be provided." });
        }

        if (password.length < 8) {
            return res.status(400).json({ success: false, message: "Password must be at least 8 characters." });
        }

        if (password !== confirmPassword) {
            return res.status(400).json({ success: false, message: "Passwords do not match." });
        }

        // Validate Role: administrative accounts cannot be registered publicly
        if (role) {
            role = role.toLowerCase();
        }
        if (role === "admin" || role === ROLES.ADMIN) {
            return res.status(403).json({
                success: false,
                message: "Administrative accounts cannot be registered publicly. Administrators must be provisioned securely."
            });
        }
        const validRoles = [ROLES.CLIENT, ROLES.PHOTOGRAPHER];
        if (!validRoles.includes(role)) {
            return res.status(400).json({ success: false, message: "Invalid role specified." });
        }

        // Check if user exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ success: false, message: "User is already registered." });
        }

        if (process.env.NODE_ENV === "production" && !String(otp || "").trim()) {
            return res.status(400).json({ success: false, message: "Email verification code required." });
        }
        // Verify OTP if provided
        if (otp) {
            const recentOTP = await OTP.findOne({
                email,
                purpose: "email_verification",
                isUsed: { $ne: true },
                expiresAt: { $gt: new Date() }, // do not wait for the database to sweep expired codes
            }).sort({ _id: -1 });

            if (!recentOTP) {
                return res.status(400).json({ success: false, message: "Invalid or expired verification code." });
            }

            const cleanOtp = String(otp).trim();
            const isMatch = recentOTP.otpHash
                ? await bcrypt.compare(cleanOtp, recentOTP.otpHash)
                : (cleanOtp === recentOTP.otp);

            if (!isMatch) {
                recentOTP.attempts = (recentOTP.attempts || 0) + 1;
                await recentOTP.save();
                return res.status(400).json({ success: false, message: "Invalid verification code." });
            }

            // Delete OTP after successful use
            await OTP.deleteOne({ _id: recentOTP._id });
        }

        // Generate avatar placeholder
        const avatar = `https://api.dicebear.com/7.x/initials/png?seed=${encodeURIComponent(firstName + " " + lastName)}`;

        // Create User (password will be hashed exactly once by userSchema.pre('save'))
        const user = await User.create({
            firstName,
            lastName,
            email,
            password,
            role,
            phone: phone || "",
            avatar,
            activeRole: role === ROLES.PHOTOGRAPHER ? PHOTOGRAPHER_ROLES.CONTRACTOR : null,
            isEmailVerified: true,
        });

        // If user is a Photographer, create PhotographerProfile
        if (role === ROLES.PHOTOGRAPHER) {
            const profile = await PhotographerProfile.create({
                user: user._id,
                // Start empty: the photographer fills these in through the
                // "Complete your profile" guide. Pre-filling fake values made
                // brand-new profiles look finished when they were not.
                // verificationStatus defaults to PENDING (model default) — FR-13
                // requires Admin approval before a photographer is searchable/bookable.
                location: { city: "", country: "Pakistan" },
                currentRole: PHOTOGRAPHER_ROLES.BOTH, // dual-role: contractor and freelancer
            });
            user.photographerProfile = profile._id;
            await user.save();
            // Open home feeds refresh on their own: the profile's save hook
            // broadcasts a "feed:update" (ids only — the old broadcast sent
            // this person's email and phone to every connected app).
        }

        // Trigger welcome notification + welcome email
        notifyWelcomeOnSignup(user).catch((e) => console.warn("[Signup] Welcome notice error:", e.message));

        // Don't clear user.password here: the user is saved again below (refresh
        // token), which would wipe the stored password and make every email
        // sign-up unable to log in. User#toJSON already hides it in the response.

        // Auto-login after registration
        const jwtSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
        if (!jwtSecret || jwtSecret.length < 32) {
            throw new Error("Server configuration error: JWT_SECRET must be at least 32 characters long.");
        }
        const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.REFRESH_TOKEN_SECRET || jwtSecret;

        const payload = {
            id: user._id,
            userId: user._id,
            email: user.email,
            role: user.role,
        };
        const accessToken = jwt.sign(payload, jwtSecret, {
            expiresIn: process.env.JWT_EXPIRES_IN || "15m",
        });
        const refreshToken = jwt.sign(payload, refreshSecret, {
            expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
            jwtid: crypto.randomUUID(),
        });

        user.refreshToken = refreshToken;
        await user.save();

        return res.status(201).json({
            success: true,
            message: "User registered successfully.",
            data: user,
            tokens: { accessToken, refreshToken },
        });
    } catch (error) {
        console.error("Signup Error:", error);
        return res.status(500).json({ success: false, message: "Registration failed. " + error.message });
    }
};

exports.register = exports.signup;

// ------------------------------------------------------------
// User Login (Hardened with Account Lockout & Backdoor Removal)
// ------------------------------------------------------------
// ------------------------------------------------------------
// Issue access + refresh tokens for an authenticated user (shared by the
// password login and the development-only demo login).
// ------------------------------------------------------------
async function sendLoginSession(res, user) {
    // Accounts in photographer mode need a profile; repair old accounts that lost theirs.
    await ensurePhotographerProfile(user).catch((e) => console.warn("[profile] repair failed:", e.message));

    // Reset failed login counters upon successful authentication
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastLogin = new Date();

    const jwtSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
    if (!jwtSecret || jwtSecret.length < 32) {
        throw new Error("Server configuration error: JWT_SECRET must be at least 32 characters long.");
    }
    const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.REFRESH_TOKEN_SECRET || jwtSecret;

    const payload = {
        id: user._id,
        userId: user._id,
        email: user.email,
        role: user.role,
    };

    const accessToken = jwt.sign(payload, jwtSecret, {
        expiresIn: process.env.JWT_EXPIRES_IN || "15m",
    });

    const refreshToken = jwt.sign(payload, refreshSecret, {
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
        jwtid: crypto.randomUUID(),
    });

    // Store active refresh token on user for revocation and rotation
    user.refreshToken = refreshToken;
    await user.save();

    user.password = undefined;

    const cookieOptions = {
        expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
    };

    return res.cookie("token", accessToken, cookieOptions).status(200).json({
        success: true,
        token: accessToken,
        tokens: {
            accessToken,
            refreshToken,
        },
        user,
        message: "Login successful.",
    });
}

// ------------------------------------------------------------
// Demo login (development only)
// One-tap sign-in to the standing demo client / photographer accounts
// configured in backend/.env (DEMO_CLIENT_EMAIL, DEMO_PHOTOGRAPHER_EMAIL,
// DEMO_FREELANCER_EMAIL).
// The app never holds a password. Always off when NODE_ENV=production;
// otherwise on in development unless DEMO_LOGIN_ENABLED=false.
// ------------------------------------------------------------
const isDemoLoginEnabled = () => {
    if (process.env.NODE_ENV === "production") return false;
    const flag = (process.env.DEMO_LOGIN_ENABLED || "").trim().toLowerCase();
    if (flag) return flag === "true";
    return process.env.NODE_ENV === "development";
};

const demoAccounts = () => [
    { role: "client", email: process.env.DEMO_CLIENT_EMAIL, name: process.env.DEMO_CLIENT_NAME || "Demo client" },
    { role: "photographer", email: process.env.DEMO_PHOTOGRAPHER_EMAIL, name: process.env.DEMO_PHOTOGRAPHER_NAME || "Demo photographer" },
    // A photographer account whose profile role is "freelancer": contractors can invite it to their team.
    { role: "freelancer", email: process.env.DEMO_FREELANCER_EMAIL, name: process.env.DEMO_FREELANCER_NAME || "Demo freelancer" },
].filter((a) => a.email);

exports.isDemoLoginEnabled = isDemoLoginEnabled;

// GET /auth/demo-login: which one-tap accounts the login screen may offer.
exports.getDemoAccounts = (req, res) => {
    if (!isDemoLoginEnabled()) return res.status(200).json({ success: true, enabled: false, data: [] });
    return res.status(200).json({
        success: true,
        enabled: true,
        data: demoAccounts().map(({ role, name }) => ({ role, name })),
    });
};

// POST /auth/demo-login { role: "client" | "photographer" | "freelancer" }
exports.demoLogin = async (req, res) => {
    try {
        if (!isDemoLoginEnabled()) {
            return res.status(404).json({ success: false, message: "Demo login is not available on this server." });
        }
        const role = String(req.body?.role || "").toLowerCase();
        const account = demoAccounts().find((a) => a.role === role);
        if (!account) {
            return res.status(400).json({
                success: false,
                message: "No demo account is set up for that role. Add DEMO_CLIENT_EMAIL / DEMO_PHOTOGRAPHER_EMAIL / DEMO_FREELANCER_EMAIL to backend/.env.",
            });
        }
        const user = await User.findOne({ email: account.email.trim().toLowerCase() })
            .select("+refreshToken").populate("photographerProfile");
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "The demo account doesn't exist yet. Restart the backend (it creates the demo accounts on start).",
            });
        }
        if (user.isActive === false || user.isSuspended || user.isBlocked) {
            return res.status(403).json({ success: false, message: "The demo account is deactivated or suspended." });
        }
        // Open in the matching mode, so "Photographer" really lands in the studio.
        if ((role === "photographer" || role === "freelancer") && user.role === "photographer") user.activeMode = "photographer";
        if (role === "freelancer" && user.role === "photographer") user.activeRole = "freelancer";
        if (role === "client") user.activeMode = "client";
        return await sendLoginSession(res, user);
    } catch (error) {
        console.error("Demo login error:", error);
        return res.status(500).json({ success: false, message: "Demo login failed. " + error.message });
    }
};

exports.login = async (req, res) => {
    try {
        const rawEmailOrUsername = req.body.email || req.body.emailOrUsername || req.body.username;
        const password = req.body.password;

        if (!rawEmailOrUsername || !password) {
            return res.status(400).json({ success: false, message: "Email and password are required." });
        }

        const cleanEmail = rawEmailOrUsername.toLowerCase().trim();
        const cleanPassword = typeof password === "string" ? password.trim() : password;

        const user = await User.findOne({ email: cleanEmail }).select("+password +refreshToken").populate("photographerProfile");

        if (!user) {
            return res.status(401).json({ success: false, message: "Invalid email or password." });
        }

        // 1. Account Lockout Check (prevents brute-force credential stuffing)
        if (user.lockUntil && user.lockUntil > new Date()) {
            const minutesLeft = Math.ceil((user.lockUntil.getTime() - Date.now()) / (60 * 1000));
            return res.status(423).json({
                success: false,
                message: `Account is temporarily locked due to consecutive failed login attempts. Please try again after ${minutesLeft} minute(s).`,
            });
        }

        // Handle users created via Google Sign-In with no password set
        if (!user.password || user.password.length === 0) {
            if (user.googleId) {
                return res.status(400).json({
                    success: false,
                    message: "This account was created with Google Sign-In. Please sign in with Google or use forgot password to set a password.",
                });
            }
            return res.status(400).json({
                success: false,
                message: "This account does not have a password set. Please sign in with Google or reset your password.",
            });
        }

        const isBcrypt = user.password.startsWith("$2a$") || user.password.startsWith("$2b$") || user.password.startsWith("$2y$");

        let isMatch = false;
        if (isBcrypt) {
            isMatch = await bcrypt.compare(cleanPassword, user.password);
            // Accounts created before sign-up trimmed passwords may have stored the spaces.
            if (!isMatch && typeof password === "string" && password !== cleanPassword) {
                isMatch = await bcrypt.compare(password, user.password);
            }
        } else {
            // Auto-upgrade legacy plain password to 12-round bcrypt
            isMatch = (cleanPassword === user.password);
            if (isMatch) {
                user.password = cleanPassword; // Pre-save hook hashes with bcrypt
                await user.save();
            }
        }

        // 2. Track failed login attempts for account lockout
        if (!isMatch) {
            user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
            if (user.failedLoginAttempts >= 5) {
                user.lockUntil = new Date(Date.now() + 15 * 60 * 1000); // 15-minute lock
            }
            await user.save();
            return res.status(401).json({ success: false, message: "Invalid email or password." });
        }

        if (user.isActive === false) {
            return res.status(403).json({ success: false, message: "This account has been deactivated." });
        }

        if (user.isSuspended) {
            return res.status(403).json({
                success: false,
                message: `Account is suspended. Reason: ${user.suspensionReason || "Violation of terms"}. Contact support.`,
            });
        }
        if (user.isBlocked) {
            return res.status(403).json({
                success: false,
                message: "Account has been blocked. Please contact support.",
            });
        }

        return await sendLoginSession(res, user);
    } catch (error) {
        console.error("Login Error:", error);
        return res.status(500).json({ success: false, message: "Login failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Forgot Password (OTP based, Anti-enumeration)
// POST /auth/forgot-password (and /auth/forgot-password-token)
// ------------------------------------------------------------
exports.forgotPasswordToken = async (req, res) => {
    try {
        const rawEmail = req.body.email || "";
        if (!rawEmail) {
            return res.status(400).json({ success: false, message: "Email is required." });
        }

        const cleanEmail = rawEmail.toLowerCase().trim();
        const user = await User.findOne({ email: cleanEmail });

        if (user) {
            // Generate 6-digit cryptographically secure numeric OTP
            const otp = crypto.randomInt(100000, 999999).toString();

            // Hash OTP with bcrypt before saving (salt rounds = 10)
            const salt = await bcrypt.genSalt(10);
            const otpHash = await bcrypt.hash(otp, salt);

            // Invalidate/delete any previous active reset OTPs for this email
            await OTP.deleteMany({ email: cleanEmail, purpose: "password_reset" });

            await OTP.create({
                email: cleanEmail,
                otpHash,
                purpose: "password_reset",
                attempts: 0,
                maxAttempts: 5,
                expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
            });

            // Send HTML email via emailService
            const html = otpEmailTemplate({
                otp,
                purpose: "Password Reset",
                expiryMinutes: 10,
            });

            let delivered = false;
            let failure = "";
            try {
                const info = await sendEmail({
                    to: cleanEmail,
                    subject: "PixelMatch - Password Reset Verification Code",
                    html,
                });
                delivered = !info?.skipped;
                if (!delivered) failure = "seeded account (made-up address, emails are never sent)";
            } catch (mailErr) {
                failure = mailErr.message;
                console.error("[Auth] Failed to send password reset email:", mailErr.message);
                // In production / anti-enumeration design, do not leak user existence via 500 error
            }

            // Development only: when the email could not go out, print the code in this
            // backend's own terminal (never in the API response: dev servers share a
            // database, so returning it would let anyone reset any account).
            if (!delivered && process.env.NODE_ENV === "development") {
                console.log(`\n======================================================`);
                console.log(`[AUTH RESET CODE] Email not sent: ${failure}`);
                console.log(`[AUTH RESET CODE] Recipient: ${cleanEmail}`);
                console.log(`[AUTH RESET CODE] Code:      ${otp}   (valid 10 minutes)`);
                console.log(`======================================================\n`);
                return res.status(200).json({
                    success: true,
                    emailDelivered: false,
                    message: "This development server could not email the code, so it was printed in the backend terminal (look for [AUTH RESET CODE]). Set SMTP_USER and SMTP_PASS in backend/.env to send real emails.",
                });
            }
        } else {
            // Development only: say so instead of "code sent". A developer's own database
            // (for example the empty MongoDB that docker compose starts) has none of the
            // accounts from the shared one, and "code sent" left them typing codes that
            // could never work. Production keeps the identical anti-enumeration reply below.
            if (process.env.NODE_ENV === "development") {
                console.log(`[Auth] Forgot password: no account for "${cleanEmail}" in this server's database (told the app; development only)`);
                return res.status(404).json({
                    success: false,
                    accountFound: false,
                    message: "No account with this email exists in the database this development server uses, so no code was sent. Sign up first, or connect the backend to the database that has your account (MONGODB_URI).",
                });
            }
            console.log(`[Auth] Forgot password requested for non-existent email: "${cleanEmail}" (anti-enumeration response sent)`);
        }

        // Return identical response regardless of whether user exists to prevent email enumeration
        return res.status(200).json({
            success: true,
            message: "If an account with that email exists, a password reset verification code has been sent.",
        });
    } catch (error) {
        console.error("Forgot Password Error:", error);
        return res.status(500).json({ success: false, message: "Forgot password request failed: " + error.message });
    }
};

exports.forgotPassword = exports.forgotPasswordToken;

// ------------------------------------------------------------
// Verify OTP Endpoint
// POST /auth/verify-otp — Verifies code before submitting new password
// ------------------------------------------------------------
exports.verifyOTP = async (req, res) => {
    try {
        const { email, otp, purpose = "password_reset" } = req.body;

        if (!email || !otp) {
            return res.status(400).json({ success: false, message: "Email and verification code are required." });
        }

        const cleanEmail = email.toLowerCase().trim();
        const cleanOtp = String(otp).trim();

        const record = await OTP.findOne({
            email: cleanEmail,
            purpose,
            isUsed: { $ne: true },
            expiresAt: { $gt: new Date() }, // do not wait for the database to sweep expired codes
        }).sort({ _id: -1 });

        if (!record) {
            return res.status(400).json({
                success: false,
                message: "Verification code has expired or does not exist. Please request a new code.",
            });
        }

        // Check attempt limit
        if ((record.attempts || 0) >= (record.maxAttempts || 5)) {
            await OTP.deleteOne({ _id: record._id });
            return res.status(400).json({
                success: false,
                message: "Too many failed attempts. This code has been invalidated. Please request a new code.",
            });
        }

        const isMatch = record.otpHash
            ? await bcrypt.compare(cleanOtp, record.otpHash)
            : (cleanOtp === record.otp);

        if (!isMatch) {
            record.attempts = (record.attempts || 0) + 1;
            await record.save();
            const remaining = (record.maxAttempts || 5) - record.attempts;
            return res.status(400).json({
                success: false,
                message: `Invalid verification code. (${remaining} attempt(s) remaining)`,
            });
        }

        return res.status(200).json({
            success: true,
            message: "Verification code confirmed successfully.",
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Verification failed: " + error.message });
    }
};

// ------------------------------------------------------------
// Reset Password (OTP based)
// POST /auth/reset-password — Hashes with bcrypt once & deletes OTP
// ------------------------------------------------------------
exports.resetPassword = async (req, res) => {
    try {
        const { email, otp, password, confirmPassword } = req.body;

        if (!email || !otp || !password) {
            return res.status(400).json({ success: false, message: "Email, OTP code, and new password are required." });
        }

        const cleanPassword = password.trim();
        if (cleanPassword.length < 8) {
            return res.status(400).json({ success: false, message: "Password must be at least 8 characters long." });
        }

        if (confirmPassword && cleanPassword !== confirmPassword.trim()) {
            return res.status(400).json({ success: false, message: "Passwords do not match." });
        }

        const cleanEmail = email.toLowerCase().trim();
        const cleanOtp = String(otp).trim();

        // Find active OTP record
        const record = await OTP.findOne({
            email: cleanEmail,
            purpose: "password_reset",
            isUsed: { $ne: true },
            expiresAt: { $gt: new Date() }, // do not wait for the database to sweep expired codes
        }).sort({ _id: -1 });

        if (!record) {
            return res.status(400).json({
                success: false,
                message: "Verification code has expired or does not exist. Please request a new code.",
            });
        }

        // Check attempt limit
        if ((record.attempts || 0) >= (record.maxAttempts || 5)) {
            await OTP.deleteOne({ _id: record._id });
            return res.status(400).json({
                success: false,
                message: "Too many failed attempts. Please request a new verification code.",
            });
        }

        const isMatch = record.otpHash
            ? await bcrypt.compare(cleanOtp, record.otpHash)
            : (cleanOtp === record.otp);

        if (!isMatch) {
            record.attempts = (record.attempts || 0) + 1;
            await record.save();
            return res.status(400).json({ success: false, message: "Invalid verification code." });
        }

        // Delete OTP immediately after verified use
        await OTP.deleteOne({ _id: record._id });

        const user = await User.findOne({ email: cleanEmail }).select("+password");
        if (!user) {
            return res.status(404).json({ success: false, message: "User account not found." });
        }

        // userSchema.pre('save') handles the single 12-round bcrypt hash
        user.password = cleanPassword;
        await user.save();

        // Trigger push notification + security alert email
        notifyPasswordChanged(user).catch((e) => console.warn("[Reset Password] Notice error:", e.message));

        return res.status(200).json({
            success: true,
            message: "Password reset successful. You can now log in with your new password.",
        });
    } catch (error) {
        console.error("Reset Password Error:", error);
        return res.status(500).json({ success: false, message: "Reset password failed: " + error.message });
    }
};

// ------------------------------------------------------------
// Change Password (Authenticated User)
// POST /auth/change-password — requires currentPassword + newPassword
// ------------------------------------------------------------
exports.changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (!currentPassword || !newPassword) {
            return res.status(400).json({ success: false, message: "Current password and new password are required." });
        }
        if (newPassword.trim().length < 8) {
            return res.status(400).json({ success: false, message: "New password must be at least 8 characters." });
        }

        const user = await User.findById(req.user.id).select("+password");
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found." });
        }
        if (!user.password) {
            return res.status(400).json({ success: false, message: "This account uses Google SSO. Password cannot be changed here." });
        }

        const isMatch = await bcrypt.compare(currentPassword.trim(), user.password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: "Current password is incorrect." });
        }

        user.password = newPassword.trim();
        await user.save();

        // Trigger security alert push + email
        notifyPasswordChanged(user).catch((e) => console.warn("[Change Password] Notice error:", e.message));

        return res.status(200).json({ success: true, message: "Password updated successfully." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Change password failed: " + error.message });
    }
};

// ------------------------------------------------------------
// Register FCM Device Token
// POST /auth/fcm-token
// ------------------------------------------------------------
exports.saveFCMToken = async (req, res) => {
    try {
        const { fcmToken } = req.body;
        if (!fcmToken) {
            return res.status(400).json({ success: false, message: "fcmToken is required." });
        }

        await registerFCMToken(req.user.id, fcmToken);
        return res.status(200).json({ success: true, message: "FCM token registered successfully." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to register FCM token: " + error.message });
    }
};

// ------------------------------------------------------------
// Remove FCM Device Token (Logout)
// DELETE /auth/fcm-token
// ------------------------------------------------------------
exports.removeFCMToken = async (req, res) => {
    try {
        const { fcmToken } = req.body;
        if (!fcmToken) {
            return res.status(400).json({ success: false, message: "fcmToken is required." });
        }

        await removeFCMToken(req.user.id, fcmToken);
        return res.status(200).json({ success: true, message: "FCM token removed successfully." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Failed to remove FCM token: " + error.message });
    }
};

// ------------------------------------------------------------
// Get Current Authenticated User
// ------------------------------------------------------------
exports.getCurrentUser = async (req, res) => {
    try {
        const basic = await User.findById(req.user.id).select("_id role activeMode photographerProfile").lean();
        if (basic) await ensurePhotographerProfile(basic).catch((e) => console.warn("[profile] repair failed:", e.message));
        const user = await User.findById(req.user.id).select("-password").populate("photographerProfile");
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found." });
        }
        return res.status(200).json({ success: true, data: user });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Fetch user failed. " + error.message });
    }
};

// ------------------------------------------------------------
// Google OAuth Redirect (GET /auth/google)
// ------------------------------------------------------------
exports.googleRedirect = (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const redirectUri = process.env.GOOGLE_CALLBACK_URL || "http://localhost:5000/api/v1/auth/google/callback";

    if (!clientId) {
        return res.status(500).json({ success: false, message: "Google Client ID is not configured in server environment." });
    }

    // Allow the calling client to specify where it wants to land after OAuth.
    // Encoded in the state param so Google passes it back in the callback.
    const defaultFrontend = process.env.FRONTEND_URL || "http://localhost:3000";
    const requestedRedirect = String(req.query.redirect_to || defaultFrontend);
    const allowedRedirects = (process.env.OAUTH_REDIRECT_ALLOWLIST || process.env.FRONTEND_URL || defaultFrontend)
        .split(",").map((value) => value.trim()).filter(Boolean);
    const redirectTo = requestedRedirect.startsWith("pixelmatch://") || allowedRedirects.includes(requestedRedirect)
        ? requestedRedirect
        : defaultFrontend;
    const state = Buffer.from(JSON.stringify({ redirectTo })).toString("base64url");

    const scope = encodeURIComponent("openid email profile");
    const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scope}&state=${encodeURIComponent(state)}&prompt=select_account`;
    return res.redirect(googleAuthUrl);
};

// ------------------------------------------------------------
// Google OAuth Callback (GET /auth/google/callback)
// ------------------------------------------------------------
exports.googleCallback = async (req, res) => {
    // Decode the redirect target that the originating client embedded in state.
    // Falls back to FRONTEND_URL if state is absent or malformed.
    const defaultFrontend = process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000";
    let frontendUrl = defaultFrontend;
    let isExplicitRedirect = false;
    try {
        if (req.query.state) {
            const decoded = JSON.parse(Buffer.from(decodeURIComponent(req.query.state), "base64url").toString());
            if (decoded.redirectTo) {
                const allowedRedirects = (process.env.OAUTH_REDIRECT_ALLOWLIST || process.env.FRONTEND_URL || defaultFrontend)
                    .split(",").map((value) => value.trim()).filter(Boolean);
                if (decoded.redirectTo.startsWith("pixelmatch://") || allowedRedirects.includes(decoded.redirectTo)) {
                    frontendUrl = decoded.redirectTo;
                }
                isExplicitRedirect = true;
            }
        }
    } catch (_) { /* state absent or malformed — use default */ }
    try {
        const { code } = req.query;
        if (!code) {
            return res.redirect(`${frontendUrl}/login?error=Authorization+code+missing`);
        }

        const clientId = process.env.GOOGLE_CLIENT_ID;
        const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
        const redirectUri = process.env.GOOGLE_CALLBACK_URL || "http://localhost:5000/api/v1/auth/google/callback";

        if (!clientId || !clientSecret) {
            return res.redirect(`${frontendUrl}/login?error=Google+OAuth+credentials+missing+on+server`);
        }

        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                code: String(code),
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: redirectUri,
                grant_type: "authorization_code",
            }),
        });

        const tokenData = await tokenRes.json();
        if (!tokenData.access_token) {
            console.error("Google token exchange failed:", tokenData);
            const errMsg = encodeURIComponent(tokenData.error_description || tokenData.error || "Google authorization failed");
            return res.redirect(`${frontendUrl}/login?error=${errMsg}`);
        }

        const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        const googleUser = await userRes.json();

        const googleId = googleUser.id || googleUser.sub;
        const rawEmail = googleUser.email || `google_${googleId}@pixelmatch.com`;
        const email = rawEmail.toLowerCase();
        const name = googleUser.name || googleUser.given_name || "Google User";
        const picture = googleUser.picture || null;

        let user = await User.findOne({ $or: [{ googleId }, { email }] });

        if (!user) {
            user = await User.create({
                fullName: name,
                email,
                googleId,
                avatar: picture || `https://api.dicebear.com/7.x/initials/png?seed=${encodeURIComponent(name)}`,
                role: ROLES.CLIENT,
                isEmailVerified: true,
            });
        } else {
            if (!user.googleId) user.googleId = googleId;
            if (picture && !user.avatar) user.avatar = picture;
            await user.save();
        }

        const oneTimeCode = crypto.randomBytes(32).toString("hex");
        await OAuthAuthorizationCode.create({
            codeHash: crypto.createHash("sha256").update(oneTimeCode).digest("hex"),
            user: user._id,
            expiresAt: new Date(Date.now() + 2 * 60 * 1000),
        });

        let targetUrl = frontendUrl;
        if (!isExplicitRedirect) {
            targetUrl = `${frontendUrl}/login`;
        }
        const separator = targetUrl.includes("?") ? "&" : "?";
        return res.redirect(`${targetUrl}${separator}code=${encodeURIComponent(oneTimeCode)}`);
    } catch (error) {
        console.error("Google Callback Error:", error);
        const errMsg = encodeURIComponent(error.message || "Google authentication failed");
        let errorUrl = frontendUrl;
        if (!isExplicitRedirect) {
            errorUrl = `${frontendUrl}/login`;
        }
        const separator = errorUrl.includes("?") ? "&" : "?";
        return res.redirect(`${errorUrl}${separator}error=${errMsg}`);
    }
};

// Exchange the short-lived, single-use OAuth code for application tokens.
exports.exchangeOAuthCode = async (req, res) => {
    try {
        const code = String(req.body?.code || "");
        if (!/^[a-f0-9]{64}$/i.test(code)) {
            return res.status(400).json({ success: false, message: "Invalid or expired OAuth code." });
        }
        const codeHash = crypto.createHash("sha256").update(code).digest("hex");
        const authorization = await OAuthAuthorizationCode.findOneAndDelete({
            codeHash,
            expiresAt: { $gt: new Date() },
        });
        if (!authorization) {
            return res.status(400).json({ success: false, message: "Invalid or expired OAuth code." });
        }
        const user = await User.findById(authorization.user).select("-password");
        if (!user || user.isActive === false) {
            return res.status(403).json({ success: false, message: "User account is unavailable." });
        }
        const accessSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
        const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.REFRESH_TOKEN_SECRET;
        if (!accessSecret || accessSecret.length < 32 || !refreshSecret || refreshSecret.length < 32) {
            return res.status(500).json({ success: false, message: "Authentication service is not configured." });
        }
        const payload = { id: user._id, userId: user._id, email: user.email, role: user.role };
        const accessToken = jwt.sign(payload, accessSecret, { expiresIn: process.env.JWT_EXPIRES_IN || "15m" });
        const refreshToken = jwt.sign(payload, refreshSecret, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d", jwtid: crypto.randomUUID() });
        user.refreshToken = refreshToken;
        await user.save();
        return res.status(200).json({ success: true, data: { user }, tokens: { accessToken, refreshToken } });
    } catch (error) {
        console.error("OAuth code exchange failed:", error.message);
        return res.status(500).json({ success: false, message: "OAuth exchange failed." });
    }
};

// ------------------------------------------------------------
// Google ID Token / Direct Auth Endpoint (POST /auth/google)
// ------------------------------------------------------------
// Google OAuth client IDs whose ID tokens we accept: the server's own client
// plus the web client the mobile app passes as serverClientId (public values).
const MOBILE_GOOGLE_SERVER_CLIENT_ID = "998228974237-1n06vb43i2dgd3npqrmhl9s1u09eshmp.apps.googleusercontent.com";
const googleAudiences = () => [
    process.env.GOOGLE_CLIENT_ID,
    ...(process.env.GOOGLE_ALLOWED_CLIENT_IDS || MOBILE_GOOGLE_SERVER_CLIENT_ID).split(","),
].map((s) => (s || "").trim()).filter(Boolean);

let googleVerifier = null;
/** Verify a Google ID token's signature, issuer, expiry and audience. Returns its payload. */
const verifyGoogleIdToken = async (idToken) => {
    if (!googleVerifier) {
        const { OAuth2Client } = require("google-auth-library");
        googleVerifier = new OAuth2Client();
    }
    const ticket = await googleVerifier.verifyIdToken({ idToken, audience: googleAudiences() });
    return ticket.getPayload();
};
exports._setGoogleVerifierForTests = (verifier) => { googleVerifier = verifier; };

exports.googleTokenLogin = async (req, res) => {
    try {
        const { idToken } = req.body || {};
        if (!idToken || typeof idToken !== "string") {
            return res.status(400).json({ success: false, message: "A Google ID token is required. Please update the app and try again." });
        }

        // Identity comes only from the verified token, never from the request body.
        let claims;
        try {
            claims = await verifyGoogleIdToken(idToken);
        } catch (_) {
            return res.status(401).json({ success: false, message: "Google sign-in could not be verified." });
        }
        if (!claims?.sub || !claims?.email || claims.email_verified !== true) {
            return res.status(401).json({ success: false, message: "Your Google account email is not verified." });
        }

        const googleId = claims.sub;
        const cleanEmail = String(claims.email).toLowerCase();
        const name = claims.name;
        const avatar = claims.picture;
        let user = await User.findOne({ googleId });
        if (!user) user = await User.findOne({ email: cleanEmail });
        if (user && user.googleId && user.googleId !== googleId) {
            return res.status(401).json({ success: false, message: "This email is linked to a different Google account." });
        }
        if (user && (user.isSuspended || user.isBlocked || user.isActive === false)) {
            return res.status(403).json({ success: false, message: "This account is not active. Please contact support." });
        }

        if (!user) {
            user = await User.create({
                fullName: name || "Google User",
                email: cleanEmail,
                googleId: googleId || null,
                avatar: avatar || `https://api.dicebear.com/7.x/initials/png?seed=${encodeURIComponent(cleanEmail)}`,
                role: ROLES.CLIENT,
                isEmailVerified: true,
            });
        } else if (googleId && !user.googleId) {
            user.googleId = googleId;
            await user.save();
        }

        const payload = { id: user._id, userId: user._id, email: user.email, role: user.role };
        const accessSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
        const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.REFRESH_TOKEN_SECRET || process.env.JWT_SECRET;
        const accessToken = jwt.sign(payload, accessSecret, { expiresIn: process.env.JWT_EXPIRES_IN || "7d" });
        const refreshToken = jwt.sign(payload, refreshSecret, { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "30d", jwtid: crypto.randomUUID() });

        return res.status(200).json({
            success: true,
            token: accessToken,
            tokens: { accessToken, refreshToken },
            user,
            message: "Google login successful.",
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Google token login failed: " + error.message });
    }
};

// ------------------------------------------------------------
// Refresh Access Token
// POST /auth/refresh-token
// ------------------------------------------------------------
exports.refreshToken = async (req, res) => {
    try {
        const token = req.body?.refreshToken || req.headers["x-refresh-token"] || req.cookies?.refreshToken;
        if (!token) {
            return res.status(400).json({ success: false, message: "Refresh token is required." });
        }

        const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.REFRESH_TOKEN_SECRET || process.env.JWT_SECRET;
        let decoded;
        try {
            decoded = jwt.verify(token, refreshSecret);
        } catch (err) {
            return res.status(401).json({ success: false, message: "Invalid or expired refresh token." });
        }

        const userId = decoded.id || decoded.userId;
        const user = await User.findById(userId).select("+refreshToken");
        if (!user || user.isBlocked || user.isSuspended || !user.isActive) {
            return res.status(401).json({ success: false, message: "User account is unavailable or restricted." });
        }

        // Token reuse or mismatch detection
        if (user.refreshToken && user.refreshToken !== token) {
            // Revoke refresh token for security
            user.refreshToken = null;
            await user.save();
            return res.status(401).json({ success: false, message: "Refresh token has been revoked or expired." });
        }

        const jwtSecret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
        const payload = {
            id: user._id,
            userId: user._id,
            email: user.email,
            role: user.role,
        };

        const newAccessToken = jwt.sign(payload, jwtSecret, {
            expiresIn: process.env.JWT_EXPIRES_IN || "15m",
        });
        const newRefreshToken = jwt.sign(payload, refreshSecret, {
            expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
            jwtid: crypto.randomUUID(),
        });

        // Rotate refresh token
        user.refreshToken = newRefreshToken;
        await user.save();

        return res.status(200).json({
            success: true,
            tokens: {
                accessToken: newAccessToken,
                refreshToken: newRefreshToken,
            },
            message: "Token refreshed successfully.",
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Token refresh failed: " + error.message });
    }
};

// ------------------------------------------------------------
// User Logout
// POST /auth/logout
// ------------------------------------------------------------
exports.logout = async (req, res) => {
    try {
        if (req.user?.id) {
            await User.findByIdAndUpdate(req.user.id, { $unset: { refreshToken: 1 } });
        }
        res.clearCookie("token");
        return res.status(200).json({ success: true, message: "Logged out successfully." });
    } catch (error) {
        return res.status(500).json({ success: false, message: "Logout failed: " + error.message });
    }
};

