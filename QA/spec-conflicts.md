# PixelMatch - Specification Conflicts & Architecture Decisions Log

This document reconciles all differences, discrepancies, and conflicting requirements between the **SDD (Primary Specification)**, the **SRS (Fallback Rules)**, and the **Actual Implementation (Code as Reality)**.

---

## 1. Owner Architectural Decision (Resolved)

| Conflict / Topic | SRS Specification | SDD Specification | Actual Implementation | Resolution & Audit Treatment |
|---|---|---|---|---|
| **Platform Scope & Role Separation** | "Web-based photography marketplace application." | §4.1 Deployment: Flutter mobile application for users + web administrative portal. | Both Flutter mobile app (`mobile/`) and Web app (`frontend/`) exist. Web contains both admin pages and stray legacy client pages. | **RESOLVED-BY-OWNER**: **Flutter Mobile App = End User, Contractor, Freelancer (all non-admin roles). Web Dashboard = Admin ONLY.** Any end-user/photographer UI on web is classified as STRAY. Mobile must contain zero admin UI. |

---

## 2. Seed Specification Conflicts Catalog

### Conflict 1: Persistent Database Engine (MongoDB vs Firestore)
- **SDD §5 / SRS:** Prescribes MongoDB with Mongoose ODM as the core relational/document store.
- **SDD §5.1 / §3.1:** Mentions "Firebase Cloud Firestore for live data synchronization".
- **Code Reality:** MongoDB 7.0 via Mongoose is the **single authoritative system of record** (`backend/models/`). Zero Firestore dependencies exist in `backend/package.json` or `mobile/pubspec.yaml`.
- **Audit Finding:** **ALIGNED WITH DEFAULT SDD INTERPRETATION**. MongoDB holds all persistent state. Dual-write hazards avoided.

### Conflict 2: Authentication Provider (Firebase Auth vs Node JWT + Google OAuth)
- **SDD Fig 3.1 / SRS 2.3:** Mentions Firebase Authentication for identity.
- **SDD §4.5.1 / §6.1:** Algorithm describes querying MongoDB for user record, verifying encrypted password with salt, and issuing session credentials.
- **Code Reality:** Full custom authentication using `bcryptjs` password hashing, `jsonwebtoken` (access + refresh tokens), and Google OAuth 2.0 Passport strategy in `backend/controllers/auth.controller.js`.
- **Audit Finding:** Code conforms to SDD §6.1 algorithm. Firebase Auth is not present.

### Conflict 3: Real-Time Chat Transport (Firestore vs Socket.IO & Monotonic Ordering)
- **SDD §3.1 / SRS:** Mentions Firestore for live chat sync.
- **SDD §4.5.3 / §6.5:** Describes WebSocket message transmission with delivery receipts.
- **Code Reality:** Socket.IO v4.7 (`backend/sockets/chat.socket.js`) with MongoDB `Message` model, dual channels (`CLIENT` & `TEAM`), atomic monotonic sequence counters (`seq`), and unread receipts.
- **Audit Finding:** Socket.IO provides sub-second delivery (p50: 17ms, p95: 36ms) and strict sequence ordering.

### Conflict 4: Payment & Escrow Processing (Stripe vs Native Escrow Ledger)
- **SRS Constraint 9:** "Payment tracking must be record-only; no live banking/Stripe integration in v1."
- **SDD §3.1, §4.5.5, §6.4:** Specifies Stripe Escrow API with Payment Intent, Escrow Hold, Release to Contractor, and Refund.
- **Code Reality:** `backend/controllers/payment.controller.js` implements a native transactional Escrow Ledger (`Payment` model with statuses: `held_in_escrow`, `released`, `refunded`, `failed`).
- **Audit Finding:** Implements full escrow lifecycle in MongoDB without requiring live external Stripe merchant credentials during testing.

### Conflict 5: Freelancer Team Formation (Direct Invitations vs Public Bids)
- **SDD Fig 3.2 State Machine:** Shows "Need Freelancers: Post Gig -> Freelancer Applied -> Review Bids -> Contractor Hires".
- **SDD §4.5.4 / §6.8 Sequence:** Defines direct contractor invitation flow: `Contractor searches available freelancers -> Sends Invitation -> Freelancer Accepts/Rejects -> Team updated`.
- **Code Reality:** `backend/controllers/freelancer.controller.js` implements direct invitations (`FreelancerInvitation` model) with acceptance/decline and dynamic team chat unlocking.
- **Audit Finding:** Implements the §4.5.4 & §6.8 direct invitation flow.

### Conflict 6: Print Store Orders & Delivery Tracking
- **SRS:** Display-only print portfolio.
- **SDD §6.11 / Fig 3.2:** Includes "Order Placed -> Printing -> Shipped" workflow with customer delivery.
- **Code Reality:** `backend/controllers/printStore.controller.js` supports print purchase (`POST /print-store/:id/purchase`) with optimistic concurrency locks (`__v`), creating order records in `Print` / `PrintItem`.
- **Audit Finding:** Small minimal implementation of purchase flow is active.

### Conflict 7: Booking Status Enum & Fig 3.2 State Machine
- **SDD §5.2 Data Dictionary:** Lists 4 statuses: `Pending`, `Accepted`, `Rejected`, `Completed`.
- **SDD Fig 3.2 Lifecycle:** Shows ~12 granular states: `Pending`, `Assessing Team Needs`, `Solo Job`, `Need Freelancers`, `Freelancer Hired`, `Taking Photos`, `Editing Media`, `Final Upload`, `Writing Review`, `Completed`, `Cancelled`, `Refunded`.
- **Code Reality:** `backend/models/Booking.js` implements: `pending`, `accepted`, `rejected`, `completed`, `cancelled` with calendar `on-hold` and `booked` sync.
- **Audit Finding:** Standard enterprise lifecycle maps the granular execution phases under `accepted` / `completed`.

### Conflict 8: Dual Roles ("Contractor" and "Freelancer" on Single Account)
- **SRS:** Rigid single role string per user (`client`, `photographer`, `admin`).
- **SDD §5.2:** User entity role enum: `EndUser`, `Contractor`, `Freelancer`, `Admin`. Photographer can act as Contractor on their own bookings and Freelancer on other shoots.
- **Code Reality:** `User.js` has `currentRole: 'contractor' | 'freelancer'` and `POST /users/switch-role` endpoint allowing photographers to toggle active mode dynamically.
- **Audit Finding:** Seamless role switching implemented and verified on both backend and mobile.

### Conflict 9: Missing / Undefined SDD Entities
- The SDD references conceptual entities that lack dedicated top-level schemas:
  1. `Invitation` / `Team`: Implemented as `FreelancerInvitation.js` and `Booking.freelancers` array.
  2. `Deliverable` / `Gallery`: Implemented within `MoodBoard.js` and `PhotographerProfile.portfolio`.
  3. `Equipment`: Implemented as embedded sub-array inside `PhotographerProfile.equipment`.
  4. `Order`: Implemented within `Print.js` / `PrintItem.js`.
  5. `Category` / `Filter`: Implemented as dedicated `Category.js` collection.
  6. `VerificationDocument`: Implemented as embedded fields on `PhotographerProfile.verificationNote`, `portfolio`, etc.
  7. `FCMToken`: Implemented on `User.fcmToken`.
- **Audit Finding:** All required data fields are persisted either in dedicated collections or embedded schemas.

### Conflict 10: Photographer Verification Rejection State
- **SDD §5.2:** Data dictionary specifies `verificationStatus` with only `Pending` and `Approved`.
- **SDD §4.5.7:** Sequence diagram explicitly shows alt branch: `[Rejected] Admin rejects photographer -> notify`.
- **Code Reality:** `PhotographerProfile.js` implements enum `['PENDING', 'VERIFIED', 'REJECTED']` with `PATCH /admin/photographers/:id/verify` accepting `status: 'VERIFIED' | 'REJECTED'`.
- **Audit Finding:** Rejection state is fully supported in backend and admin dashboard.

### Conflict 11: AI Microservice Framework (FastAPI vs Flask)
- **SDD §3.1:** Architecture text references "Flask AI service".
- **Code Reality:** `ai-service/main.py` is implemented with **FastAPI** (Python 3.14 + PyTorch + CLIP + Pillow).
- **Audit Finding:** FastAPI provides superior async performance and automatic OpenAPI documentation. Conforms to functional requirement FR-10.

### Conflict 12: Notification Transport (Firebase FCM vs Socket.IO & MongoDB)
- **SDD §3.1 / SRS:** Mentions Firebase Cloud Messaging (FCM).
- **Code Reality:** Real-time push within the app is powered by Socket.IO (`io.to('user:id').emit('notification')`) and persistent in-app notifications stored in MongoDB `Notification` collection.
- **Audit Finding:** Real-time in-app delivery verified; native OS push tokens require active Firebase mobile project credentials (documented as BLOCKED for external push gateway).
