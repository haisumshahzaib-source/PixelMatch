// ============================================================
// PixelMatch - Booking Notification Email Template
// Email template sent on booking status updates.
// ============================================================

const bookingNotificationTemplate = (title, message, bookingDetails) => {
    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>PixelMatch - ${title}</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #0f172a; color: #f8fafc; margin: 0; padding: 40px 20px; }
        .container { max-width: 580px; margin: 0 auto; background: #1e293b; border-radius: 12px; padding: 40px; border: 1px solid #334155; }
        .logo { font-size: 24px; font-weight: 700; color: #38bdf8; margin-bottom: 24px; }
        h1 { font-size: 20px; color: #f8fafc; margin-bottom: 16px; }
        p { font-size: 15px; color: #94a3b8; line-height: 1.6; }
        .details-box { background: #0f172a; border-radius: 8px; padding: 20px; margin: 20px 0; border-left: 4px solid #38bdf8; }
        .detail-item { font-size: 14px; margin-bottom: 8px; color: #cbd5e1; }
        .detail-item strong { color: #f8fafc; }
        .footer { margin-top: 32px; font-size: 12px; color: #64748b; text-align: center; border-top: 1px solid #334155; padding-top: 20px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="logo">PixelMatch</div>
        <h1>${title}</h1>
        <p>${message}</p>
        ${bookingDetails ? `
        <div class="details-box">
            <div class="detail-item"><strong>Title:</strong> ${bookingDetails.title || 'N/A'}</div>
            <div class="detail-item"><strong>Event Date:</strong> ${bookingDetails.eventDate ? new Date(bookingDetails.eventDate).toLocaleDateString() : 'N/A'}</div>
            <div class="detail-item"><strong>Location:</strong> ${bookingDetails.location || 'N/A'}</div>
            <div class="detail-item"><strong>Total Amount:</strong> $${bookingDetails.totalPrice || 0}</div>
        </div>
        ` : ''}
        <div class="footer">
            &copy; ${new Date().getFullYear()} PixelMatch Photography Platform. All rights reserved.
        </div>
    </div>
</body>
</html>`;
};

module.exports = bookingNotificationTemplate;
