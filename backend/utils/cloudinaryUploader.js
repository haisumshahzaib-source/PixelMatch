// ============================================================
// PixelMatch - Cloudinary Uploader Utility
// Uploads media files (portfolio, avatars, attachments) to Cloudinary.
// ============================================================

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const cloudinary = require("../config/cloudinary");

const uploadToCloudinary = async (file, folder, height, quality) => {
    const options = { folder, resource_type: "auto" };
    if (height) options.height = height;
    if (quality) options.quality = quality;

    return await cloudinary.uploader.upload(file.tempFilePath || file.path, options);
};

const deleteFromCloudinary = async (publicId) => {
    if (
        process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
    ) {
        return await cloudinary.uploader.destroy(publicId);
    }
    // Local fallback deletion if stored on disk
    try {
        const publicDir = path.join(__dirname, "../public/uploads");
        const findAndUnlink = (dir) => {
            if (!fs.existsSync(dir)) return false;
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    if (findAndUnlink(fullPath)) return true;
                } else if (entry.name === publicId || entry.name.startsWith(publicId)) {
                    fs.unlinkSync(fullPath);
                    return true;
                }
            }
            return false;
        };
        findAndUnlink(publicDir);
    } catch (err) {}
    return { result: "ok" };
};

/**
 * Get active non-internal LAN IPv4 address (e.g. 192.168.1.9)
 */
function getLocalLanIp() {
    // Skip virtual adapters (WSL/Hyper-V "vEthernet", Docker, VirtualBox, VMware):
    // phones on the Wi-Fi cannot reach those addresses, so image URLs would break.
    const VIRTUAL = /(vethernet|wsl|hyper-v|docker|virtualbox|vmware|vbox|loopback|tailscale|zerotier)/i;
    const candidates = [];
    for (const [name, nets] of Object.entries(os.networkInterfaces())) {
        if (VIRTUAL.test(name)) continue;
        for (const net of nets || []) {
            if (net.family === "IPv4" && !net.internal) candidates.push(net.address);
        }
    }
    // Prefer typical home/office LAN ranges.
    const rank = (ip) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
    candidates.sort((a, b) => rank(a) - rank(b));
    return candidates[0] || "127.0.0.1";
}

const streamUploadToCloudinary = (buffer, folder = "pixelmatch/uploads", height, quality) => {
    return new Promise((resolve, reject) => {
        // If Cloudinary credentials are fully configured, use Cloudinary
        if (
            process.env.CLOUDINARY_CLOUD_NAME &&
            process.env.CLOUDINARY_API_KEY &&
            process.env.CLOUDINARY_API_SECRET
        ) {
            const options = { folder, resource_type: "auto" };
            if (height) options.height = height;
            if (quality) options.quality = quality;
            
            const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
                if (result) {
                    console.log(`[Cloudinary] Successfully uploaded file to: ${result.secure_url}`);
                    resolve(result);
                } else {
                    console.error("[Cloudinary] Upload error:", error);
                    reject(error);
                }
            });
            stream.end(buffer);
            return;
        }

        if (process.env.NODE_ENV === "production") {
            throw new Error("Cloudinary is required in production; local upload storage is disabled.");
        }

        // ── Local Disk Storage Fallback for development/test only ──
        try {
            console.warn("⚠️ Cloudinary credentials missing. Persisting actual uploaded file to public/uploads directory.");
            const safeFolder = folder.replace(/[^a-zA-Z0-9_\-\/]/g, "").replace(/\.\./g, "");
            const uploadDir = path.join(__dirname, "../public/uploads", safeFolder);
            fs.mkdirSync(uploadDir, { recursive: true });

            const filename = `${crypto.randomUUID()}.jpg`;
            const filePath = path.join(uploadDir, filename);
            fs.writeFileSync(filePath, buffer);

            const lanIp = process.env.SERVER_LAN_IP || getLocalLanIp();
            const port = process.env.PORT || 5000;
            const baseUrl = process.env.PUBLIC_URL || `http://${lanIp}:${port}`;
            const relativePath = `uploads/${safeFolder}/${filename}`.replace(/\\/g, "/");
            const fileUrl = `${baseUrl}/${relativePath}`;

            console.log(`[UploadStorage] File saved: ${filePath} -> Accessible at: ${fileUrl}`);
            return resolve({
                secure_url: fileUrl,
                url: fileUrl,
                public_id: filename,
            });
        } catch (err) {
            console.error("[UploadStorage] Local file save failed:", err);
            return reject(err);
        }
    });
};

module.exports = { uploadToCloudinary, deleteFromCloudinary, streamUploadToCloudinary };
