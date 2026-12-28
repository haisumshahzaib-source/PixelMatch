// ============================================================
// PixelMatch - OTP Email Template
// Clean, modern, responsive HTML email template for 6-digit OTP
// ============================================================

const otpEmailTemplate = ({ otp, purpose = "Password Reset", expiryMinutes = 10 }) => {
    const isReset = purpose.toLowerCase().includes("reset") || purpose === "password_reset";
    const title = isReset ? "Password Reset Verification" : "Email Verification";
    const leadText = isReset
        ? "We received a request to reset the password for your PixelMatch account."
        : "Welcome to PixelMatch! Please verify your email address to get started.";

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>
        body {
            margin: 0;
            padding: 0;
            background-color: #0b0f19;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            color: #f1f5f9;
        }
        .wrapper {
            width: 100%;
            table-layout: fixed;
            background-color: #0b0f19;
            padding: 40px 15px;
        }
        .container {
            max-width: 540px;
            margin: 0 auto;
            background: #151d2f;
            border-radius: 16px;
            padding: 40px 36px;
            border: 1px solid #1e293b;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
        }
        .brand {
            font-size: 26px;
            font-weight: 800;
            letter-spacing: -0.5px;
            background: linear-gradient(135deg, #38bdf8 0%, #6366f1 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            display: inline-block;
            margin-bottom: 28px;
        }
        h1 {
            font-size: 22px;
            font-weight: 700;
            color: #f8fafc;
            margin: 0 0 14px 0;
            letter-spacing: -0.3px;
        }
        p {
            font-size: 15px;
            line-height: 1.6;
            color: #94a3b8;
            margin: 0 0 24px 0;
        }
        .otp-box {
            background: #0f172a;
            border: 2px dashed #38bdf8;
            border-radius: 12px;
            padding: 24px;
            text-align: center;
            margin: 30px 0;
        }
        .otp-code {
            font-family: 'Courier New', Courier, monospace;
            font-size: 38px;
            font-weight: 800;
            letter-spacing: 12px;
            color: #38bdf8;
            margin: 0;
            padding-left: 12px; /* balance out letter-spacing */
            user-select: all;
        }
        .otp-caption {
            font-size: 13px;
            color: #64748b;
            margin: 10px 0 0 0;
        }
        .warning-card {
            background: rgba(239, 68, 68, 0.08);
            border: 1px solid rgba(239, 68, 68, 0.2);
            border-radius: 10px;
            padding: 14px 18px;
            margin: 24px 0;
            font-size: 13px;
            color: #fca5a5;
            line-height: 1.5;
        }
        .footer {
            margin-top: 36px;
            padding-top: 24px;
            border-top: 1px solid #1e293b;
            text-align: center;
            font-size: 12px;
            color: #64748b;
            line-height: 1.5;
        }
    </style>
</head>
<body>
    <div class="wrapper">
        <div class="container">
            <div class="brand">PixelMatch</div>
            <h1>${title}</h1>
            <p>${leadText}</p>
            <p>Use the 6-digit verification code below to complete your verification:</p>

            <div class="otp-box">
                <div class="otp-code">${otp}</div>
                <div class="otp-caption">Valid for ${expiryMinutes} minutes only</div>
            </div>

            <div class="warning-card">
                ⚠️ <strong>Security Notice:</strong> Never share this code with anyone. PixelMatch support will never ask for your verification code or password.
            </div>

            <p style="font-size: 14px; color: #64748b; margin-bottom: 0;">
                If you did not request this verification code, please ignore this email or review your account security.
            </p>

            <div class="footer">
                &copy; ${new Date().getFullYear()} PixelMatch Photography Platform.<br>
                This is an automated system notification. Please do not reply directly to this email.
            </div>
        </div>
    </div>
</body>
</html>`;
};

module.exports = otpEmailTemplate;
