# PixelMatch - Controller, Service, and Model Architecture Map

This document maps all 17 backend controllers and services directly to their database models, schema entities, and external integrations.

---

## 1. Controller - Service - Model Map

| Controller | Source Location | Associated Models / Schemas | External Integrations / Sockets | Primary Operations |
|---|---|---|---|---|
| **admin.controller.js** | backend/controllers/admin.controller.js | User, PhotographerProfile, Booking, Complaint, Payment, Category, AuditLog | None | Admin metrics, user bans/unbans, profile verification, category management |
| **ai.controller.js** | backend/controllers/ai.controller.js | PhotographerProfile, MoodBoard | FastAPI Microservice (http://localhost:8000), OpenAI CLIP | Image embedding, photographer recommendation, style matching |
| **auth.controller.js** | backend/controllers/auth.controller.js | User, PhotographerProfile, OTP | Google OAuth 2.0, Nodemailer, JWT | Signup, OTP verification, login, password reset, token refresh, OAuth |
| **booking.controller.js** | backend/controllers/booking.controller.js | Booking, AvailabilityCalendar, User, Notification, PhotographerProfile | Socket.IO (io.emit('booking_status_updated')) | Create booking with 24h hold, accept/reject, cancel, status transitions |
| **category.controller.js** | backend/controllers/category.controller.js | Category | None | CRUD for photography specializations (Weddings, Portraits, etc.) |
| **chat.controller.js** | backend/controllers/chat.controller.js | Conversation, Message, Channel, Booking | Socket.IO (chat.socket.js) | Channels creation, message retrieval, message history, read receipts |
| **complaint.controller.js** | backend/controllers/complaint.controller.js | Complaint, Booking, User, Notification | Socket.IO notification push | Ticket filing, dispute status tracking, admin resolution |
| **freelancer.controller.js** | backend/controllers/freelancer.controller.js | User, PhotographerProfile, Booking, FreelancerInvitation | Socket.IO invitation alerts | Marketplace search, contractor project invitations, invitation accept/reject |
| **moodBoard.controller.js** | backend/controllers/moodBoard.controller.js | MoodBoard, Booking | Cloudinary, AI microservice | Visual references upload, image tagging, AI style similarity |
| **notification.controller.js** | backend/controllers/notification.controller.js | Notification, User | Socket.IO real-time notification push | List notifications, unread count, mark as read, preferences |
| **payment.controller.js** | backend/controllers/payment.controller.js | Payment, Booking, User | Stripe / Mock Escrow Gateway | Intent creation, escrow hold, payment confirmation, contractor release, refund |
| **photographer.controller.js** | backend/controllers/photographer.controller.js | PhotographerProfile, User, AvailabilityCalendar | Socket.IO registration broadcast | Public search, category/city/price filtering, profile updates, availability |
| **post.controller.js** | backend/controllers/post.controller.js | Post, User | Cloudinary image hosting | Community feed posts, likes, comments, photographer updates |
| **printStore.controller.js** | backend/controllers/printStore.controller.js | PrintItem, Print, User, PhotographerProfile | Cloudinary image storage | Print catalog browse, pricing tiers, purchase orders, photographer prints |
| **review.controller.js** | backend/controllers/review.controller.js | Review, Booking, PhotographerProfile, User | Rating recalculation hook | Post-booking review submission, photographer rating aggregation |
| **testimonial.controller.js** | backend/controllers/testimonial.controller.js | Testimonial, PhotographerProfile, User | None | Endorsement submission, approval moderation, public profile display |
| **user.controller.js** | backend/controllers/user.controller.js | User, PhotographerProfile | Cloudinary avatar upload | Profile details, avatar update, contractor/freelancer role toggle |
| **aiService.js** | backend/services/aiService.js | None (HTTP Client) | FastAPI microservice via fetch | Circuit breaker, image buffer/url analysis, candidate ranking |

---

## 2. Model Collection & Index Inventory

| Model | Schema File | Primary Collections & Indexes | Enums & Constraints |
|---|---|---|---|
| **User** | backend/models/User.js | `users` (Index on email, role) | role: `['client', 'photographer', 'admin']` |
| **PhotographerProfile** | backend/models/PhotographerProfile.js | `photographerprofiles` (Index on user, verificationStatus, location.city) | verificationStatus: `['PENDING', 'VERIFIED', 'REJECTED']` |
| **Booking** | backend/models/Booking.js | `bookings` (Index on client, contractor, status, eventDate) | status: `['pending', 'accepted', 'rejected', 'completed', 'cancelled']` |
| **AvailabilityCalendar** | backend/models/AvailabilityCalendar.js | `availabilitycalendars` (Unique compound index on photographer) | dates.status: `['available', 'blocked', 'on-hold', 'booked']` |
| **Payment** | backend/models/Payment.js | `payments` (Index on booking, payer, payee, status) | status: `['held_in_escrow', 'released', 'refunded', 'failed']` |
| **Message** | backend/models/Message.js | `messages` (Compound index on conversation, channel, createdAt) | Idempotent message seq ordering |
| **Channel** | backend/models/Channel.js | `channels` (Index on bookingId, channelType) | channelType: `['CLIENT', 'TEAM']` |
| **Conversation** | backend/models/Conversation.js | `conversations` (Index on participants) | 1:1 direct conversations |
| **FreelancerInvitation** | backend/models/FreelancerInvitation.js | `freelancerinvitations` (Index on booking, freelancer) | status: `['pending', 'accepted', 'declined', 'cancelled']` |
| **PrintItem** | backend/models/PrintItem.js | `printitems` (Index on photographer, category, isAvailable) | Optimistic concurrency control (`__v` lock) |
| **Print** | backend/models/Print.js | `prints` (Index on photographer, tags) | Public print gallery catalog |
| **Review** | backend/models/Review.js | `reviews` (Unique index on booking) | rating: 1 to 5, only completed bookings allowed |
| **Testimonial** | backend/models/Testimonial.js | `testimonials` (Index on photographer, isApproved) | Endorsement quotes with approval toggle |
| **Complaint** | backend/models/Complaint.js | `complaints` (Index on user, booking, status) | status: `['OPEN', 'IN_INVESTIGATION', 'RESOLVED', 'DISMISSED']` |
| **Category** | backend/models/Category.js | `categories` (Unique index on slug) | Photography specialization metadata |
| **MoodBoard** | backend/models/MoodBoard.js | `moodboards` (Unique index on bookingId) | Visual reference collages, AI style tags |
| **Notification** | backend/models/Notification.js | `notifications` (Index on recipient, isRead) | Real-time push & in-app notifications |
| **AuditLog** | backend/models/AuditLog.js | `auditlogs` (Index on admin, action, target) | Administrative security trail |
| **OTP** | backend/models/OTP.js | `otps` (TTL index on createdAt) | 6-digit signup & verification codes |
| **Post** | backend/models/Post.js | `posts` (Index on author, createdAt) | Social community feed updates |
