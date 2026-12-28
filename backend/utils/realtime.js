// ============================================================
// PixelMatch - Socket.IO handle for code that has no `req`
// (models, background services). Set once at server start.
// ============================================================

let io = null;

module.exports = {
  setIo(instance) { io = instance; },
  getIo() { return io; },
};
