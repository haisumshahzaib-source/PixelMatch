// ============================================================
// PixelMatch - Freelancer Invitation Email Template
// Notification sent to freelancers when invited to a project by a contractor.
// ============================================================

const freelancerInvitationTemplate = (contractorName, projectTitle, payoutAmount, invitationUrl) => {
    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>PixelMatch - Project Invitation</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #0f172a; color: #f8fafc; margin: 0; padding: 40px 20px; }
        .container { max-width: 580px; margin: 0 auto; background: #1e293b; border-radius: 12px; padding: 40px; border: 1px solid #334155; }
        .logo { font-size: 24px; font-weight: 700; color: #38bdf8; margin-bottom: 24px; }
        h1 { font-size: 20px; color: #f8fafc; margin-bottom: 16px; }
        p { font-size: 15px; color: #94a3b8; line-height: 1.6; }
        .card { background: #0f172a; border-radius: 8px; padding: 20px; margin: 24px 0; border: 1px solid #334155; }
        .card-item { margin-bottom: 10px; color: #cbd5e1; font-size: 14px; }
        .btn { display: inline-block; background-color: #0284c7; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px; }
        .footer { margin-top: 32px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #334155; padding-top: 20px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="logo">PixelMatch</div>
        <h1>New Project Invitation!</h1>
        <p><strong>${contractorName}</strong> has invited you to collaborate as a freelancer on a project.</p>
        <div class="card">
            <div class="card-item"><strong>Project Title:</strong> ${projectTitle}</div>
            <div class="card-item"><strong>Payout Offered:</strong> $${payoutAmount}</div>
        </div>
        <p style="text-align: center;">
            <a href="${invitationUrl}" class="btn">View & Accept Invitation</a>
        </p>
        <div class="footer">
            &copy; ${new Date().getFullYear()} PixelMatch Photography Platform. All rights reserved.
        </div>
    </div>
</body>
</html>`;
};

module.exports = freelancerInvitationTemplate;
