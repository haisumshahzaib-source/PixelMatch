// ============================================================
// PixelMatch - Contact Us Email Template
// Auto-response and admin notification template for Contact form.
// ============================================================

const contactUsMailTemplate = (name, email, subject, message) => {
    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>PixelMatch - Contact Us Submission</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #0f172a; color: #f8fafc; margin: 0; padding: 40px 20px; }
        .container { max-width: 580px; margin: 0 auto; background: #1e293b; border-radius: 12px; padding: 40px; border: 1px solid #334155; }
        .logo { font-size: 24px; font-weight: 700; color: #38bdf8; margin-bottom: 24px; }
        h1 { font-size: 20px; color: #f8fafc; margin-bottom: 16px; }
        p { font-size: 15px; color: #94a3b8; line-height: 1.6; }
        .content-box { background: #0f172a; border-radius: 8px; padding: 20px; margin: 20px 0; border: 1px solid #334155; }
        .footer { margin-top: 32px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #334155; padding-top: 20px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="logo">PixelMatch</div>
        <h1>Contact Inquiry Received</h1>
        <p>Hello ${name},</p>
        <p>Thank you for reaching out to PixelMatch. We have received your inquiry regarding <strong>"${subject}"</strong> and our support team will get back to you shortly.</p>
        <div class="content-box">
            <p style="margin: 0; color: #cbd5e1; font-style: italic;">"${message}"</p>
        </div>
        <div class="footer">
            &copy; ${new Date().getFullYear()} PixelMatch Photography Platform. All rights reserved.
        </div>
    </div>
</body>
</html>`;
};

module.exports = contactUsMailTemplate;
