/**
 * PixelMatch - Live Credentials Integration Test
 * Tests:
 * 1. MongoDB Atlas Live Cluster Connectivity & Schema Verification
 * 2. Gmail SMTP Authentication & Real Live Email Delivery
 * 3. Groq AI Inference via Official Groq SDK
 * 4. Forgot Password / OTP Flow with Real Email Dispatch
 */

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const dns = require("dns");
try {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (e) {}

const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const Groq = require("groq-sdk");
const emailService = require("../services/emailService");

async function runLiveCredentialTests() {
    console.log("============================================================");
    console.log("      PIXELMATCH - LIVE CREDENTIALS INTEGRATION SUITE       ");
    console.log("============================================================\n");

    const results = {
        mongodbAtlas: { status: "PENDING", details: null },
        smtpGmail: { status: "PENDING", details: null },
        groqAI: { status: "PENDING", details: null },
        endToEndOtpFlow: { status: "PENDING", details: null }
    };

    // ─────────────────────────────────────────────────────────────
    // TEST 1: MongoDB Atlas Live Cluster
    // ─────────────────────────────────────────────────────────────
    console.log(">>> [1/4] Testing MongoDB Atlas Live Cluster Connection...");
    try {
        console.log(`    Connecting to: ${process.env.MONGODB_URI.replace(/:([^:@]+)@/, ":****@")}`);
        const conn = await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 30000,
        });

        const adminDb = conn.connection.db.admin();
        const pingResult = await adminDb.ping();
        const collections = await conn.connection.db.listCollections().toArray();
        const collectionNames = collections.map(c => c.name);

        // Count key collections in Atlas
        const counts = {};
        for (const name of ["users", "bookings", "photographerprofiles", "categories", "testimonials", "payments"]) {
            if (collectionNames.includes(name)) {
                counts[name] = await conn.connection.db.collection(name).countDocuments();
            } else {
                counts[name] = 0;
            }
        }

        console.log("    ✔ MongoDB Atlas Connected Successfully!");
        console.log("    Host:", conn.connection.host);
        console.log("    Database:", conn.connection.name);
        console.log("    Ping Result:", pingResult);
        console.log(`    Collections (${collectionNames.length} total):`, collectionNames.join(", "));
        console.log("    Live Document Counts:", JSON.stringify(counts));

        results.mongodbAtlas = {
            status: "PASS",
            host: conn.connection.host,
            database: conn.connection.name,
            collectionsCount: collectionNames.length,
            documentCounts: counts
        };
    } catch (err) {
        console.error("    ❌ MongoDB Atlas Connection Failed:", err.message);
        results.mongodbAtlas = { status: "FAIL", error: err.message };
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 2: Gmail SMTP Authentication & Live Test Dispatch
    // ─────────────────────────────────────────────────────────────
    console.log("\n>>> [2/4] Testing Gmail SMTP Authentication & Live Dispatch...");
    try {
        const transporter = emailService.getTransporter();
        console.log(`    Verifying SMTP credentials for ${process.env.EMAIL_USER} via ${process.env.EMAIL_HOST}:${process.env.SMTP_PORT}...`);
        
        const verifyOk = await transporter.verify();
        console.log("    ✔ SMTP Transporter Handshake Verified:", verifyOk);

        const testSubject = `PixelMatch Live SMTP Test - ${new Date().toISOString()}`;
        console.log(`    Sending real verification email to ${process.env.EMAIL_USER}...`);

        const sendInfo = await emailService.sendEmail({
            to: process.env.EMAIL_USER,
            subject: testSubject,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; color: #333; max-width: 600px; border: 1px solid #e0e7ff; border-radius: 8px;">
                    <h2 style="color: #4f46e5; margin-top: 0;">PixelMatch Live SMTP Verification</h2>
                    <p>This is a live transactional email dispatched from the PixelMatch backend to verify Gmail SMTP delivery.</p>
                    <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
                        <tr><td style="padding: 6px; font-weight: bold;">Timestamp:</td><td style="padding: 6px;">${new Date().toISOString()}</td></tr>
                        <tr><td style="padding: 6px; font-weight: bold;">SMTP Host:</td><td style="padding: 6px;">${process.env.EMAIL_HOST}</td></tr>
                        <tr><td style="padding: 6px; font-weight: bold;">Environment:</td><td style="padding: 6px;">${process.env.NODE_ENV}</td></tr>
                    </table>
                    <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 12px; margin-top: 15px; border-radius: 4px;">
                        <span style="color: #065f46; font-weight: bold;">✔ All SMTP credentials and TLS handshake verified.</span>
                    </div>
                </div>
            `,
            text: "PixelMatch Live SMTP Verification successful."
        });

        console.log("    ✔ Live Email Delivered to Gmail!");
        console.log("    Message ID:", sendInfo.messageId);
        console.log("    Accepted Recipients:", sendInfo.accepted);

        results.smtpGmail = {
            status: "PASS",
            messageId: sendInfo.messageId,
            accepted: sendInfo.accepted,
            response: sendInfo.response
        };
    } catch (err) {
        console.error("    ❌ Gmail SMTP Delivery Failed:", err.message);
        results.smtpGmail = { status: "FAIL", error: err.message };
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 3: Groq AI SDK Live Inference
    // ─────────────────────────────────────────────────────────────
    console.log("\n>>> [3/4] Testing Groq AI API Inference via groq-sdk...");
    try {
        if (!process.env.GROQ_API_KEY) {
            throw new Error("GROQ_API_KEY is not defined in environment.");
        }

        console.log(`    Initializing Groq client with key: ${process.env.GROQ_API_KEY.slice(0, 8)}...`);
        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

        const model = "openai/gpt-oss-20b";
        console.log(`    Sending chat completion request (model: ${model})...`);
        const completion = await groq.chat.completions.create({
            messages: [
                {
                    role: "system",
                    content: "You are the PixelMatch AI Assistant. Respond in one concise sentence."
                },
                {
                    role: "user",
                    content: "Generate an encouraging tagline for elite photographers on PixelMatch."
                }
            ],
            model,
            temperature: 0.5,
            max_tokens: 60
        });

        const reply = completion.choices[0]?.message?.content;
        console.log("    ✔ Groq AI Response Received!");
        console.log("    Model:", completion.model);
        console.log("    Output:", reply);
        console.log("    Usage:", completion.usage);

        results.groqAI = {
            status: "PASS",
            model: completion.model,
            reply: reply?.trim(),
            usage: completion.usage
        };
    } catch (err) {
        console.error("    ❌ Groq AI Inference Failed:", err.message);
        results.groqAI = { status: "FAIL", error: err.message };
    }

    // ─────────────────────────────────────────────────────────────
    // TEST 4: Live OTP Generation & Email Delivery Workflow
    // ─────────────────────────────────────────────────────────────
    console.log("\n>>> [4/4] Testing Live Auth OTP Password Reset Flow on Atlas...");
    try {
        const User = require("../models/User");
        
        // Ensure test user exists in Atlas
        const testEmail = process.env.EMAIL_USER;
        let testUser = await User.findOne({ email: testEmail });
        if (!testUser) {
            console.log(`    Creating test user in Atlas: ${testEmail}...`);
            testUser = await User.create({
                name: "PixelMatch Live Tester",
                email: testEmail,
                password: "TempPassword123!",
                role: "client",
                isVerified: true
            });
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const expiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        testUser.resetPasswordOtp = otp;
        testUser.resetPasswordOtpExpires = expiry;
        await testUser.save();

        console.log(`    Generated OTP ${otp} for ${testEmail}. Sending OTP email via live Gmail...`);
        const otpInfo = await emailService.sendEmail({
            to: testEmail,
            subject: "Your PixelMatch Password Reset Verification Code",
            html: `
                <div style="font-family: Arial, sans-serif; padding: 25px; color: #333; max-width: 500px; border: 1px solid #e2e8f0; border-radius: 8px;">
                    <h2 style="color: #4f46e5; margin-top: 0;">Password Reset Code</h2>
                    <p>We received a password reset request for your PixelMatch account.</p>
                    <div style="background-color: #f8fafc; border: 2px dashed #6366f1; border-radius: 8px; text-align: center; padding: 15px; margin: 20px 0;">
                        <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #4338ca;">${otp}</span>
                    </div>
                    <p style="font-size: 13px; color: #64748b;">This OTP code will expire in 10 minutes. If you did not request this, you can safely ignore this email.</p>
                </div>
            `,
            text: `Your PixelMatch verification code is: ${otp}`
        });

        console.log("    ✔ Live Password Reset OTP Email Sent Successfully!");
        console.log("    Message ID:", otpInfo.messageId);

        results.endToEndOtpFlow = {
            status: "PASS",
            user: testEmail,
            otpGenerated: otp,
            messageId: otpInfo.messageId
        };
    } catch (err) {
        console.error("    ❌ End-to-End OTP Flow Failed:", err.message);
        results.endToEndOtpFlow = { status: "FAIL", error: err.message };
    }

    console.log("\n============================================================");
    console.log("                   SUMMARY OF RESULTS                       ");
    console.log("============================================================");
    console.log(JSON.stringify(results, null, 2));

    await mongoose.disconnect();
    console.log("\nDisconnected from MongoDB Atlas.");
    return results;
}

runLiveCredentialTests()
    .then((results) => {
        const anyFailed = Object.values(results).some(r => r.status === "FAIL");
        process.exit(anyFailed ? 1 : 0);
    })
    .catch((err) => {
        console.error("Unhandled error:", err);
        process.exit(1);
    });
