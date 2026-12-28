// ============================================================
// PixelMatch - API Router Index
// Consolidates all feature router modules into a single entry router.
// ============================================================

const express = require("express");
const router = express.Router();

const authRoutes = require("./auth.routes");
const userRoutes = require("./user.routes");
const photographerRoutes = require("./photographer.routes");
const bookingRoutes = require("./booking.routes");
const freelancerRoutes = require("./freelancer.routes");
const chatRoutes = require("./chat.routes");
const paymentRoutes = require("./payment.routes");
const reviewRoutes = require("./review.routes");
const notificationRoutes = require("./notification.routes");
const testimonialRoutes = require("./testimonial.routes");
const complaintRoutes = require("./complaint.routes");
const categoryRoutes = require("./category.routes");
const adminRoutes = require("./admin.routes");
const printStoreRoutes = require("./printStore.routes");
const moodBoardRoutes = require("./moodBoard.routes");
const aiRoutes = require("./ai.routes");
const postRoutes = require("./post.routes");
const locationRoutes = require("./location.routes");
const albumRoutes = require("./album.routes");

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/user", userRoutes);
router.use("/photographers", photographerRoutes);
router.use("/bookings", bookingRoutes);
router.use("/freelancers", freelancerRoutes);
router.use("/chat", chatRoutes);
router.use("/payments", paymentRoutes);
router.use("/reviews", reviewRoutes);
router.use("/notifications", notificationRoutes);
router.use("/testimonials", testimonialRoutes);
router.use("/complaints", complaintRoutes);
router.use("/categories", categoryRoutes);
router.use("/admin", adminRoutes);
router.use("/print-store", printStoreRoutes);
router.use("/moodboards", moodBoardRoutes);
router.use("/ai", aiRoutes);
router.use("/posts", postRoutes);
router.use("/locations", locationRoutes);
router.use("/albums", albumRoutes);

module.exports = router;
