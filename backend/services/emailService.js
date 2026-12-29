// ============================================================
// PixelMatch - Reusable Email Service
// Nodemailer-based transactional email delivery supporting:
// - Gmail App Passwords (Development)
// - Resend SMTP (smtp.resend.com, port 465/587)
// - Brevo / Sendinblue (smtp-relay.brevo.com, port 587)
// - Custom SMTP relays
// ============================================================

const nodemailer = require("nodemailer");

/** True when SMTP credentials are present (SMTP_USER/SMTP_PASS, or the EMAIL_* fallbacks). */
const useBrevo = () => Boolean(process.env.BREVO_API_KEY?.trim() && process.env.BREVO_SENDER_EMAIL?.trim());
const isEmailConfigured = () => useBrevo() ||
    Boolean(String(process.env.SMTP_USER || process.env.EMAIL_USER || "").trim()) &&
    Boolean(String(process.env.SMTP_PASS || process.env.EMAIL_PASS || "").trim());

/**
 * Creates and returns a configured Nodemailer transporter.
 */
const getTransporter = () => {
    const host = process.env.SMTP_HOST || process.env.EMAIL_HOST || "smtp.gmail.com";
    const port = parseInt(process.env.SMTP_PORT || process.env.EMAIL_PORT || "587", 10);
    const user = process.env.SMTP_USER || process.env.EMAIL_USER;
    const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
    const secure = port === 465 || process.env.SMTP_SECURE === "true";

    if (!user || !pass) {
        console.warn("[EmailService] Warning: SMTP_USER or SMTP_PASS is missing in environment. Email delivery may fail.");
    }

    return nodemailer.createTransport({
        host,
        port,
        secure,
        auth: {
            user,
            pass,
        },
        // Helpful connection timeouts
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
    });
};

/** True when every recipient belongs to an account created by the seed script. */
const isSeedAccountEmail = async (to) => {
    // Accept "a@b.com, Name <c@d.com>" forms.
    const recipients = String(to)
        .split(",")
        .map((s) => (/<([^>]+)>/.exec(s)?.[1] ?? s).trim().toLowerCase())
        .filter(Boolean);
    if (!recipients.length) return false;
    const looksSeeded = recipients.some((r) => r.endsWith("@gmail.com"));
    try {
        const User = require("../models/User");
        // Fail closed for addresses that could be seeded: if we cannot check, do not send.
        if (User.db.readyState !== 1) return looksSeeded;
        const seeded = await User.countDocuments({ email: { $in: recipients }, isSeedAccount: true });
        return seeded > 0 && seeded === recipients.length;
    } catch (_) {
        return looksSeeded;
    }
};

/**
 * Send an email using Nodemailer.
 * 
 * @param {Object} options
 * @param {string} options.to - Recipient email address
 * @param {string} options.subject - Email subject line
 * @param {string} options.html - HTML body
 * @param {string} [options.text] - Optional plain text fallback
 * @param {string} [options.from] - Custom from header (defaults to MAIL_FROM)
 * @returns {Promise<Object>} Nodemailer send info
 */
const sendEmail = async ({ to, subject, html, text, from }) => {
    if (!to) {
        throw new Error("Recipient email address ('to') is required.");
    }
    if (!subject) {
        throw new Error("Email 'subject' is required.");
    }
    if (!html && !text) {
        throw new Error("Email body ('html' or 'text') is required.");
    }

    // Demo email skip filter if running against mock tests
    if (to.endsWith("@demo.com") && process.env.NODE_ENV !== "production") {
        console.log(`[EmailService] Skipped delivery for demo account: ${to}`);
        return { messageId: "mock-demo-id", accepted: [to] };
    }

    // Seeded accounts use made-up addresses that may belong to real people.
    if (await isSeedAccountEmail(to)) {
        console.log(`[EmailService] Skipped delivery for seeded account: ${to}`);
        return { messageId: "skipped-seed-account", accepted: [], skipped: true };
    }

    if (useBrevo()) {
        const recipients = (Array.isArray(to) ? to : [to]).map(email => ({email}));
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            signal: AbortSignal.timeout(12000),
            headers: {"api-key": process.env.BREVO_API_KEY.trim(), "Content-Type": "application/json", Accept: "application/json"},
            body: JSON.stringify({sender: {name: "PixelMatch", email: process.env.BREVO_SENDER_EMAIL.trim()},
                to: recipients, subject, htmlContent: html || undefined, textContent: text || undefined})
        });
        if (!response.ok) throw new Error("Email delivery failed (HTTP " + response.status + ")");
        const result = await response.json();
        return {messageId: result.messageId, accepted: recipients.map(r => r.email)};
    }

    // Fail fast with a clear reason instead of trying an unauthenticated SMTP session.
    if (!isEmailConfigured()) {
        const err = new Error("Email is not configured on this server (SMTP_USER / SMTP_PASS are empty in backend/.env).");
        err.code = "EMAIL_NOT_CONFIGURED";
        throw err;
    }

    const defaultFrom = process.env.MAIL_FROM || process.env.EMAIL_FROM || process.env.SMTP_USER || "PixelMatch <cuistudent021@gmail.com>";
    const fromAddress = from || defaultFrom;

    try {
        const transporter = getTransporter();
        const info = await transporter.sendMail({
            from: fromAddress,
            to,
            subject,
            html,
            text: text || html.replace(/<[^>]*>/g, ""), // strip tags for text fallback
        });

        console.log(`[EmailService] Email sent successfully to ${to} (Message ID: ${info.messageId})`);
        return info;
    } catch (error) {
        console.error(`[EmailService] Failed to send email to ${to}:`, error.message);
        throw error; // Re-throw to caller (do not swallow)
    }
};

module.exports = {
    sendEmail,
    getTransporter,
    isEmailConfigured,
};
