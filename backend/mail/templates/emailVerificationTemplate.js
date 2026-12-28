// ============================================================
// PixelMatch - Email Verification Template
// Professional email template for OTP verification.
// ============================================================

const emailVerificationTemplate = (otp) => {
    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>PixelMatch - Email Verification</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #0f172a; color: #f8fafc; margin: 0; padding: 40px 20px; }
        .container { max-width: 580px; margin: 0 auto; background: #1e293b; border-radius: 12px; padding: 40px; border: 1px solid #334155; }
        .logo { font-size: 24px; font-weight: 700; color: #38bdf8; text-decoration: none; display: inline-block; margin-bottom: 24px; }
        h1 { font-size: 22px; color: #f8fafc; margin-bottom: 16px; }
        p { font-size: 15px; color: #94a3b8; line-height: 1.6; margin-bottom: 24px; }
        .otp-box { background: #0f172a; border: 1px dashed #38bdf8; border-radius: 8px; padding: 20px; text-align: center; font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #38bdf8; margin: 24px 0; }
        .footer { margin-top: 32px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #334155; padding-top: 20px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="logo">PixelMatch</div>
        <h1>Verify Your Email Address</h1>
        <p>Thank you for joining PixelMatch. Please use the following One-Time Password (OTP) to complete your account registration. This code is valid for 5 minutes.</p>
        <div class="otp-box">${otp}</div>
        <p>If you did not request this verification code, please ignore this email.</p>
        <div class="footer">
            &copy; ${new Date().getFullYear()} PixelMatch Photography Platform. All rights reserved.
        </div>
    </div>
</body>
</html>`;
};

module.exports = emailVerificationTemplate;
