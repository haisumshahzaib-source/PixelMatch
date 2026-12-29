const ai = require('./aiService');
const { getMessaging } = require('firebase-admin/messaging');

async function checkAI() {
  const state = await ai.health();
  if (!state.detector?.available) throw Error("Detector not ready");
  const img = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAIAAABMXPacAAAAz0lEQVR42u3RQQ0AIAwAsYGVaeWPNOTwYzZY0lNwScc7OzqX67b+nyEAAAQAgAAAEAAAAgBAAAAIAAABACAAAAQAgAAAEAAAAgBAAAAIAAABACAAAAQAgAAAEAAAAgBAAAAIAAABACAAAAQAgAAAEAAAAgBAAAAIAAABAABAAAAIAAABACAAAAQAgAAAEAAAAgBAAAAIAAABACAAAAQAgAAAEAAAAgBAAAAIAAABACAAAAQAgAAAEAAAAgBAAAAIAAABACAAAAQAgAAAEIAPKjJLBP8oHbLvAAAAAElFTkSuQmCC','base64');
  const features = await ai.analyzeBuffer(img,{filename:'check.png',mimeType:'image/png'});
  if (!features.dominantColors.length) throw Error("Missing palette");
  const ref = {tags:features.tags,dominantColors:features.dominantColors};
  const ranked = await ai.recommend({referenceFeatures:ref,candidatePortfolios:[{photographerId:'demo',images:[ref]}]});
  if (ranked.results?.length !== 1) throw Error("Expected one ranking");
  console.log('[demo-check] YOLO, image analysis and recommendation passed');
}

module.exports = function runChecks() {
  checkAI().catch(e=>console.warn('[demo-check] AI failed',e.code || e.name));
  getMessaging().send({topic:'pixelmatch-dry-run',data:{check:'true'}},true)
    .then(()=>console.log('[demo-check] FCM dry run passed'))
    .catch(e=>console.warn('[demo-check] FCM dry run failed',e.code || e.name));
};
