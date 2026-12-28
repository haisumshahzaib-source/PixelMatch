// ============================================================
// PixelMatch - Direct Chat Real-Time E2E (client <-> photographer)
//
// Boots a real HTTP + Socket.IO server and connects real socket.io
// clients, then proves over the wire:
//   live delivery, ✓ sent / ✓✓ delivered / blue ✓✓ read receipts,
//   offline → delivered on reconnect, image messages, strict ordering
//   under concurrency, idempotent retries, REST sends reaching sockets,
//   typing + presence, unread counts, and the photographer profile gate.
//
// Run: node tests/conversation_realtime.test.js
// Uses a throwaway local DB (pixelmatch_chat_rt_test), dropped on exit.
// ============================================================

process.env.JWT_SECRET = "rt_test_secret";
process.env.JWT_ACCESS_SECRET = "rt_test_secret";

const http = require("http");
const assert = require("assert");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const { io: ioClient } = require("socket.io-client");

const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const chatSocket = require("../sockets/chat.socket");
const chatController = require("../controllers/chat.controller");
const { ROLES } = require("../utils/constants");

const DB_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/pixelmatch_chat_rt_test";

let server, io, port;
const sockets = [];
let passed = 0;

const test = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tokenFor = (u) => jwt.sign({ id: u._id.toString() }, process.env.JWT_SECRET);

function connect(user) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://localhost:${port}`, {
      transports: ["websocket"],
      auth: { token: tokenFor(user) },
      forceNew: true,
      reconnection: false,
    });
    sockets.push(s);
    s.once("connect", () => resolve(s));
    s.once("connect_error", reject);
  });
}

const emitAck = (s, event, payload) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`ack timeout: ${event}`)), 5000);
    s.emit(event, payload, (res) => { clearTimeout(t); resolve(res); });
  });

const nextEvent = (s, event, predicate = () => true, timeout = 5000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => { s.off(event, handler); reject(new Error(`timeout waiting for ${event}`)); }, timeout);
    function handler(data) {
      if (!predicate(data)) return;
      clearTimeout(t);
      s.off(event, handler);
      resolve(data);
    }
    s.on(event, handler);
  });

const noEvent = (s, event, ms = 400) =>
  new Promise((resolve, reject) => {
    const handler = (d) => { s.off(event, handler); reject(new Error(`unexpected ${event}: ${JSON.stringify(d).slice(0, 120)}`)); };
    s.on(event, handler);
    setTimeout(() => { s.off(event, handler); resolve(); }, ms);
  });

const mockRes = () => {
  let status = 200, body = null;
  return { status(c) { status = c; return this; }, json(b) { body = b; return this; }, get code() { return status; }, get body() { return body; } };
};

(async () => {
  await mongoose.connect(DB_URI);
  await mongoose.connection.dropDatabase();
  await Message.syncIndexes();

  // ── Real server ─────────────────────────────────────────────────────────
  const app = express();
  server = http.createServer(app);
  io = new Server(server, { cors: { origin: "*" } });
  app.set("io", io);
  chatSocket(io);
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;

  // ── Accounts: a client and a photographer with a complete profile ───────
  const client = await User.create({ fullName: "Ali Client", email: "c@rt.test", password: "Password123", role: ROLES.CLIENT });
  const photog = await User.create({
    fullName: "Sara Photo", email: "p@rt.test", password: "Password123", role: ROLES.PHOTOGRAPHER, avatar: "https://x/a.png",
  });
  const profile = await PhotographerProfile.create({
    user: photog._id,
    bio: "Wedding and portrait photographer in Lahore for six years.",
    categories: ["Wedding"], location: { city: "Lahore", country: "Pakistan" },
    packages: [{ title: "Day", price: 1000 }],
    equipment: [{ name: "Sony A7 IV", category: "Camera Body" }],
    portfolio: [{ url: "https://x/p.jpg" }],
  });
  photog.photographerProfile = profile._id;
  await photog.save();
  const conv = await Conversation.create({ participants: [client._id, photog._id] });
  const convId = conv._id.toString();

  console.log("Live messaging + receipts");
  const A = await connect(client);   // client
  let B = await connect(photog);     // photographer

  await test("both sides join the conversation room", async () => {
    assert.strictEqual((await emitAck(A, "join_conversation", { conversationId: convId })).success, true);
    assert.strictEqual((await emitAck(B, "join_conversation", { conversationId: convId })).success, true);
  });

  let firstMsg;
  await test("A → B arrives live; recipient online so it is delivered immediately", async () => {
    const arrival = nextEvent(B, "message_received", (m) => m.clientMessageId === "a1");
    const ack = await emitAck(A, "send_conversation_message", { conversationId: convId, content: "Hi Sara!", clientMessageId: "a1" });
    assert.strictEqual(ack.success, true);
    const got = await arrival;
    assert.strictEqual(got.content, "Hi Sara!");
    assert.strictEqual(got.sender._id, client._id.toString());
    assert.ok(Number.isInteger(got.seq) && got.seq >= 1, "has seq");
    assert.ok(got.deliveredTo.map(String).includes(photog._id.toString()), "delivered to online recipient");
    assert.strictEqual(got.readBy.length, 0, "not read yet");
    firstMsg = got;
  });

  await test("B reads it → A gets conversation:read live (blue ticks)", async () => {
    const readEvt = nextEvent(A, "conversation:read", (e) => e.readerId === photog._id.toString());
    const ack = await emitAck(B, "conversation:read", { conversationId: convId });
    assert.strictEqual(ack.success, true);
    await readEvt;
    const stored = await Message.findById(firstMsg._id);
    assert.ok(stored.readBy.map(String).includes(photog._id.toString()));
  });

  await test("sender does not get a read event for their own reading", async () => {
    const quiet = noEvent(B, "conversation:read");
    await emitAck(A, "conversation:read", { conversationId: convId }); // nothing from B to read
    await quiet;
  });

  await test("typing indicator reaches the other side only", async () => {
    const typing = nextEvent(B, "conversation:typing");
    const selfQuiet = noEvent(A, "conversation:typing", 300);
    A.emit("conversation:typing", { conversationId: convId, isTyping: true });
    const evt = await typing;
    assert.strictEqual(evt.userId, client._id.toString());
    assert.strictEqual(evt.isTyping, true);
    await selfQuiet;
  });

  console.log("Offline delivery + presence");
  await test("presence: A watching B sees online, then offline", async () => {
    const res = await emitAck(A, "presence:watch", { userId: photog._id.toString() });
    assert.strictEqual(res.online, true);
    const off = nextEvent(A, "presence:update", (e) => e.userId === photog._id.toString() && e.online === false);
    B.disconnect();
    await off;
  });

  let offlineMsgId;
  await test("message to offline B is only ✓ sent (not delivered)", async () => {
    const ack = await emitAck(A, "send_conversation_message", { conversationId: convId, content: "Are you free Friday?", clientMessageId: "a2" });
    assert.strictEqual(ack.success, true);
    assert.strictEqual(ack.data.deliveredTo.length, 0);
    offlineMsgId = ack.data._id;
  });

  await test("B reconnects → A gets conversation:delivered + presence online", async () => {
    const delivered = nextEvent(A, "conversation:delivered", (e) => e.conversationId === convId);
    const online = nextEvent(A, "presence:update", (e) => e.online === true);
    B = await connect(photog);
    await Promise.all([delivered, online]);
    const stored = await Message.findById(offlineMsgId);
    assert.ok(stored.deliveredTo.map(String).includes(photog._id.toString()));
  });

  await test("unread count tracked, and cleared when B opens the chat", async () => {
    let c = await Conversation.findById(convId);
    assert.strictEqual(c.unreadCounts.get(photog._id.toString()), 1);
    const readEvt = nextEvent(A, "conversation:read");
    await emitAck(B, "join_conversation", { conversationId: convId }); // opening = reading
    await readEvt;
    c = await Conversation.findById(convId);
    assert.strictEqual(c.unreadCounts.get(photog._id.toString()), 0);
  });

  console.log("Images");
  await test("photographer sends a photo; client receives it with the URL", async () => {
    const arrival = nextEvent(A, "message_received", (m) => m.clientMessageId === "img1");
    const ack = await emitAck(B, "send_conversation_message", {
      conversationId: convId, clientMessageId: "img1", messageType: "image", content: "",
      attachment: { url: "https://res.cloudinary.com/demo/image/upload/sample.jpg", publicId: "sample", fileName: "s.jpg" },
    });
    assert.strictEqual(ack.success, true, ack.message);
    const got = await arrival;
    assert.strictEqual(got.messageType, "image");
    assert.strictEqual(got.attachment.url, "https://res.cloudinary.com/demo/image/upload/sample.jpg");
  });

  await test("image without a valid https URL is rejected", async () => {
    const ack = await emitAck(B, "send_conversation_message", {
      conversationId: convId, clientMessageId: "img_bad", messageType: "image", attachment: { url: "javascript:alert(1)" },
    });
    assert.strictEqual(ack.success, false);
    assert.strictEqual(ack.status, 400);
  });

  await test("upload endpoint returns a URL usable for an image message", async () => {
    process.env.CLOUDINARY_CLOUD_NAME = ""; // offline stub
    const res = mockRes();
    await chatController.uploadChatImage(
      { user: client, body: { conversationId: convId }, file: { buffer: Buffer.from("x") } }, res);
    assert.strictEqual(res.code, 201);
    // Offline (no Cloudinary) the file is stored locally and served from /uploads/
    const url = res.body.data.url;
    assert.ok(/^https:\/\//.test(url) || /^http:\/\/[^/]+\/uploads\//.test(url), url);

    // ...and that URL is accepted for an image message
    const ack = await emitAck(A, "send_conversation_message", {
      conversationId: convId, messageType: "image", content: "", clientMessageId: "local-upload-1",
      attachment: { url },
    });
    assert.strictEqual(ack.success, true, JSON.stringify(ack));
  });

  console.log("Ordering + idempotency");
  await test("50 concurrent messages from both sides: unique, gap-free seq; history strictly ordered", async () => {
    const sends = [];
    for (let i = 0; i < 25; i++) {
      sends.push(emitAck(A, "send_conversation_message", { conversationId: convId, content: `A${i}`, clientMessageId: `ca${i}` }));
      sends.push(emitAck(B, "send_conversation_message", { conversationId: convId, content: `B${i}`, clientMessageId: `cb${i}` }));
    }
    const acks = await Promise.all(sends);
    assert.ok(acks.every((a) => a.success), "all sends ok");

    const res = mockRes();
    await chatController.getMessages({ user: client, params: { conversationId: convId }, query: {} }, res);
    const list = res.body.data;
    const seqs = list.map((m) => m.seq);
    assert.strictEqual(new Set(seqs).size, seqs.length, "seq unique");
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1], cur = list[i];
      const t = new Date(prev.createdAt) - new Date(cur.createdAt);
      assert.ok(t < 0 || (t === 0 && prev.seq < cur.seq), `order broken at ${i}`);
    }
    // per-sender order preserved
    const aOrder = list.filter((m) => /^A\d+$/.test(m.content)).map((m) => +m.content.slice(1));
    assert.deepStrictEqual(aOrder, [...aOrder].sort((x, y) => x - y));
    const sorted = [...seqs].sort((x, y) => x - y);
    sorted.forEach((s, i) => { if (i) assert.strictEqual(s, sorted[i - 1] + 1, "gap-free"); });
  });

  await test("retrying the same clientMessageId does not duplicate", async () => {
    const one = await emitAck(A, "send_conversation_message", { conversationId: convId, content: "retry me", clientMessageId: "dup1" });
    const two = await emitAck(A, "send_conversation_message", { conversationId: convId, content: "retry me", clientMessageId: "dup1" });
    assert.strictEqual(one.data._id, two.data._id);
    assert.strictEqual(await Message.countDocuments({ conversation: convId, clientMessageId: "dup1" }), 1);
  });

  console.log("Web (REST) path");
  await test("REST send (no clientMessageId) reaches the socket peer live, twice in a row", async () => {
    for (const text of ["from web 1", "from web 2"]) {
      const arrival = nextEvent(B, "message_received", (m) => m.content === text);
      const res = mockRes();
      await chatController.sendMessage(
        { user: client, body: { conversationId: convId, content: text }, app: { get: () => io } }, res);
      assert.strictEqual(res.code, 201, JSON.stringify(res.body));
      await arrival;
    }
  });

  await test("inbox:update reaches the recipient's user room", async () => {
    const inbox = nextEvent(B, "inbox:update", (e) => String(e.conversationId) === convId && e.unreadDelta === 1);
    await emitAck(A, "send_conversation_message", { conversationId: convId, content: "ping", clientMessageId: "inb1" });
    await inbox;
  });

  console.log("Security + profile gate");
  await test("a stranger cannot join or send", async () => {
    const stranger = await User.create({ fullName: "X", email: "x@rt.test", password: "Password123", role: ROLES.CLIENT });
    const S = await connect(stranger);
    const j = await emitAck(S, "join_conversation", { conversationId: convId });
    assert.strictEqual(j.success, false);
    const s = await emitAck(S, "send_conversation_message", { conversationId: convId, content: "hi", clientMessageId: "s1" });
    assert.strictEqual(s.success, false);
  });

  await test("photographer with an incomplete profile gets PROFILE_INCOMPLETE", async () => {
    await PhotographerProfile.updateOne({ _id: profile._id }, { $set: { equipment: [] } });
    const ack = await emitAck(B, "send_conversation_message", { conversationId: convId, content: "x", clientMessageId: "gate1" });
    assert.strictEqual(ack.success, false);
    assert.strictEqual(ack.code, "PROFILE_INCOMPLETE");
    assert.ok(ack.completeness.missing.includes("equipment"));
  });

  console.log(`\n${passed} passed`);
})()
  .catch((err) => {
    console.error("\n✗ FAILED:", err.stack || err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    sockets.forEach((s) => s.connected && s.disconnect());
    if (io) io.close();
    try { await mongoose.connection.dropDatabase(); } catch (_) {}
    await mongoose.disconnect();
    setTimeout(() => process.exit(process.exitCode || 0), 200);
  });
