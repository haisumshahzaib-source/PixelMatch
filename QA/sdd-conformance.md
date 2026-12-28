# PixelMatch - SDD Conformance Audit Report

> **Current-status notice — 2026-10-18:** This document contains historical audit claims and is not the current release decision. It predates the OAuth URL-token remediation, production configuration validation, real FCM implementation, booking transition enforcement, and the current Flutter test-runner timeout. Use `phase-3-blocker-fix-report.md`, `phase-4-sdd-lifecycle-report.md`, and the current test command output as authoritative evidence.

Comprehensive evaluation of PixelMatch against the **Software Design Document (SDD)** across Component Architecture, 18 Data Dictionary Entities (§5.2), Algorithms §6.1–§6.12, Sequence Diagrams (§4.5), and State Machine (Fig 3.2).

---

## 1. SDD Component Architecture Conformance (§4.3)

| SDD Component | Required Responsibility | Implementing Modules | Routes Mounted | Mongoose Models | Conformance Status |
|---|---|---|---|---|---|
| **Auth Component** | Registration, credential validation, password hashing, JWT sessions, Google OAuth | `backend/controllers/auth.controller.js` | `POST /api/v1/auth/*` | `User.js`, `OTP.js` | **CONFORMANT** |
| **Booking Component** | Booking creation, 24h hold, acceptance/rejection, team formation, cancellation | `backend/controllers/booking.controller.js` | `POST, GET, PATCH, PUT /api/v1/bookings/*` | `Booking.js`, `AvailabilityCalendar.js` | **CONFORMANT** |
| **Photographer Component** | Profile dossier, bio, packages, location, equipment showcase | `backend/controllers/photographer.controller.js` | `GET, PUT /api/v1/photographers/*` | `PhotographerProfile.js` | **CONFORMANT** |
| **Customer Component** | Client profile, booking history, favorite photographers | `backend/controllers/user.controller.js` | `GET, PUT /api/v1/users/*` | `User.js` | **CONFORMANT** |
| **Print Store Component** | Print catalog, photographer print listings, purchase orders, OCC locks | `backend/controllers/printStore.controller.js` | `GET, POST, PUT, DELETE /api/v1/print-store/*` | `PrintItem.js`, `Print.js` | **CONFORMANT** |
| **Portfolio Component** | High-res image uploads, Cloudinary hosting, captions, AI caching | `backend/controllers/photographer.controller.js` | `POST, DELETE /api/v1/photographers/portfolio/*` | `PhotographerProfile.js` | **CONFORMANT** |
| **Review & Rating Component** | Completed booking reviews, 1-5 rating validation, average score recomputation | `backend/controllers/review.controller.js` | `POST, GET, DELETE /api/v1/reviews/*` | `Review.js` | **CONFORMANT** |
| **Payment Component** | Escrow deposit intent, hold, release to contractor, refund on cancel | `backend/controllers/payment.controller.js` | `POST, GET, PUT /api/v1/payments/*` | `Payment.js` | **CONFORMANT** |
| **AI Analysis Component** | Image feature extraction, color palette, CLIP style cosine similarity ranking | `backend/controllers/ai.controller.js`, `ai-service/main.py` | `POST /api/v1/ai/*` | `aiAnalysisSchema.js` | **CONFORMANT** |
| **Live Chat Component** | Real-time dual channels (`CLIENT` & `TEAM`), atomic monotonic sequence, read receipts | `backend/sockets/chat.socket.js`, `backend/controllers/chat.controller.js` | `GET, POST /api/v1/chat/*`, Socket.IO | `Message.js`, `Channel.js`, `Conversation.js` | **CONFORMANT** |
| **Notification Component** | Real-time alert push, in-app notification center, unread counters | `backend/controllers/notification.controller.js` | `GET, PATCH /api/v1/notifications/*` | `Notification.js` | **CONFORMANT** |

---

## 2. SDD Data Dictionary Conformance (§5.2, 18 Entities)

| # | SDD Entity | Mongoose Model | Field Alignment & Constraints | Enums & Types Check | Conformance Status |
|---|---|---|---|---|---|
| 1 | **User** | `backend/models/User.js` | `fullName`, `email` (unique), `password` (hashed), `phone`, `role`, `location`, `avatar`, `isBlocked` | `role: ['client', 'photographer', 'admin']` | **CONFORMANT** |
| 2 | **PhotographerProfile** | `backend/models/PhotographerProfile.js` | `user` (ref: User, unique), `bio`, `experience`, `location`, `basePrice`, `categories`, `equipment`, `verificationStatus` | `verificationStatus: ['PENDING', 'VERIFIED', 'REJECTED']` | **CONFORMANT** |
| 3 | **Booking** | `backend/models/Booking.js` | `client`, `contractor`, `eventDate`, `startTime`, `location`, `status`, `agreedPrice`, `notes`, `freelancers` | `status: ['pending', 'accepted', 'rejected', 'completed', 'cancelled']` | **CONFORMANT** |
| 4 | **AvailabilityCalendar** | `backend/models/AvailabilityCalendar.js` | `photographer` (unique), `dates: [{ date, status, bookingId }]`, `workingDays`, `workingHours` | `status: ['available', 'blocked', 'booked', 'on-hold']` | **CONFORMANT** |
| 5 | **Payment** | `backend/models/Payment.js` | `booking`, `payer`, `payee`, `amount`, `status`, `paymentMethod`, `transactionId` | `status: ['held_in_escrow', 'released', 'refunded', 'failed']` | **CONFORMANT** |
| 6 | **Message** | `backend/models/Message.js` | `conversation`, `channel`, `sender`, `content`, `seq` (monotonic integer), `attachments`, `createdAt` | Strict atomic sequence number indexing | **CONFORMANT** |
| 7 | **Channel** | `backend/models/Channel.js` | `bookingId`, `channelType`, `members`, `lastMessage` | `channelType: ['CLIENT', 'TEAM']` | **CONFORMANT** |
| 8 | **Conversation** | `backend/models/Conversation.js` | `participants: [ObjectId]`, `lastMessage`, `unreadCounts` | 1:1 direct messaging threads | **CONFORMANT** |
| 9 | **FreelancerInvitation**| `backend/models/FreelancerInvitation.js` | `booking`, `contractor`, `freelancer`, `status`, `agreedPay` | `status: ['pending', 'accepted', 'declined', 'cancelled']` | **CONFORMANT** |
| 10 | **Review** | `backend/models/Review.js` | `booking` (unique), `reviewer`, `photographer`, `rating` (1-5), `comment` | Rating constrained `min: 1, max: 5` | **CONFORMANT** |
| 11 | **Testimonial** | `backend/models/Testimonial.js` | `photographer`, `clientName`, `clientAvatar`, `rating`, `content`, `isApproved` | Approval toggle implemented | **CONFORMANT** |
| 12 | **Complaint** | `backend/models/Complaint.js` | `user`, `booking`, `subject`, `description`, `status`, `resolutionNotes` | `status: ['OPEN', 'IN_INVESTIGATION', 'RESOLVED', 'DISMISSED']` | **CONFORMANT** |
| 13 | **Category** | `backend/models/Category.js` | `name`, `slug` (unique), `description`, `iconUrl`, `isActive` | Indexed slug and unique name | **CONFORMANT** |
| 14 | **MoodBoard** | `backend/models/MoodBoard.js` | `bookingId` (unique), `items: [{ url, tags, comments, aiAnalysis }]` | Max quota 30 items enforced | **CONFORMANT** |
| 15 | **Notification** | `backend/models/Notification.js` | `recipient`, `sender`, `type`, `title`, `body`, `isRead`, `data` | Notification types enum verified | **CONFORMANT** |
| 16 | **PrintItem** | `backend/models/PrintItem.js` | `photographer`, `title`, `description`, `price`, `imageUrl`, `isAvailable`, `__v` | Optimistic concurrency control lock | **CONFORMANT** |
| 17 | **Post** | `backend/models/Post.js` | `author`, `caption`, `images`, `likes`, `comments` | Social community updates | **CONFORMANT** |
| 18 | **AuditLog** | `backend/models/AuditLog.js` | `admin`, `action`, `targetType`, `targetId`, `details`, `timestamp` | Administrative audit trail | **CONFORMANT** |

---

## 3. SDD Algorithms Conformance (§6.1–§6.12)

| Algorithm | Stated Requirement | Implementation Details | Verified By | Status |
|---|---|---|---|---|
| **§6.1 User Authentication** | Search user by email; verify password hash; issue JWT token; differentiate roles | `auth.controller.js::login` queries `User`, compares bcrypt hash, generates access & refresh tokens | `api_master_test.js` #1, #2 | **PASS** |
| **§6.2 Photographer Search** | Filter by city, category, price, rating; enforce verified + active status | `photographer.controller.js::getAllPhotographers` applies regex on city/categories, price bounds, rating min, and `VERIFIED` filter | `tests/search.test.js`, `verify_req4.js` | **PASS** |
| **§6.3 Booking Creation** | Validate future date; 24h hold window; update availability calendar; notify | `booking.controller.js::createBooking` validates date > today, sets `holdUntil`, marks calendar `on-hold` | `tests/booking.test.js` #1 | **PASS** |
| **§6.4 Payment & Escrow** | Escrow intent; hold funds; release upon completion; refund on cancellation | `payment.controller.js` creates payment in `held_in_escrow`, releases upon complete, marks `refunded` on cancel | `tests/payment.test.js` #1, #7, #15 | **PASS** |
| **§6.5 Real-Time Chat** | Validate channel access; store in DB; broadcast via WebSocket; deliver unread count | `chat.socket.js` authenticates socket, validates room membership, saves message with atomic `seq`, broadcasts to room | `tests/chat.test.js` #13, #14 | **PASS** |
| **§6.6 Portfolio Upload** | Multipart upload to Cloudinary; store secure URL & publicId; update profile | `photographer.controller.js::uploadPortfolioImage` streams to Cloudinary and saves URL and publicId | `tests/api_master_test.js` #8 | **PASS** |
| **§6.7 AI Visual Matching** | Send reference image to AI service; extract CLIP embedding; compute cosine ranking | `ai.controller.js` forwards image to FastAPI `/recommend`, computes cosine scores, returns ranked profiles | `tests/ai.test.js` #7, `ai-service/tests` | **PASS** |
| **§6.8 Freelancer Hiring** | Contractor searches freelancers; sends invitation; freelancer accepts; team linked | `freelancer.controller.js::inviteFreelancer` & `respondToInvitation` adds to `booking.freelancers` and team chat | `tests/booking.test.js` #6, #7 | **PASS** |
| **§6.9 Review & Rating** | Ensure booking is completed; record 1-5 score; recalculate average rating | `review.controller.js::createReview` validates booking status, saves review, recalculates `averageRating` | `tests/api_master_test.js` #22 | **PASS** |
| **§6.10 Complaint Handling** | Client/photographer submits dispute; admin reviews dossier; status updated | `complaint.controller.js` creates ticket; `admin.controller.js::resolveComplaint` updates status | `tests/api_master_test.js` #30 | **PASS** |
| **§6.11 Print Store Orders** | Catalog browse; select print; OCC lock; create purchase record | `printStore.controller.js::purchasePrint` updates print with optimistic concurrency lock | `tests/printStore.test.js` #1 | **PASS** |
| **§6.12 Notifications** | Dispatch on booking, chat, invitation, verification; update unread count | `notification.controller.js` records notification doc and emits real-time socket alert | `tests/api_master_test.js` #29 | **PASS** |

---

## 4. SDD Sequence Diagrams Conformance (§4.5)

| Sequence Diagram | Key Messages & Alt Branches Traced | Verification Method | Status |
|---|---|---|---|
| **§4.5.1 Login Sequence** | Credential validation, incorrect password branch (401), successful JWT issue | Tested via `auth.controller.js` unit & integration tests | **PASS** |
| **§4.5.2 Booking Request** | Date availability check, pending 24h hold, contractor notification | Verified in `tests/booking.test.js` test 1 & 4 | **PASS** |
| **§4.5.3 Real-Time Chat** | Socket auth, dual channel routing (`CLIENT` / `TEAM`), message broadcast, ack | Verified in `tests/chat.test.js` tests 5, 6, 13, 14 | **PASS** |
| **§4.5.4 Freelancer Hiring** | Project invitation, acceptance branch (unlocked), decline branch (handled) | Verified in `tests/booking.test.js` tests 6, 7, 8 | **PASS** |
| **§4.5.5 Payment Tracking** | Escrow deposit intent, hold, contractor payout release, client refund | Verified in `tests/payment.test.js` tests 1, 7, 15 | **PASS** |
| **§4.5.6 AI Recommendation** | Reference image upload, microservice embedding, candidate ranking | Verified in `backend/tests/ai.test.js` test 7 | **PASS** |
| **§4.5.7 Verification Dossier** | Unverified queue, admin review, approved branch (VERIFIED), rejected branch | Verified in `admin.controller.js` verification endpoints | **PASS** |
| **§4.5.8 Complaint Resolution**| Dispute submission, admin investigation, resolution notes, status update | Verified in `api_master_test.js` tests 30, 31 | **PASS** |
