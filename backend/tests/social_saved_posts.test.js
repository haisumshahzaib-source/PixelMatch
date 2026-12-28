// ============================================================
// PixelMatch - Follow lists, people suggestions, Saved (bookmarks)
// and deleting a single post.
// Run: node tests/social_saved_posts.test.js (throwaway MongoDB only)
// ============================================================

process.env.CLOUDINARY_CLOUD_NAME = ""; // never touch real storage
process.env.CLOUDINARY_API_KEY = "";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const app = require("../server");
const User = require("../models/User");
const Post = require("../models/Post");
const PhotographerProfile = require("../models/PhotographerProfile");
const Notification = require("../models/Notification");
const { _storageIdFromUrl } = require("../controllers/post.controller");

describe("Follow lists, suggestions, Saved and post delete", () => {
  const ts = Date.now();
  const secret = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  const auth = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: u._id, role: u.role }, secret, { expiresIn: "1h" })}` });
  const users = [];
  let client, photog, other, profile, post, otherPost;

  before(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGODB_URI);
    const mk = async (tag, role) => {
      const u = await User.create({ fullName: `SSP ${tag} ${ts}`, email: `ssp_${tag}_${ts}@test.com`, password: "password123", role, isEmailVerified: true });
      users.push(u);
      return u;
    };
    client = await mk("client", "client");
    photog = await mk("photog", "photographer");
    other = await mk("other", "photographer");
    profile = await PhotographerProfile.create({ user: photog._id, bio: "Weddings", location: { city: "Lahore", country: "Pakistan" } });
    photog.photographerProfile = profile._id;
    await photog.save();
    post = await Post.create({ author: photog._id, imageUrl: "https://images.example.com/a.jpg", caption: "first" });
    otherPost = await Post.create({ author: photog._id, imageUrl: "https://images.example.com/b.jpg", caption: "second" });
  });

  after(async () => {
    const ids = users.map((u) => u._id);
    await Post.deleteMany({ author: { $in: ids } });
    await Notification.deleteMany({ $or: [{ recipient: { $in: ids } }, { sender: { $in: ids } }] });
    await PhotographerProfile.deleteMany({ user: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  });

  it("a followed person shows up in my Following list and counts", async () => {
    const f = await request(app).post(`/api/v1/users/${photog._id}/follow`).set(auth(client)).send({});
    assert.strictEqual(f.status, 200, f.text);
    assert.strictEqual(f.body.data.counts.following, 1);

    const following = await request(app).get("/api/v1/users/me/following").set(auth(client));
    assert.strictEqual(following.status, 200);
    assert.deepStrictEqual(following.body.data.map((p) => String(p._id)), [String(photog._id)]);
    assert.strictEqual(following.body.data[0].isFollowing, true);

    const social = await request(app).get("/api/v1/users/me/social").set(auth(client));
    assert.strictEqual(social.body.data.counts.following, 1);

    // ...and I appear in their Followers list (viewable via their id)
    const theirs = await request(app).get(`/api/v1/users/${photog._id}/followers`).set(auth(other));
    assert.deepStrictEqual(theirs.body.data.map((p) => String(p._id)), [String(client._id)]);

    const un = await request(app).delete(`/api/v1/users/${photog._id}/follow`).set(auth(client));
    assert.strictEqual(un.body.data.counts.following, 0);
    const after = await request(app).get("/api/v1/users/me/following").set(auth(client));
    assert.strictEqual(after.body.data.length, 0);
  });

  it("suggestions list other people, searchable by name, never me", async () => {
    const all = await request(app).get("/api/v1/users/suggestions").set(auth(client));
    assert.strictEqual(all.status, 200, all.text);
    const ids = all.body.data.map((p) => String(p._id));
    assert.ok(!ids.includes(String(client._id)));
    const q = await request(app).get(`/api/v1/users/suggestions?q=${encodeURIComponent(`SSP photog ${ts}`)}`).set(auth(client));
    assert.deepStrictEqual(q.body.data.map((p) => String(p._id)), [String(photog._id)]);
    assert.strictEqual(q.body.data[0].isFollowing, false);
    // regex characters are treated literally
    const weird = await request(app).get("/api/v1/users/suggestions?q=.*(").set(auth(client));
    assert.strictEqual(weird.status, 200);
  });

  it("saves and unsaves a photographer (by profile id or user id)", async () => {
    const s = await request(app).post(`/api/v1/users/me/saved/photographers/${photog._id}`).set(auth(client)).send({});
    assert.strictEqual(s.status, 200, s.text);
    assert.match(s.body.message, /Profile > Saved/);
    assert.deepStrictEqual(s.body.data.ids.photographers, [String(profile._id)]);

    const again = await request(app).post(`/api/v1/users/me/saved/photographers/${profile._id}`).set(auth(client)).send({});
    assert.deepStrictEqual(again.body.data.ids.photographers, [String(profile._id)], "no duplicates");

    const list = await request(app).get("/api/v1/users/me/saved").set(auth(client));
    assert.strictEqual(list.status, 200);
    assert.strictEqual(list.body.data.photographers.length, 1);
    assert.strictEqual(list.body.data.photographers[0].user.fullName, photog.fullName);

    const rm = await request(app).delete(`/api/v1/users/me/saved/photographers/${profile._id}`).set(auth(client));
    assert.deepStrictEqual(rm.body.data.ids.photographers, []);

    const missing = await request(app).post(`/api/v1/users/me/saved/photographers/${new mongoose.Types.ObjectId()}`).set(auth(client)).send({});
    assert.strictEqual(missing.status, 404);
  });

  it("saved lists are private (not exposed in /auth/me or public profiles)", async () => {
    await request(app).post(`/api/v1/users/me/saved/posts/${post._id}`).set(auth(client)).send({});
    const pub = await request(app).get(`/api/v1/users/public/${client._id}`);
    assert.ok(!JSON.stringify(pub.body).includes("savedPosts"));
    const me = await request(app).get("/api/v1/auth/me").set(auth(client));
    assert.ok(!JSON.stringify(me.body).includes("savedPosts"));
  });

  it("saves posts; the list shows them newest first", async () => {
    await request(app).post(`/api/v1/users/me/saved/posts/${otherPost._id}`).set(auth(client)).send({});
    const list = await request(app).get("/api/v1/users/me/saved").set(auth(client));
    assert.deepStrictEqual(list.body.data.posts.map((p) => String(p._id)), [String(otherPost._id), String(post._id)]);
    assert.strictEqual(list.body.data.posts[0].author.fullName, photog.fullName);
  });

  it("only the author can delete a post; deleting removes it from Saved", async () => {
    const forbidden = await request(app).delete(`/api/v1/posts/${post._id}`).set(auth(other));
    assert.strictEqual(forbidden.status, 403);
    assert.strictEqual(forbidden.body.message, "You can only delete your own posts.");

    const noAuth = await request(app).delete(`/api/v1/posts/${post._id}`);
    assert.strictEqual(noAuth.status, 401);

    const del = await request(app).delete(`/api/v1/posts/${post._id}`).set(auth(photog));
    assert.strictEqual(del.status, 200, del.text);
    assert.strictEqual(await Post.countDocuments({ _id: post._id }), 0);
    assert.strictEqual(await Post.countDocuments({ _id: otherPost._id }), 1, "other posts untouched");

    const list = await request(app).get("/api/v1/users/me/saved").set(auth(client));
    assert.deepStrictEqual(list.body.data.posts.map((p) => String(p._id)), [String(otherPost._id)]);

    const mine = await request(app).get(`/api/v1/posts/user/${photog._id}`);
    assert.deepStrictEqual(mine.body.data.map((p) => String(p._id)), [String(otherPost._id)]);

    const gone = await request(app).delete(`/api/v1/posts/${post._id}`).set(auth(photog));
    assert.strictEqual(gone.status, 404);
    const savedGone = await request(app).post(`/api/v1/users/me/saved/posts/${post._id}`).set(auth(client)).send({});
    assert.strictEqual(savedGone.status, 404);
  });

  it("works out the storage id of uploaded images only", () => {
    assert.strictEqual(_storageIdFromUrl("https://res.cloudinary.com/demo/image/upload/v1712/pixelmatch/posts/abc123.jpg"), "pixelmatch/posts/abc123");
    assert.strictEqual(_storageIdFromUrl("http://192.168.1.9:5000/uploads/pixelmatch/posts/1f2e.jpg"), "1f2e.jpg");
    assert.strictEqual(_storageIdFromUrl("https://images.unsplash.com/photo-1"), null);
    assert.strictEqual(_storageIdFromUrl(null), null);
  });
});
