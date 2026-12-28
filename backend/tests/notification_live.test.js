// ============================================================
// PixelMatch - Live notifications (notification:new)
// Every newly saved notification is pushed to its recipient,
// whichever controller or service created it.
// ============================================================

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");

const Notification = require("../models/Notification");
const User = require("../models/User");
const realtime = require("../utils/realtime");
const { NOTIFICATION_TYPES } = require("../utils/constants");

describe("Live notifications", () => {
  const ts = Date.now();
  const sent = [];
  let user;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch_notification_live_test");
    }
    realtime.setIo({ to: (room) => ({ emit: (event, payload) => sent.push({ room, event, payload }) }) });
    user = await User.create({ fullName: "Notif Live", email: `nl_${ts}@test.com`, password: "password123", role: "client", isEmailVerified: true });
  });

  after(async () => {
    realtime.setIo(null);
    await Notification.deleteMany({ recipient: user._id });
    await User.deleteMany({ _id: user._id });
    await mongoose.disconnect();
  });

  it("pushes a new notification to its recipient only", async () => {
    sent.length = 0;
    const n = await Notification.create({
      recipient: user._id, type: Object.values(NOTIFICATION_TYPES)[0], title: "Hello", body: "World", data: { bookingId: "b1" },
    });
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].room, `user:${user._id}`);
    assert.strictEqual(sent[0].event, "notification:new");
    assert.strictEqual(sent[0].payload.notificationId, String(n._id));
    assert.strictEqual(sent[0].payload.title, "Hello");
    assert.deepStrictEqual(sent[0].payload.data, { bookingId: "b1" });
  });

  it("does not push again when an existing notification is updated (e.g. marked read)", async () => {
    const n = await Notification.findOne({ recipient: user._id });
    sent.length = 0;
    n.isRead = true;
    await n.save();
    assert.strictEqual(sent.length, 0);
  });

  it("still saves when no socket server is running (scripts, tests)", async () => {
    realtime.setIo(null);
    const n = await Notification.create({ recipient: user._id, type: Object.values(NOTIFICATION_TYPES)[0], title: "Quiet", body: "No io" });
    assert.ok(n._id);
  });
});
