# PixelMatch — Architectural Decisions Log

This document records all architectural decisions, technology stack deviations, and structural choices identified in the repository relative to the prompt loop guidelines and specifications.

---

## DEC-01: Dual Route Mounting (`/api/v1` and `/api`) in Backend
- **Location:** `backend/server.js:148-149`
- **Context:** Both `app.use("/api/v1", routes);` and `app.use("/api", routes);` are mounted.
- **Decision:** Keep dual mount indefinitely for backwards compatibility so clients, curl commands, and legacy scripts function seamlessly. Primary routes standardize on `/api/v1/*`.

---

## DEC-02: Platform Role Separation & Web Admin vs Mobile Scope
- **Location:** `frontend/src/router.tsx`, `mobile/lib/main.dart`, `QA/spec-conflicts.md`
- **Context:** SRS originally mentioned "Web-based photography marketplace application", while SDD §4.1 specified Flutter mobile app for end-users and web administrative portal.
- **Decision:**
  - **Flutter Mobile App (`mobile/`):** Dedicated platform for End Users (Clients), Contractors, and Freelancers.
  - **React Web Dashboard (`frontend/`):** Dedicated platform for Platform Administrators (`admin` role).
  - **Web End-User Pages:** Implemented in `frontend/src/features/` and preserved as internal artifacts, with public routes guarded by `EndUserWebRedirect` advising non-admin users to use the mobile app. Under this decision, non-admin web client pages do NOT count as working end-user pages; they are classified as **UNREACHABLE / QUARANTINED under DEC-02**.

---

## DEC-03: Single Source of Truth for Persistent State (MongoDB vs Firestore)
- **Location:** `backend/models/`, `backend/server.js`
- **Context:** Target stack notes mention Firestore for chat/live status.
- **Decision:** MongoDB 7.0 via Mongoose is the **single authoritative system of record**. All persistent models (`User`, `PhotographerProfile`, `Booking`, `AvailabilityCalendar`, `Payment`, `Message`, `MoodBoard`, `Print`, `Complaint`, `Testimonial`, `Review`) live in MongoDB. Zero Firestore database dependencies exist in `backend/package.json` to prevent split-brain / dual-write hazards. **Do not migrate to Firestore.**

---

## DEC-04: Real-Time Chat & Live Status Transport (Socket.IO vs Firestore Sync)
- **Location:** `backend/sockets/chat.socket.js`, `mobile/lib/services/chat_socket_service.dart`
- **Context:** Target stack mentions Firestore for live status.
- **Decision:** Real-time communications use **Socket.IO v4.7** with authenticated namespaces, sub-second delivery (measured p50: ~15ms, p95: ~29ms), room matrix access guards, monotonic message sequence counters (`seq`), and database persistence in MongoDB `Message`. **Do not migrate to Firestore.** Task **T7.2 (Firestore rules)** is marked **N/A**.

---

## DEC-05: Authentication Strategy (Custom JWT + Bcrypt vs Firebase Auth)
- **Location:** `backend/controllers/auth.controller.js`, `backend/middleware/auth.middleware.js`
- **Context:** Target stack mentions Firebase Auth.
- **Decision:** Conforms to SDD §6.1 algorithm using `bcryptjs` password hashing, short-lived `jsonwebtoken` access tokens (15m), secure rotating refresh tokens (7d) stored in MongoDB, and Google OAuth 2.0 exchange tokens. Firebase Admin SDK is retained only as an optional push notification gateway (`fcmToken`). **Do not migrate to Firebase Auth.** Task **T1.2 Firebase parts** are marked **N/A**.
- **Google Sign-In Audit Report (FR-1):** Google Sign-In is **FULLY IMPLEMENTED** and active across all tiers:
  - Backend: `GET /api/v1/auth/google` (OAuth redirect), `GET /api/v1/auth/google/callback` (user creation & one-time code generation), and `POST /api/v1/auth/oauth/exchange` (code-to-JWT exchange).
  - Web: Handled in `frontend/src/router.tsx:100-135` (`RootRedirect`).
  - Mobile: Handled in `mobile/lib/main.dart:70-124` for both web callbacks and native deep-links (`pixelmatch://auth?code=...`).

---

## DEC-06: Escrow & Payment Processing (Stripe Demo-Only vs Manual Proof Upload as Primary)
- **Location:** `backend/controllers/payment.controller.js`, `backend/services/stripeService.js`
- **Context:** Live merchant payment credentials are unavailable in local/test development environments. SRS §2.3.9 explicitly states: *"The first version of Pixel Match will only record and monitor payment status. Online payment gateway integration will be implemented in a future phase."*
- **Decision:**
  - **Stripe is demo/sandbox only.**
  - **Manual payment proof upload (image/PDF proof of bank transfer / easypaisa with admin confirmation) will be built as the PRIMARY payment method** to satisfy SRS §2.3.9 and Supervisor Addition #3.
  - **DEF-02 Resolution & Migration:**
    - Auto-payment insertion in `booking.controller.js::updateBookingStatus` was updated to initialize payment records with `status: 'unpaid'` upon contractor acceptance, decoupled from `AvailabilityCalendar` existence.
    - `/payments/intent` (`createPaymentOrder`) and proof upload endpoints (`POST /payments/:paymentId/proof`) were updated to locate and update the existing `'unpaid'` payment record rather than throwing `409 Conflict`.
    - **14 False Payment Rows Migration (`backend/scripts/migrate_def02_false_payments.js`):**
      - All 14 existing rows with `status: 'paid'` and notes `"Auto-generated Initial Deposit"` were exported to `docs/false_payments_export.json` and `backend/run-logs/false_payments_export.json`.
      - Foreign key / object ID references were verified: all 14 referenced bookings, payers, and payees exist and are valid.
      - None of the 14 rows were purged; all 14 rows were updated in-place from `status: 'paid'` to `status: 'unpaid'`.
      - Verification confirmed 0 paid records remaining and 14 unpaid records in MongoDB.
    - `backend/tests/payment.test.js` was refactored to go through the real `bookingController.updateBookingStatus` acceptance flow and now passes 18/18 tests green.

---

## DEC-07: Frontend Web Framework (Vite + React 18 + TypeScript vs Next.js)
- **Location:** `frontend/package.json`, `frontend/vite.config.ts`
- **Context:** Target stack mentions Next.js.
- **Decision:** Repository has a pre-existing, fully functioning Single Page Application built on **Vite 5.4 + React 18.3 + TypeScript 5.5 + TailwindCSS 3.4**. Per rule "Do not rewrite from scratch. Preserve working code," Vite + React is maintained as the production web application. **Do not migrate to Next.js.**

---

## DEC-08: AI Microservice Framework & Architecture (FastAPI vs Flask, CLIP/YOLO vs TF/MediaPipe)
- **Location:** `ai-service/main.py`, `ai-service/core/`
- **Context:** SDD §3.1 referenced Flask; SRS Table 1 referenced TensorFlow & MediaPipe.
- **Decision:** Implemented with **FastAPI** (Python 3.14) combining PyTorch + CLIP (OpenAI ViT-B/32) for semantic image style matching and mood-board embeddings, Ultralytics YOLOv8 for object classification, and OpenCV for dominant color extraction. FastAPI provides async high-concurrency request handling, automatic OpenAPI/Swagger documentation, and 100% test passing (25/25 pytest in 5.5s). **Do not migrate to Flask or TensorFlow.**

---

## DEC-09: Chat Activation Lifecycle (SRS Change: Accepted vs Confirmed)
- **Location:** `backend/sockets/chat.socket.js`, `backend/controllers/chat.controller.js`
- **Context:** SRS Table 8 (UC-7 BR-1) and Table 20 (FR-7) stated: *"Chat is available only for confirmed bookings."*
- **Decision:** Client and Contractor need to communicate to finalize event details, scope, and quote upon acceptance.
  - Chat opens at **`Accepted` status** for the direct Client-to-Contractor thread (`CLIENT` channel).
  - The team thread (`TEAM` channel) activates when the booking status reaches **`Confirmed`** and freelancers are assigned.
  - This formally updates and clarifies the SRS business rule.

---

## DEC-10: Availability Calendar Storage (MongoDB Single Source of Truth)
- **Location:** `backend/models/AvailabilityCalendar.js`, `backend/controllers/photographer.controller.js`
- **Context:** Target stack mentions Firestore availability synchronization.
- **Decision:** Availability calendar storage and slot reservation have always been implemented exclusively in MongoDB `AvailabilityCalendar`. Firestore availability code never existed in this repository. **Do not migrate.** Task **T3.1 (Consolidate source of truth)** is marked **N/A**.

---

## DEC-11: Atomic Concurrency Enforcement for Slot Holds (DEF-01)
- **Location:** `backend/models/SlotHold.js`, `backend/controllers/booking.controller.js`
- **Context:** `createBooking` currently allows overlapping booking requests for the same photographer time slot because slot hold checks were non-atomic check-then-write operations.
- **Decision:** Implement holds in a dedicated `slotHolds` collection (`SlotHold.js`) with a compound unique index on `{ photographer: 1, date: 1, slot: 1 }` and a TTL index on `expiresAt`. Expiry is also validated on insertion. Released immediately on reject/cancel/expiry. No TTL on `Booking` documents.

---

## DEC-12: Category Taxonomy Reconciliation (Dynamic Profiles vs Static Collection)
- **Location:** `backend/controllers/photographer.controller.js:133`, `backend/routes/category.routes.js`, `backend/models/Category.js`
- **Context:** MongoDB `categories` collection contains 0 documents, yet search by category works.
- **Decision:** The `Category` collection will be seeded with standard photography taxonomies. `getCategories` and profile validation will query active categories from `Category.find({ isActive: true })` so the taxonomy is centrally governed and admin-manageable.

---

## DEC-13: Append-Only Financial Ledger (Deprecate Mutable Payment Operations)
- **Location:** `backend/routes/payment.routes.js`, `backend/controllers/payment.controller.js`
- **Context:** `payment.routes.js` previously exposed `PUT /payments/:paymentId` and `DELETE /payments/:paymentId`.
- **Decision:** Per prompt loop financial integrity rules (T8.2), payments follow an immutable ledger pattern. `DELETE` was permanently removed. `PUT` was replaced with controlled state-transition endpoints: proof upload (`POST /payments/:paymentId/proof`) and administrative proof review (`PATCH /payments/:paymentId/confirm-proof` and `PATCH /payments/:paymentId/reject-proof`).

---

## DEC-14: Public Web Landing Page & Payment Mock Safety
- **Location:** `frontend/src/`, `mobile/lib/screens/onboarding_screen.dart`, `backend/services/stripeService.js`
- **Context:** Non-admin visitors hitting the web app at `/` need a public marketing landing page (not the client portal). Mobile onboarding serves as the in-app intro. `PAYMENTS_MODE=mock` must never fake successful payments outside automated test environments.
- **Decision:**
  - Public web landing page is served at `/` for unauthenticated visitors, showcasing features, testimonials, and mobile app download links.
  - Mobile app introduces users via `OnboardingScreen`.
  - Backend payment services (`stripeService.js`) strictly prohibit mock payment faking unless `process.env.NODE_ENV === 'test'`.

## DEC-15: Album Delivery Auto-Sort, Usage-Limit Pause, and Fallback Classifiers
- **Location:** `backend/services/photoClassifier.js`, `backend/services/albumSortService.js`, `backend/utils/deliverySort.js`, `mobile/lib/screens/album_delivery_screen.dart`
- **Context:** Photographers must send at least 20 photos, ordered solo half, solo full, couple half, couple full. Classification uses a hosted vision model with per-minute and daily usage limits.
- **Decision:**
  - Thigh-up and knee-up framing counts as half body; full body is head to feet only. Groups, photos without people, and unclear framing go to Unsorted, which blocks sending until the photographer moves them.
  - Classifier providers are an ordered list (Groq primary, then `PHOTO_CLASSIFIER_FALLBACK_N_*`, any OpenAI-compatible endpoint, https only). A provider that is rate-limited, out of quota or credit, rejects its key/model, or is down is put on hold in memory and the next one is used for the same photo; the primary is used again when its hold expires.
  - If every provider is at a long usage limit, the run pauses, keeps sorted photos, and resumes automatically at the reset time (timers re-armed on server start; at most `PHOTO_SORT_AUTO_RESUME_MAX` resumes per Sort press, default 5). Short waits (60s or less) are waited out inline.
  - Provider error text is logged but never stored on photos or shown to users.

## DEC-16: Seeded Accounts and Removal of Demo Data
- **Location:** `backend/scripts/seed-users.js`, `backend/scripts/remove-demo-data.js`, `backend/scripts/restore-demo-data.js`, `backend/services/emailService.js`
- **Context:** The old seed wiped the database and created `@demo.com` accounts with mock bookings, payments, and reviews; the app showed made-up ratings and stock-photo avatars.
- **Decision:**
  - `node seed.js --apply` adds 50 accounts with Pakistani names and complete profiles, without deleting anything, and refuses to run if any address belongs to a real account. Re-runs never reset account state (suspensions, push tokens, follows).
  - Seeded accounts are flagged `isSeedAccount`; the email service never sends them mail, because the addresses are made up and may belong to real people. Admins cannot change this flag.
  - Seeded photographers are VERIFIED with complete portfolios but no website, no verification documents, and no bookings or reviews (ratings start at 0); nothing financial is fabricated.
  - The `@demo.com` accounts and their linked data were removed from the live database on 2026-12-01 after a JSON backup (`backend/backups/`, gitignored). Future runs of the removal script keep bookings and conversations shared with real users.
  - Screens show "New" for photographers without reviews, initials for people without a photo, and "Price on request" when no price is set; no made-up fallback values.

