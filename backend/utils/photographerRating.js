// ============================================================
// PixelMatch - Photographer rating
// One number for a photographer: the average of every review shown on
// their profile (booking reviews + published testimonials), so the rating
// on a feed card always matches what people read on the profile.
// ============================================================

const mongoose = require("mongoose");

async function recomputePhotographerRating(photographerUserId) {
  if (!photographerUserId) return null;
  const Review = require("../models/Review");
  const Testimonial = require("../models/Testimonial");
  const PhotographerProfile = require("../models/PhotographerProfile");
  const id = new mongoose.Types.ObjectId(String(photographerUserId));

  const [reviews, testimonials] = await Promise.all([
    Review.find({ target: id }).select("rating").lean(),
    Testimonial.find({ photographer: id, isApproved: true }).select("rating").lean(),
  ]);
  const ratings = [...reviews, ...testimonials]
    .map((r) => Number(r.rating))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const total = ratings.length;
  const average = total ? Number((ratings.reduce((a, b) => a + b, 0) / total).toFixed(1)) : 0;

  await PhotographerProfile.updateOne({ user: id }, { $set: { averageRating: average, totalReviews: total } });
  return { averageRating: average, totalReviews: total };
}

module.exports = { recomputePhotographerRating };
