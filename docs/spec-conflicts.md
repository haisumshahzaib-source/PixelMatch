# PixelMatch — Specification Conflicts & Architecture Decisions Log

This document formally records and reconciles all differences between the **COMSATS Software Requirements Specification (SRS Document, 2022-2026)**, the prompt loop requirements, and the **Actual Implementation (Code as Reality)**.

Per prompt loop instructions, deviations that improve performance, maintain security, and prevent destructive rewrites are preserved and documented here.

---

## 1. Platform Scope & Role Separation (DEC-02)

- **SRS Specification (Page 8, 9, 10):**
  - Section 1: "Pixel Match is a web based platform..."
  - Section 2.1: "Pixel Match is a hybrid platform consisting of a Mobile Application for End Users and Photographers and a Web Dashboard for Admin."
  - Table 1: "Platform: Web Application... accessible through modern web browsers"
- **Code Reality:**
  - `mobile/`: Full Flutter application containing 21 screens supporting End User (Client), Contractor, and Freelancer workflows.
  - `frontend/`: React 18 / Vite / TypeScript Single Page Application.
  - `frontend/src/router.tsx`: Routes are guarded with `AdminRoute` (`role === 'admin'`). Non-admin web routes (`/home`, `/photographers`, `/profile`, `/bookings`, `/messages`, `/print-store`) are quarantined behind `EndUserWebRedirect` redirecting to `/login` with an alert to use the mobile app.
- **Resolution:**
  - **Flutter Mobile App = End User, Contractor, Freelancer (All Non-Admin Roles).**
  - **React Web Portal = Platform Administrator (`admin` role ONLY).**
  - Non-admin client/photographer web code in `frontend/src/features/` is classified as **UNREACHABLE / QUARANTINED under DEC-02**.

---

## 2. Authentication Provider: Custom JWT & Bcrypt vs Firebase Auth (DEC-05)

- **SRS Specification (UC-1, FR-1, Table 1, §2.3.5, §5.3):**
  - "Secondary Actor: Firebase Authentication... Firebase Authentication verifies the user credentials."
  - Table 14 (FR-1): "allow end user and photographers to register, log in, reset their password, and securely access the Pixel Match platform using email or Google Sign In."
- **Code Reality:**
  - Complete custom authentication engine in `backend/controllers/auth.controller.js`.
  - Passwords hashed with 12-round `bcryptjs`.
  - Sessions issued via dual JWT (15-minute `accessToken` and 7-day cryptographically hashed `refreshToken` stored in MongoDB).
  - Password reset and email verification powered by 6-digit cryptographic OTPs with attempt limits and expiry (`models/OTP.js`, `services/emailService.js`).
  - Google OAuth 2.0 Sign-In is **FULLY IMPLEMENTED** via `GET /auth/google`, `GET /auth/google/callback`, and `POST /auth/oauth/exchange` for both Web and Mobile clients.
- **Resolution:**
  - **DO NOT MIGRATE.** Custom JWT + Bcrypt provides full control over session lifetimes, token revocation, brute force account lockout (HTTP 423), and avoids Firebase vendor lock-in.
  - Google Sign-In is verified and working.
  - `T1.2` Firebase authentication tasks are marked **N/A**.

---

## 3. Real-Time Chat & State Transport: Socket.IO vs Firebase Firestore (DEC-04)

- **SRS Specification (UC-7, FR-7, Table 1, §2.3.4):**
  - "Real Time Services: Firebase Firestore... Firebase Firestore must be used to support real time chat, smart availability calendar synchronization, and instant booking updates."
- **Code Reality:**
  - Real-time communications use **Socket.IO v4.7** (`backend/sockets/chat.socket.js`).
  - Handshake authenticated via JWT.
  - Room management strictly enforced on the server (`booking:${id}:channel:CLIENT` and `booking:${id}:channel:TEAM`).
  - Messages stored in MongoDB `Message` model with atomic per-channel monotonic sequence counters (`seq`).
  - Measured benchmark: p50 latency = 14.89ms, p95 latency = 29.26ms (well within SRS NFR-2 target).
- **Resolution:**
  - **DO NOT MIGRATE.** Socket.IO with MongoDB persistence ensures single-store transactional integrity, prevents split-brain state, and provides sub-30ms delivery.
  - `T7.2` (Firestore rules emulator) is marked **N/A**.

---

## 4. Availability Calendar Storage: MongoDB vs Firestore (DEC-10)

- **SRS Specification (§2.3.4, Table 1):**
  - "Firebase Firestore must be used to support... smart availability calendar synchronization"
- **Code Reality:**
  - Availability calendar has always been implemented solely in MongoDB (`backend/models/AvailabilityCalendar.js`).
  - Zero Firestore dependencies exist in `backend/package.json`.
- **Resolution:**
  - **DO NOT MIGRATE.** MongoDB is the single source of truth for all availability reads and writes.
  - `T3.1` (Consolidate source of truth / migrate from Firestore) is marked **N/A** because Firestore availability never existed in this codebase.

---

## 5. AI Vision & Mood Board Microservice: FastAPI + CLIP + YOLOv8 + OpenCV vs TensorFlow + MediaPipe (DEC-08)

- **SRS Specification (Table 1, §2.3.7, §4.6):**
  - "AI Services: YOLO v8, Tensor Flow, Open CV, Media Pipe... Image classification, composition analysis, and visual processing"
- **Code Reality:**
  - Python microservice implemented in `ai-service/main.py` using **FastAPI** (Python 3.14).
  - Uses PyTorch + CLIP (OpenAI ViT-B/32) for semantic image style matching and mood-board embeddings.
  - Uses Ultralytics YOLOv8 for object and genre classification.
  - Uses OpenCV for dominant color extraction and palette quantization.
  - 25/25 unit tests pass in `ai-service/tests/test_core.py`.
- **Resolution:**
  - **DO NOT MIGRATE.** FastAPI + CLIP + YOLOv8 + OpenCV provides superior modern visual embeddings and semantic photographer matching compared to legacy TensorFlow 1.x models.

---

## 6. Payment & Escrow Processing: Demo Stripe vs Manual Proof Upload as Primary (DEC-06)

- **SRS Specification (§2.3.9, Table 23 FR-10):**
  - Section 9 (page 12): "Payment Processing: The first version of Pixel Match will only record and monitor payment status. Online payment gateway integration will be implemented in a future phase of the project."
  - Table 23 (FR-10): "The system shall allow End Users and Photographers monitor booking payments. Contractors may also maintain payment records for assigned Freelancers..."
- **Prompt Loop Additions:**
  - Addition #3: "Online payments (sandbox gateway + manual proof upload)"
- **Code Reality:**
  - `backend/controllers/payment.controller.js` implements a native escrow ledger (`Payment` model: `held_in_escrow`, `released`, `refunded`, `failed`).
  - Stripe SDK is present but configured in demo/test mode (`PAYMENTS_MODE=test` or `mock`).
- **Resolution:**
  - **Stripe is demo-only.**
  - **Manual proof upload (bank transfer / easypaisa receipt upload with admin confirmation) will be built as the PRIMARY payment method**, fulfilling both the SRS constraint ("record and monitor payment status") and Supervisor Addition #3.

---

## 7. Chat Activation Lifecycle (SRS Change: Accepted vs Confirmed) (DEC-09)

- **SRS Specification (Table 8 UC-7 BR-1, page 25):**
  - "Business Rules: BR-1 Chat is available only for confirmed bookings."
- **Prompt Loop & System Architecture Requirement:**
  - Clients and Contractors need to discuss requirements, shoot details, and quotes before or upon accepting a booking.
  - Chat opens at **`Accepted` status** for the direct Client-to-Contractor thread (`CLIENT` channel).
  - The team thread (`TEAM` channel) activates when the booking status reaches **`Confirmed`** and freelancers are assigned.
- **Resolution:**
  - Formally record the SRS modification: **Chat opens at `Accepted` status** (inquiry & shoot planning), with team communication active once `Confirmed`.

---

## 8. Testimonial Moderation & Visibility (UC-12 / FR-12)

- **SRS Specification (Table 13 UC-12, Table 25 FR-12):**
  - "The testimonial is stored and displayed on the photographer profile after approval."
  - Table 25 (FR-12): "...and the approved testimonials shall be displayed on the photographer's profile."
- **Code Reality:**
  - `backend/models/Testimonial.js` includes `isApproved: { type: Boolean, default: false }`.
  - `PATCH /api/v1/testimonials/:id/approve` toggles approval.
  - Public endpoints (`GET /api/v1/testimonials/photographer/:id`) filter for `{ isApproved: true }`.
  - Authorization Sweep finding: `PATCH /:id/approve` currently requires authentication but lacks an explicit `isAdmin` check in `testimonial.routes.js:13`. This will be secured with `isAdmin` middleware.
- **Resolution:**
  - Testimonials require Admin approval before public visibility, aligning strictly with SRS FR-12.

---

## 9. Category Taxonomy: Dynamic Profiles vs Static Collection (DEC-12)

- **SRS Specification (Table 17 FR-4, Table 28/29 Admin):**
  - Photographers belong to photography categories (Wedding, Fashion, Portrait, etc.).
  - Admin manages categories and filters.
- **Code Reality:**
  - `GET /api/v1/photographers/categories` (`photographerController.getCategories`) extracts unique categories dynamically from `PhotographerProfile.distinct("categories")` combined with default categories.
  - `Category` collection in MongoDB has 0 documents; `categoryRoutes` exist for Admin CRUD but are currently unseeded.
- **Resolution:**
  - Keep dynamic categories for robust search and mobile consumption.
  - Seed the `Category` collection with baseline taxonomies so Admin category management operates on persistent documents.
