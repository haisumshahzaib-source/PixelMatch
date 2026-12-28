// ============================================================
// PixelMatch - Password Reset Email Template
// Email notification with password reset token link.
// ============================================================

const passwordResetTemplate = (resetUrl) => {
    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>PixelMatch - Reset Your Password</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #0f172a; color: #f8fafc; margin: 0; padding: 40px 20px; }
        .container { max-width: 580px; margin: 0 auto; background: #1e293b; border-radius: 12px; padding: 40px; border: 1px solid #334155; }
        .logo { font-size: 24px; font-weight: 700; color: #38bdf8; text-decoration: none; display: inline-block; margin-bottom: 24px; }
        h1 { font-size: 22px; color: #f8fafc; margin-bottom: 16px; }
        p { font-size: 15px; color: #94a3b8; line-height: 1.6; margin-bottom: 24px; }
        .btn { display: inline-block; background-color: #0284c7; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 15px; }
        .footer { margin-top: 32px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #334155; padding-top: 20px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="logo">PixelMatch</div>
        <h1>Reset Your Password</h1>
        <p>We received a request to reset your password. Click the button below to specify a new password for your account. This link will expire in 15 minutes.</p>
        <p style="text-align: center; margin: 32px 0;">
            <a href="${resetUrl}" class="btn">Reset Password</a>
        </p>
        <p>If you did not request a password reset, no action is required.</p>
        <div class="footer">
            &copy; ${new Date().getFullYear()} PixelMatch Photography Platform. All rights reserved.
        </div>
    </div>
</body>
</html>`;
};

module.exports = passwordResetTemplate;
