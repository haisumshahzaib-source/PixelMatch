const mongoose = require("mongoose");

const oauthAuthorizationCodeSchema = new mongoose.Schema({
  codeHash: { type: String, required: true, unique: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

module.exports = mongoose.model("OAuthAuthorizationCode", oauthAuthorizationCodeSchema);
