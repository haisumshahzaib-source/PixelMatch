// ============================================================
// PixelMatch - Mail Sender Utility (Backward Compatible Wrapper)
// Delegates to services/emailService.js
// ============================================================

const { sendEmail } = require("../services/emailService");

const mailSender = async (email, title, body) => {
    return sendEmail({
        to: email,
        subject: title,
        html: body,
    });
};

module.exports = mailSender;
