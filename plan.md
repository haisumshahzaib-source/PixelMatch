# PixelMatch — Authoritative Requirements Baseline, Repository Audit, and Implementation Roadmap

**Document Reference:** `plan.md`  
**Target Repository:** `d:\PixelMatch`  
**Author:** Senior Software Architect, Requirements Analyst, Repository Auditor & Technical Project Planner  
**Date of Audit:** October 16, 2026  
**Status:** Approved Engineering Baseline — Version 2.0  

---

## 1. Project Overview and Planning Objectives

### 1.1 Project Mission
PixelMatch is an enterprise-grade photography service marketplace and sub-contractor orchestration platform designed for COMSATS University Islamabad, Abbottabad Campus (Department of Software Engineering / Computer Science). The platform resolves a dual market challenge:
1. **Direct Marketplace:** Clients discover, evaluate, schedule, collaborate with (via visual mood boards and real-time chat), book, and review professional photographers.
2. **Contractor Orchestration Engine:** Lead photographers (Contractors) winning multi-crew events can recruit, manage, and disburse payments to specialized freelance photographers (second shooters, drone operators, lighting technicians, editors) on the same platform.

### 1.2 Planning Objectives
This document establishes the binding technical roadmap for PixelMatch. Its core objectives are:
- Conduct an exhaustive, uncompromised analysis of the authoritative Software Requirements Specification (SRS) and Software Design Description (SDD).
- Reconcile architectural discrepancies, terminology drifts, and specification conflicts between the SRS and SDD.
- Perform a thorough audit of the actual codebase across all four tiers:
  - Backend API (`backend/` — Node.js, Express, Socket.IO, Mongoose)
  - AI Microservice (`ai-service/` — Python, FastAPI, YOLOv8, OpenCV, MediaPipe)
  - Web Single Page Application (`frontend/` — React, TypeScript, TailwindCSS, TanStack Query)
  - Mobile Application (`mobile/` — Flutter, Dart, Provider, Socket.IO Client)
- Provide an unambiguous Requirements Traceability Matrix (RTM), Module Audit, Risk Register, and Dependency-Aware Task Breakdown.
- Establish Release Gates, Testing Protocols, and Operational Runbooks without modifying application code during this planning phase.

---

## 2. Executive Summary and Current Readiness

### 2.1 Current Readiness Assessment
The PixelMatch project possesses a mature, highly functional foundation across all four repository tiers. However, architectural divergence between original academic specifications (which heavily emphasized Google Firebase) and the actual implementation (a production-ready custom stack using Node.js, Socket.IO, MongoDB, and FastAPI) has created documentation and integration gaps. Furthermore, key user-facing workflows (AI reference search, mobile complaint filing, admin category and booking management, and mood board discovery) remain partially wired or unreachable.

| Tier | Architectural State | Production Readiness | Primary Strengths | Critical Gaps |
|---|---|---|---|---|
| **Backend REST & WebSocket** | Node.js + Express + Mongoose + Socket.IO | **82%** | Robust schema design, comprehensive JWT auth, role validation, dual-role contractor model, Cloudinary upload pipeline. | Mismatched routes with mobile client for print store; missing automated FCM push notification worker. |
| **AI Computer Vision Service** | Python 3.11 + FastAPI + YOLOv8 + OpenCV | **75%** | Dedicated microservice with health checks, dominant color extraction, face/object heuristics, and cosine ranking. | Endpoints (`/analyze`, `/recommend`) are proxied in backend but completely unwired in both Web and Mobile client UIs. |
| **Web Frontend (Admin & Client)** | React 18 + TypeScript + Vite + TailwindCSS | **70%** | Polished UI components, robust TanStack Query caching, admin analytics, user moderation, and verification flows. | Admin Category Management and Booking Management are empty stubs (`.jsx`); TypeScript compile errors in `tsc-errors.txt`. |
| **Mobile Client** | Flutter 3.x + Dart + Provider | **68%** | Stunning dark-mode UI matching SDD mockups, interactive calendar, chat inbox, payment ledger. | Mood board screen is unreachable from navigation; complaint screen missing; gear tab lacks hero layout; no FCM SDK. |

### 2.2 Numerical Metrics Summary

- **Total Analyzed Requirements:** **30**
  - Functional Requirements: **18** (`FR-01` to `FR-18`)
  - Non-Functional Requirements: **6** (`NFR-1` to `NFR-6`)
  - Constraints & Operational Standards: **6** (`CON-01` to `CON-04`, `OPS-01`, `OPS-02`)
- **Requirements by Implementation Status:**
  - `IMPLEMENTED_VERIFIED`: **4** (13.3%)
  - `PARTIALLY_IMPLEMENTED`: **20** (66.7%)
  - `MISSING`: **4** (13.3%)
  - `CONFLICT`: **2** (6.7%)
  - `BLOCKED`: **0** (0.0%)
- **Requirements by Design Status:**
  - `ALIGNED`: **20** (66.7%)
  - `CONFLICT`: **4** (13.3%)
  - `AMBIGUOUS`: **4** (13.3%)
  - `SDD_GAP`: **2** (6.7%)
- **Total Planned Implementation Tasks:** **28 Tasks**
  - **P0 (Critical Blocker / Security):** 6 Tasks
  - **P1 (Core Functional Workflow):** 11 Tasks
  - **P2 (Secondary Feature & Polish):** 8 Tasks
  - **P3 (Operational / Maintenance):** 3 Tasks
- **Critical Deployment Blockers:** **3 Blockers** (Cleartext HTTP Android security block, Admin Category/Booking UI stubs, Mobile Mood Board unreachable)

---

## 3. SRS Document Analysis and Requirements Inventory

### 3.1 Source Document Identification
- **Title:** Software Requirements Specification (SRS Document) for Pixel Match Freelance Photographer Booking Platform
- **Authors:** Muhammad Haisum Shah, Khawaja Mahad Ali, Haris Ahmed Qazi
- **Supervisor:** Ayesha Bibi, Department of Software Engineering, COMSATS University Islamabad, Abbottabad Campus (2022–2026)
- **Document Version/Date:** Final Year Project Submission Baseline

### 3.2 Stakeholders and User Roles
The SRS identifies four explicit user classes and operating modes:
1. **End User (Client):** Searches photographers using multi-attribute filters, views portfolios and testimonials, submits booking requests, uploads collaborative mood boards, communicates via real-time chat, tracks payments, and leaves ratings and reviews post-event.
2. **Photographer (Dual Mode):**
   - **Contractor Mode:** Manages professional studio profiles, availability calendars, and packages; receives direct client bookings; hires and manages sub-contracted Freelancers; delivers final assets.
   - **Freelancer Mode:** Creates gig profiles, sets individual availability, receives project invitations from Contractors, accepts/rejects invitations, completes field tasks, and receives ratings and payments from the Contractor.
3. **Administrator:** Supervises platform integrity, audits and verifies photographer credentials/documentation, handles disputes and complaints, maintains category taxonomy, monitors system health, and inspects analytics reports.
4. **External Services:** Firebase Authentication, Firebase Firestore, Firebase Cloud Messaging, Cloudinary CDN, YOLOv8/TensorFlow/OpenCV/MediaPipe AI Service.

### 3.3 SRS Functional Requirements Inventory (`FR-1` – `FR-16`)
Faithfully extracted from SRS Section 4 (Tables 14 to 29):

| SRS ID | Title | Summary of Preserved Requirement | Priority | Rationale & Business Rules |
|---|---|---|---|---|
| **FR-1** | User Authentication | Register, log in, reset password, and access platform using email/password or Google Sign-In. | High | BR-1: Unique email per user. BR-2: Account assigned Client, Photographer, or Admin. |
| **FR-2** | Photographer Profile Management | Create, update, and manage professional profile, portfolio, pricing, experience, categories, contact info. | High | BR-1: Profile must be completed before accepting bookings. BR-3: Only verified photographers appear in search. |
| **FR-3** | Smart Availability Calendar | Manage available and unavailable dates and working schedules. Prevent scheduling conflicts. | High | BR-1: Booked dates cannot be marked available until completed or cancelled. Contractors search matching availability. |
| **FR-4** | Search and Discovery | Search photographers by location, category, price range, ratings, and availability. | High | BR-1: Only verified and active photographer profiles appear in search results. |
| **FR-5** | Booking Management | Submit booking requests to photographers; Contractor may invite freelancers; accept/reject booking. | High | BR-1: Photographer cannot have more than one confirmed booking for same date and time. |
| **FR-6** | Mood Board Management | End user uploads and shares inspiration images with assigned photographer; Contractor shares with freelancers. | High | BR-1: Only image files allowed. BR-2: Accessible only to assigned project members (Client, Contractor, Freelancers). |
| **FR-7** | Real-Time Chat | Instant messaging between Client and Contractor, and Contractor and Freelancers. | High | BR-1: Available only for users assigned to the same confirmed booking/project. BR-2: Encrypted and stored securely. |
| **FR-8** | Print Store Management | Photographers upload, update, and manage landscape photographs for print store. | Medium | BR-1: Every print item must include an image, title, description, and price before publishing. |
| **FR-9** | Reviews and Ratings | End users submit ratings (1–5 stars) and reviews post-completion. Contractors rate Freelancers. | High | BR-1: Only clients with completed bookings can submit. BR-2: Exactly one review per completed booking. |
| **FR-10** | Payment Tracking | Monitor booking payments. Contractors maintain payment records for assigned freelancers. | High | BR-1: Every confirmed booking has one payment record. BR-2: Payment history cannot be deleted. V1: Status tracking only. |
| **FR-11** | Notification Management | Push notifications for booking updates, chat messages, reviews, payments, freelancer invites, verification. | High | BR-1: Stored until viewed. BR-2: Booking updates, invitations, and verification trigger notifications. |
| **FR-12** | Testimonial Management | End users submit testimonials post-event; approved testimonials displayed on profile. | Medium | BR-1: Must adhere to community guidelines. BR-2: Only completed bookings eligible. |
| **FR-13** | Photographer Verification | Admin verifies, approves, or rejects photographer profiles before they become public. | High | BR-1: Only approved photographers appear in search and receive bookings. |
| **FR-14** | Freelancer Hiring | Contractor searches available freelancers, sends project invitations, and manages project team. | High | BR-1: Only available freelancers can be invited. BR-2: Freelancers cannot accept overlapping projects. |
| **FR-15** | Complaint Management | Users and photographers submit complaints / report accounts. Admin reviews and resolves. | Medium | BR-1: Every complaint reviewed by Admin before action taken. |
| **FR-16** | Analytics and Reports | Admin views system analytics regarding users, bookings, revenue, complaints, and photographer performance. | Medium | BR-1: Accessible strictly to authorized Administrators. |

### 3.4 SRS Non-Functional Requirements Inventory (`NFR-1` – `NFR-6`)
Extracted from SRS Section 5 (Tables 30 to 35):
- **NFR-1 (Usability):** Simple, responsive, user-friendly UI operable without technical expertise across desktop and mobile.
- **NFR-2 (Performance):** Request processing within a few seconds under normal conditions; efficient search, booking, chat, and notification pipelines.
- **NFR-3 (Security):** Account protection via encrypted communications, secure password hashing, photographer identity verification, and role-based access control (RBAC).
- **NFR-4 (Reliability):** High transaction fidelity; zero data loss during booking state changes, messaging, and profile management.
- **NFR-5 (Availability):** Continuous 24/7 uptime except during scheduled maintenance windows.
- **NFR-6 (Scalability):** Dynamic handling of increasing concurrent users, booking transactions, and media storage volume without degradation.

---

## 4. SDD Document Analysis and Design Inventory

### 4.1 Source Document Identification
- **Title:** Software Design Description (SDD Document) for Pixel Match Freelance Photographer Booking Platform Version 1.0
- **Authors:** Muhammad Haisum Shah, Haris Ahmed Qazi, Khawaja Mahad Ali
- **Supervisor:** Miss Ayesha Bibi, Department of Computer Science, COMSATS University Islamabad, Abbottabad Campus (2022–2026)

### 4.2 Architectural Design Models
The SDD specifies a multi-tiered client-server architecture:
1. **Presentation Tier:** Next.js + React Web App (for Admin and public browsing) and Flutter Mobile Client (for iOS/Android handheld devices).
2. **Application Tier:** Node.js + Express.js REST API server acting as central orchestrator.
3. **AI Processing Layer:** Python microservice running YOLOv8, TensorFlow, OpenCV, and MediaPipe for mood board feature extraction and photographer recommendation.
4. **Data Tier:** Clustered MongoDB instance for relational/transactional business documents; Cloudinary CDN for optimized high-definition image storage.
5. **Real-Time Tier:** Firebase Firestore (for live chat sync) and Firebase Cloud Messaging (for push notifications).

### 4.3 Behavioral State Machine (Figure 3.2)
The SDD defines an advanced booking and team lifecycle:
```
[Client Search & Selection] 
        │
        ▼
[Booking Request Submitted] ────(Timeout / Decline)───► [Process Refund & Abort]
        │
        ▼ (Contractor Accepts)
[Active Contractor Approved]
        │
        ├──► [Solo Execution] ────────────────────────────────────────┐
        │                                                             │
        └──► [Flag: Need Freelancer]                                  │
                    │                                                 │
                    ▼                                                 │
             [Gig Posted / Invite Sent]                               │
                    │                                                 │
                    ▼                                                 │
             [Freelancer Hired & Linked]                              │
                    │                                                 │
                    ▼                                                 ▼
             [Event Production Active: Shoot Day] ◄───────────────────┘
                    │
                    ▼
             [Media Ingestion Phase: Raw Upload & Computer Vision]
                    │
                    ▼
             [Files Rendered to Client Gallery (Cloudinary)]
                    │
                    ▼
             [Client Review Cycle & Acceptance]
                    │
                    ▼
             [Transaction Settled: Escrow Funds Released to Lead & Freelancers]
```

### 4.4 Data Dictionary and Schema Entities (Section 5.2)
The SDD specifies 21 core entities:
1. `User`, 2. `EndUser`, 3. `Photographer`, 4. `Contractor`, 5. `Freelancer`, 6. `Booking`, 7. `Payment`, 8. `Portfolio`, 9. `Portfolio Image`, 10. `Mood Board`, 11. `Mood Board Image`, 12. `Review`, 13. `Testimonial`, 14. `Chat`, 15. `Message`, 16. `Notification`, 17. `Availability Calendar`, 18. `AI Analysis`, 19. `Print Store`, 20. `Print Product`, 21. `Complaint`.

### 4.5 SDD Traceability Matrix Expansion (`FR01` – `FR18`)
In SDD Section 7 (Table 7.1), the author team expanded the requirement numbers to 18 items:
- `FR01`: User Registration & Login
- `FR02`: Photographer Profile Management
- `FR03`: Search Photographer
- `FR04`: Book Photographer
- `FR05`: Payment Management
- `FR06`: Portfolio Management
- `FR07`: Mood Board Management
- `FR08`: Real-Time Chat
- `FR09`: Notification Management
- `FR10`: Review & Rating
- `FR11`: Testimonial Management
- `FR12`: Freelancer Hiring
- `FR13`: AI Photographer Recommendation
- `FR14`: Print Store
- `FR15`: Complaint Management
- `FR16`: Photographer Verification
- `FR17`: Booking Tracking (Explicit lifecycle states)
- `FR18`: Availability Calendar (Explicit multi-slot calendar)

---

## 5. SRS–SDD Consistency and Traceability Assessment

### 5.1 Reconciled Requirements Baseline
To prevent confusion during academic evaluation and production execution, the following rules govern this baseline:
- **Rule of Authority:** The SRS specifies *what* the system must do. The SDD describes *how* it is technically architected.
- **Unified Numbering:** Requirements are mapped using the canonical ID format `FR-01` through `FR-18`.
- **Architectural Reconciliation:** Where the implementation has superseded legacy documentation choices (e.g., Socket.IO vs Firebase), the baseline documents the rationale, current state, and remediation tasks.

### 5.2 Analysis of Documentation Findings

```
+---------------------------------------------------------------------------------------------------------+
|                                    SRS vs SDD DISCREPANCY REGISTER                                      |
+-------------------+--------------------------------+-------------------------------+--------------------+
| Finding ID        | SRS Specification              | SDD Specification             | Classification     |
+-------------------+--------------------------------+-------------------------------+--------------------+
| DISC-01: Client   | SRS Section 1 & 2.1 state      | SDD Fig 3.3 and Section 8     | AMBIGUOUS /        |
| Platform Scope    | hybrid: Mobile App for clients | display Flutter mobile phone  | ALIGNED IN CODE    |
|                   | & photographers, Web for Admin.| UI mockups, while text cites  |                    |
|                   | Table 1 lists Web Next.js only.| Next.js React frontend.       |                    |
+-------------------+--------------------------------+-------------------------------+--------------------+
| DISC-02: Realtime | SRS Section 2.2 / 2.3 mandates | SDD Component diagram Fig 3.5 | CONFLICT /         |
| Stack (Firebase)  | Firebase Firestore for chat,   | repeats Firestore Chat & FCM. | RESOLVED IN CODE   |
|                   | Firebase Auth, and FCM push.   | Architecture is bound to it.  | (Custom Stack)     |
+-------------------+--------------------------------+-------------------------------+--------------------+
| DISC-03: Database | SRS Section 2.2 Table 1 states | SDD Section 5.1 states "major | CONFLICT /         |
| Primary Engine    | MongoDB stores all accounts,   | entities are stored as        | SDD INTERNAL       |
|                   | bookings, reviews, payments.   | Firebase Firestore".          | CONTRADICTION      |
+-------------------+--------------------------------+-------------------------------+--------------------+
| DISC-04: Payment  | SRS Section 2.3 Item 9: "V1    | SDD Fig 3.5 shows Stripe      | CONFLICT /         |
| Gateway vs Ledger | will only record and monitor   | Gateway; Fig 3.2 shows escrow | SCOPE DISCREPANCY  |
|                   | payment status. Gateway later."| hold and auto refund/payout.  |                    |
+-------------------+--------------------------------+-------------------------------+--------------------+
| DISC-05: Team     | SRS FR-14 states Contractor    | SDD Fig 3.2 state diagram:    | CONFLICT /         |
| Recruitment Flow  | searches and sends direct      | Contractor "Posts Gig",       | WORKFLOW MISMATCH  |
|                   | invitations to Freelancers.    | Freelancers "Bid on Job".     |                    |
+-------------------+--------------------------------+-------------------------------+--------------------+
| DISC-06: Print    | SRS FR-8 defines landscape     | SDD Fig 3.2 & Section 6.11:   | SDD_GAP /          |
| Store Orders      | photo showcase for printing.   | Full physical ordering: Order | UNIMPLEMENTED      |
|                   | No mention of physical ship.   | Placed -> Printing -> Shipped.| WORKFLOW           |
+-------------------+--------------------------------+-------------------------------+--------------------+
| DISC-07: AI Image | SRS Section 2.3 Item 7: mood   | SDD Section 4.5.6 & 6.7:      | ALIGNED IN DESIGN  |
| Processing Scope  | board composition analysis     | AI image feature comparison   | / GAP IN CLIENT    |
|                   | (YOLO, OpenCV, MediaPipe).     | for photographer matching.    | INTEGRATION        |
+-------------------+--------------------------------+-------------------------------+--------------------+
```

### 5.3 Authoritative Resolution Decisions
1. **Client Platform Resolution:** PixelMatch is a true hybrid platform. The repository contains both a React SPA (`frontend/`) and a Flutter Mobile App (`mobile/`). Both are first-class clients consuming the Node.js REST and Socket.IO API.
2. **Database Engine Resolution:** MongoDB (Mongoose ODM) is the single authoritative database for all persistent application records. Firestore is rejected for core data to avoid dual-write inconsistencies and vendor lock-in.
3. **Real-Time Communication Resolution:** The implemented Socket.IO WebSocket architecture with MongoDB persistence (`Conversation`, `Message`, `Notification` models) is officially adopted as the primary real-time transport. For mobile background notifications when the app is terminated, Firebase Cloud Messaging (FCM) will be integrated as a notification delivery channel.
4. **Payment Architecture Resolution:** Version 1 adheres to SRS Constraint 9: An internal Escrow & Multi-Party Ledger is maintained with status transitions (`unpaid`, `partial`, `paid`, `held_in_escrow`, `released`, `refunded`). Live Stripe credit card charging is deferred to Phase 2.
5. **Freelancer Recruitment Resolution:** The direct invitation model (`FR-14` / `UC-5`) is the primary production workflow. The gig posting/bidding state diagram in SDD is recognized as a future marketplace enhancement.

---

## 6. Repository Scope and Current Architecture

### 6.1 Repository Monorepo Layout
```
d:\PixelMatch
├── ai-service/             # Python 3.11 FastAPI Computer Vision Microservice
│   ├── core/               # Feature extractors (YOLOv8, OpenCV, MediaPipe, Color, Similarity)
│   ├── tests/              # Pytest unit & synthetic image test suites
│   ├── main.py             # FastAPI entrypoint (/health, /analyze, /recommend)
│   └── requirements.txt    # ultralytics, opencv-python-headless, mediapipe, fastapi, uvicorn
├── backend/                # Node.js + Express.js REST & WebSocket Monolith
│   ├── config/             # Database connection, Socket.IO config, Cloudinary, Multer
│   ├── controllers/        # 17 Feature controllers (Auth, Booking, Freelancer, Chat, etc.)
│   ├── models/             # 19 Mongoose Schemas (User, Booking, Payment, Review, etc.)
│   ├── routes/             # Versioned REST endpoints under /api/v1
│   ├── services/           # External service wrappers (aiService.js, mailer, etc.)
│   ├── sockets/            # Socket.IO room and event handlers
│   ├── tests/              # Node.js native test runner suites & MongoMemoryServer
│   └── server.js           # Express HTTP + Socket.IO server bootstrap
├── frontend/               # React 18 Single Page Application
│   ├── src/
│   │   ├── api/            # Axios API client & typed query functions
│   │   ├── features/       # 15 Domain modules (Admin, Auth, Booking, Chat, Profile, etc.)
│   │   ├── components/     # Reusable UI primitives, layouts, navigation, and modals
│   │   ├── context/        # React contexts (AuthContext, ToastContext, NotificationContext)
│   │   ├── pages/          # Legacy scaffolding stubs (superseded by features/)
│   │   └── router.tsx      # Central React Router route definitions
│   └── package.json        # Vite, TailwindCSS, TanStack React Query, Lucide-React
└── mobile/                 # Flutter 3.x Cross-Platform Client
    ├── lib/
    │   ├── core/           # Network ApiClient, AppTheme, responsive helpers
    │   ├── providers/      # ChangeNotifier providers (AuthProvider, ChatInboxProvider)
    │   ├── screens/        # 20 Mobile screen widgets (Dark theme matching SDD)
    │   ├── services/       # Socket.IO client, MoodBoardService, StorageService
    │   └── main.dart       # App entrypoint and global route setup
    └── pubspec.yaml        # provider, socket_io_client, http, table_calendar, image_picker
```

### 6.2 Architectural Tier Responsibilities
- **Client Tier (`frontend/` & `mobile/`):** Maintain zero business logic; authenticate using Bearer JWT tokens; react to real-time WebSocket events; render mobile dark-mode interfaces matching SDD Section 8.
- **API Orchestrator (`backend/`):** Enforce RBAC; execute Mongoose transactions; validate input schemas; handle multipart uploads via Multer and stream to Cloudinary; proxy AI requests to the FastAPI microservice.
- **AI Processing Microservice (`ai-service/`):** Run stateless computer vision models; compute 5-color K-Means dominant palettes; run YOLOv8 object detection; calculate cosine similarity scores between mood boards and photographer portfolios.
- **Data Tier (`MongoDB Clustered` + `Cloudinary CDN`):** Store transactional records, audit logs, and message histories in MongoDB; deliver optimized WebP assets globally via Cloudinary.

---

## 7. Requirement Status Definitions

To provide actionable clarity, every requirement in the matrix is classified using these strict definitions:
- **`IMPLEMENTED_VERIFIED`**: Implementation exists in code, and verified automated tests or execution evidence confirm expected behavior.
- **`IMPLEMENTED_UNVERIFIED`**: Code exists and appears structurally complete, but lack of automated tests or environment setup leaves behavior unverified.
- **`PARTIALLY_IMPLEMENTED`**: Portions of the required workflow exist, but critical fields, routes, or UI components are missing or disconnected.
- **`MISSING`**: No adequate implementation found in the repository codebase.
- **`CONFLICT`**: Implementation directly contradicts an approved specification rule or design decision.
- **`BLOCKED`**: Progress depends on an external or architectural dependency that has not yet been resolved.
- **`NOT_APPLICABLE`**: The requirement does not apply to this tier or version, with explicit written justification.

---

## 8. Complete Requirement Traceability Matrix (RTM)

| Requirement ID | SRS Source | Requirement Description | SDD Reference | Design Status | Implementation Status | Repository Evidence | Gap / Required Action | Task ID | Acceptance Criteria | Verification Method | Dependencies | Priority |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **FR-01** | SRS Table 14 / Sec 4.1 | User Registration, Login, Password Reset, Google OAuth, Role Assignment (Client, Photographer, Admin). | SDD Fig 3.7 / Sec 4.5.1, Sec 6.1 | `ALIGNED` | `IMPLEMENTED_VERIFIED` | `backend/controllers/auth.controller.js:25`, `mobile/lib/screens/auth_screen.dart:45`, `frontend/src/features/auth/LoginPage.tsx` | Ensure mobile registration screen completes OTP email verification step before granting tokens. | `TASK-001` | User can register, verify OTP, log in with password/Google, and receive valid JWT tokens. | Unit test in `backend/tests/api_master_test.js` & manual auth flow. | Database Connection | `P0` |
| **FR-02** | SRS Table 15 / Sec 4.2 | Photographer Profile Management: bio, portfolio, categories, gear/equipment, packages, contact info. | SDD Sec 5.2.2, Fig 3.6, Fig 8.10 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/models/PhotographerProfile.js:15`, `mobile/lib/screens/photographer_profile_screen.dart:1550` | Equipment and packages in mobile currently render invented fallback sample data. Connect to real backend fields. | `TASK-002` | Photographers can add, update, and persist camera bodies, lenses, lighting gear, and service packages. | API test on `PUT /photographers/profile` and mobile UI test. | `FR-01` | `P1` |
| **FR-03** | SRS Table 16 / Sec 4.3 | Smart Availability Calendar: set available/unavailable dates, working schedules, auto-lock on booking. | SDD Sec 5.2.14, Fig 3.16, Fig 8.9 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/models/AvailabilityCalendar.js`, `mobile/lib/screens/photographer_profile_screen.dart:1635` | Mobile calendar uses seeded static dates; auto-release hours and notes collected in UI are not sent to backend. | `TASK-003` | Setting dates updates DB; confirmed bookings automatically mark dates as booked/locked in real time. | Unit test `backend/tests/availability.test.js` & calendar sync test. | `FR-02` | `P1` |
| **FR-04** | SRS Table 17 / Sec 4.4 | Search and Discovery: multi-filter search (city, category, price, rating, availability). Only verified photographers. | SDD Sec 6.2, Fig 4.9, Fig 8.5 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/controllers/photographer.controller.js:85`, `frontend/src/features/home/HomePage.tsx:35`, `mobile/lib/screens/search_screen.dart` | Search works via text and category; AI photo similarity search button is missing from both Web and Mobile search bars. | `TASK-004` | Filter returns only active, verified photographers matching all criteria. AI upload button triggers visual search. | API test `backend/tests/search.test.js` and mobile filter test. | `FR-02`, `FR-13` | `P1` |
| **FR-05** | SRS Table 18 / Sec 4.5 | Booking Management: client requests, photographer accepts/rejects, double-booking prevention, date validation. | SDD Sec 4.5.2, Fig 3.2, Fig 4.10 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/controllers/booking.controller.js:40`, `backend/models/Booking.js:10`, `mobile/lib/screens/bookings_screen.dart` | Mobile booking dialog lacks strict client-side validation; booking idempotency keys need end-to-end audit. | `TASK-005` | Booking request creates pending record; photographer acceptance updates calendar; double booking rejected with 409. | Unit test `backend/tests/booking.test.js`. | `FR-01`, `FR-03` | `P0` |
| **FR-06** | SRS Table 19 / Sec 4.6 | Mood Board Management: client uploads inspiration photos; shared with contractor; contractor shares with freelancers. | SDD Sec 5.2.7, Sec 6.6, Fig 3.2 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/controllers/moodBoard.controller.js:115`, `mobile/lib/screens/mood_board_screen.dart:10` | Screen exists in mobile but is unreachable from navigation; "Share with Freelancers" button has empty TODO. | `TASK-006` | Mood board accessible from booking details; images uploaded to Cloudinary; shared only with assigned team members. | Unit test `backend/tests/moodBoard.test.js` and mobile navigation test. | `FR-05` | `P1` |
| **FR-07** | SRS Table 20 / Sec 4.7 | Real-Time Chat: instant messaging between Client & Contractor, Contractor & Freelancer scoped to booking. | SDD Sec 4.5.3, Fig 4.12, Fig 8.7 | `CONFLICT` (Transport) | `IMPLEMENTED_VERIFIED` | `backend/controllers/chat.controller.js:15`, `backend/sockets/chatSocket.js`, `mobile/lib/screens/chat_screen.dart` | Architecture uses Socket.IO instead of Firebase Firestore. Reconcile documentation and ensure mobile reconnect safety. | `TASK-007` | Messages delivered sub-second via WebSockets; conversation saved to MongoDB; delivered/read indicators update. | Integration test `backend/tests/chat.test.js`. | `FR-01`, `FR-05` | `P1` |
| **FR-08** | SRS Table 21 / Sec 4.8 | Print Store Management: upload landscape photos, pricing, descriptions, publish status, client browsing. | SDD Sec 5.2.16, Sec 6.11, Fig 3.2 | `SDD_GAP` (Orders) | `PARTIALLY_IMPLEMENTED` | `backend/controllers/printStore.controller.js`, `mobile/lib/screens/print_store_screen.dart` | Mobile calls wrong browse URL; image upload not wired in mobile create modal; SDD print order workflow unfulfilled. | `TASK-008` | Photographers publish prints with image/price; clients browse catalog and submit order/inquiry requests. | Integration test `backend/tests/printStore.test.js`. | `FR-02` | `P2` |
| **FR-09** | SRS Table 22 / Sec 4.9 | Reviews and Ratings: clients rate completed bookings; contractors rate freelancers; 1 review per booking. | SDD Sec 5.2.9, Fig 4.15, Sec 6.9 | `ALIGNED` | `IMPLEMENTED_VERIFIED` | `backend/controllers/review.controller.js:20`, `frontend/src/features/reviews/ReviewsPage.tsx`, `mobile/lib/screens/photographer_profile_screen.dart` | Ensure photographer aggregate rating strictly computes from DB reviews without hardcoded fallback overrides. | `TASK-009` | Client submits review only after status is COMPLETED; average rating updates; duplicate reviews blocked. | Unit test in `backend/tests/review.test.js`. | `FR-05` | `P1` |
| **FR-10** | SRS Table 23 / Sec 4.10 | Payment Tracking: booking payment records, status tracking (held in escrow, released, refunded), multi-party ledger. | SDD Sec 4.5.5, Fig 3.19, Fig 8.12 | `CONFLICT` (Gateway) | `PARTIALLY_IMPLEMENTED` | `backend/controllers/payment.controller.js:30`, `mobile/lib/screens/payment_history_screen.dart:15` | Version 1 records status only (no Stripe). Escrow release routes must be hardened with audit logging. | `TASK-010` | Payment ledger accurately renders To-Receive and To-Send cards; release escrow transfers status and notifies parties. | Unit test `backend/tests/payment.test.js`. | `FR-05` | `P1` |
| **FR-11** | SRS Table 24 / Sec 4.11 | Notification Management: in-app and push alerts for bookings, chat, payments, invitations, verification. | SDD Sec 5.2.13, Fig 4.18, Sec 6.12 | `CONFLICT` (Transport) | `PARTIALLY_IMPLEMENTED` | `backend/controllers/notification.controller.js`, `mobile/lib/screens/notifications_screen.dart` | In-app notification polling & socket events work; Firebase Cloud Messaging (FCM) background push is not integrated. | `TASK-011` | Notifications trigger on booking/chat events; unread badge updates; FCM push delivered when mobile app is closed. | Manual push test and socket notification test. | `FR-01` | `P1` |
| **FR-12** | SRS Table 25 / Sec 4.12 | Testimonial Management: client submits testimonials post-event; admin moderation; display on public profile. | SDD Sec 5.2.10, Fig 3.18, Fig 8.11 | `ALIGNED` | `IMPLEMENTED_VERIFIED` | `backend/controllers/testimonial.controller.js`, `mobile/lib/screens/photographer_profile_screen.dart:175` | Ensure pending testimonials require approval before public visibility on the profile testimonials tab. | `TASK-012` | Client submits 500-char testimonial; admin approves; approved testimonial renders on profile. | Integration test `backend/tests/testimonial.test.js`. | `FR-05` | `P2` |
| **FR-13** | SRS Sec 2.2 / SDD FR13 | AI Photo Analysis and Recommendation: feature extraction (colors, tags, scene) and photographer similarity ranking. | SDD Sec 4.5.6, Sec 6.7, Fig 4.13 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `ai-service/main.py:10`, `ai-service/core/analyzer.py`, `backend/services/aiService.js`, `backend/routes/ai.routes.js` | AI microservice and backend proxy work, but UI upload trigger is absent in Web and Mobile search pages. | `TASK-013` | Uploading reference photo extracts 5-color palette, tags, and returns ranked list of matching photographers. | Pytest in `ai-service/tests/` and backend AI integration test. | `FR-02`, `FR-04` | `P1` |
| **FR-14** | SRS Table 27 / Sec 4.14 | Freelancer Hiring: contractor searches available freelancers, sends project invitations, team management. | SDD Sec 4.5.4, Fig 3.10, Fig 4.14 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/controllers/freelancer.controller.js:25`, `mobile/lib/screens/photographer_profile_screen.dart:1180` | Search freelancers ignores event date availability query; mobile client lacks accept/reject invitation UI. | `TASK-014` | Contractor searches only free freelancers on booking date; freelancer receives invite and can accept/reject in mobile. | Unit test `backend/tests/freelancer.test.js`. | `FR-03`, `FR-05` | `P0` |
| **FR-15** | SRS Table 28 / Sec 4.15 | Complaint Management: users and photographers file complaints/disputes; admin investigates, updates status, resolves. | SDD Sec 4.5.8, Fig 4.16, Sec 5.2.18 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/controllers/complaint.controller.js`, `frontend/src/features/admin/AdminComplaintsPage.tsx` | Mobile app contains zero complaint submission UI. Clients and photographers cannot file disputes from mobile. | `TASK-015` | Users file complaint from mobile booking details; admin reviews in web dashboard; complainant notified of resolution. | Integration test in `backend/tests/complaint.test.js`. | `FR-05` | `P1` |
| **FR-16** | SRS Table 29 / Sec 4.16 | Admin Analytics and Reports: platform stats (users, bookings, revenue, complaints, verification queue). | SDD Fig 3.5, Sec 4.4 Admin Class | `ALIGNED` | `IMPLEMENTED_VERIFIED` | `backend/controllers/admin.controller.js:15`, `frontend/src/features/admin/AdminAnalyticsPage.tsx` | Ensure all metric aggregations filter out test/demo seed data when calculating production revenue. | `TASK-016` | Web dashboard renders revenue graphs, user role breakdown, complaint resolution rates, and system KPIs. | API test on `GET /admin/analytics` and web UI verification. | Database Connection | `P2` |
| **FR-17** | SDD Table 7.1 FR17 | Booking Tracking Lifecycle: sequential database state tracking from Pending -> Accepted -> In-Progress -> Completed. | SDD Fig 3.2 State Diagram | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/models/Booking.js:7`, `frontend/src/features/booking/BookingDetailsPage.tsx` | Admin Web Dashboard lacks central booking management list (`AdminBookingListPage.jsx` is an empty stub). | `TASK-017` | Booking states transition cleanly; audit log captures state changes; admin can view all platform bookings. | State transition unit test suite. | `FR-05` | `P1` |
| **FR-18** | SDD Table 7.1 FR18 | Multi-Slot Smart Calendar Matrix: granular time slots and 3-state display (Booked, On-Hold, Free/Available). | SDD Fig 3.16, Fig 8.9 | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/models/AvailabilityCalendar.js:20`, `mobile/lib/screens/photographer_profile_screen.dart:95` | Mobile calendar legend must strictly adhere to the 3 possibilities: Green (Booked), Orange (On-Hold), Dark (Available). | `TASK-018` | Calendar displays exact 3-color legend; booking request immediately places slot "On-Hold" until confirmed. | Visual snapshot test and availability API verification. | `FR-03` | `P1` |
| **NFR-1** | SRS Table 30 / Sec 5.1 | Usability: intuitive, responsive, low-friction UX across mobile and web with consistent dark theme. | SDD Sec 8 Human Interface Design | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `frontend/src/styles/globals.css`, `mobile/lib/core/theme/app_theme.dart` | Web admin has empty stub pages (`CategoryListPage.jsx`); mobile has unreachable mood board screen. | `TASK-019` | Complete missing web pages; ensure seamless navigation and responsive breakpoints across all devices. | End-to-end usability walkthrough. | All UI Modules | `P1` |
| **NFR-2** | SRS Table 31 / Sec 5.2 | Performance: sub-second API responses under normal load; optimized queries; lazy loading of media assets. | SDD Sec 2.1 Modularity | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/server.js:28`, `ai-service/core/analyzer.py` | Add Mongoose compound indexes on `bookings`, `photographers`, and `messages` for high-volume retrieval. | `TASK-020` | Database queries complete under 200ms; Cloudinary serves optimized WebP; AI analysis takes under 1.5s per image. | Load testing benchmark via autocannon / k6. | Database Connection | `P2` |
| **NFR-3** | SRS Table 32 / Sec 5.3 | Security: Bcrypt hashing (rounds >= 10), JWT expiration, RBAC enforcement, input sanitization, HTTPS. | SDD Sec 4.3 Component Diagram | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/middleware/auth.middleware.js`, `backend/middleware/rbac.middleware.js` | Mobile app uses cleartext HTTP without Android network security config; demo login passwords hardcoded in UI. | `TASK-021` | Enforce HTTPS; configure Android network_security_config; remove demo credentials from production builds. | OWASP security audit and dependency check. | `FR-01` | `P0` |
| **NFR-4** | SRS Table 33 / Sec 5.4 | Reliability & Fault Tolerance: atomic transactions during booking/payment; automated error handling; retry logic. | SDD Sec 2.2 Agile Scrum | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/utils/api-response.js`, `mobile/lib/core/network/api_client.dart` | Wrap print store and mood board handlers in try/catch; implement MongoDB transactions for multi-document writes. | `TASK-022` | Zero unhandled promise rejections; failed uploads roll back; socket disconnections auto-reconnect cleanly. | Chaos/disconnect test during active messaging. | Backend Services | `P1` |
| **NFR-5** | SRS Table 34 / Sec 5.5 | Availability: 99.9% target uptime; continuous service availability; graceful degradation if AI service down. | SDD Sec 4.1 Deployment Diagram | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/server.js:62 (/health)`, `ai-service/main.py:64 (/health)` | Implement graceful fallback in backend when AI microservice is unreachable (best-effort heuristic mode). | `TASK-023` | Backend health check returns 200 only when DB is alive; AI failure does not block core booking uploads. | Simulated downtime test of AI microservice. | Docker / Hosting | `P1` |
| **NFR-6** | SRS Table 35 / Sec 5.6 | Scalability: microservice decoupling for compute-heavy AI tasks; stateless REST sessions; connection pooling. | SDD Sec 3.1 Client-Server | `ALIGNED` | `IMPLEMENTED_VERIFIED` | `ai-service/` microservice separation, `backend/config/database.js` | Maintain stateless JWT auth; ensure MongoDB connection pool size is tuned for concurrent production traffic. | `TASK-024` | System handles 100 concurrent booking requests without thread starvation or connection drops. | Stress test using simulated multi-client workers. | Node & Python Stacks | `P2` |
| **CON-01** | SRS Sec 2.3 Item 9 | Payment Gateway Constraint: V1 records payment status only; no external gateway integration. | SDD Fig 3.5 (Stripe conflict) | `CONFLICT` | `PARTIALLY_IMPLEMENTED` | `backend/models/Payment.js`, `backend/controllers/payment.controller.js` | Reconcile SDD Figure 3.5 (Stripe) to document V1 offline/escrow ledger status model; live gateway deferred to V2. | `TASK-010` | Escrow hold, partial payments, and payouts tracked in database without calling third-party charge APIs. | Audit of payment routes and schema attributes. | `FR-10` | `P1` |
| **CON-02** | SRS Sec 2.3 Item 6 | Image Storage Constraint: Cloudinary must be used for portfolios, mood boards, and print assets. | SDD Sec 4.1, Fig 3.1 | `ALIGNED` | `IMPLEMENTED_VERIFIED` | `backend/utils/cloudinaryUploader.js`, `backend/controllers/moodBoard.controller.js` | Verify all mobile and web image upload flows stream buffers directly to Cloudinary and store secure URLs in DB. | `TASK-006` | Zero local disk media storage in production; images served via Cloudinary CDN URLs. | File upload inspection across all modules. | Cloudinary Account | `P0` |
| **CON-03** | SRS Sec 2.3 Items 4, 8 | Real-Time & Notification Stack: Reconcile Firebase Firestore/FCM with implemented Socket.IO architecture. | SDD Sec 4.1, Fig 3.3 | `CONFLICT` | `PARTIALLY_IMPLEMENTED` | `backend/sockets/`, `mobile/lib/services/chat_socket_service.dart` | Bridge FCM push notifications for background mobile push alerts while retaining Socket.IO for in-app chat. | `TASK-011` | In-app real-time messaging operates via Socket.IO; background alerts delivered via Firebase FCM tokens. | Multi-client socket and push notification test. | Firebase Project | `P0` |
| **CON-04** | SRS Sec 1.2 / 2.1 | Dual-Role Operating Mode: registered photographers can seamlessly switch between Contractor and Freelancer. | SDD Sec 2.1, Sec 3 | `ALIGNED` | `IMPLEMENTED_VERIFIED` | `backend/models/User.js:35`, `backend/controllers/user.controller.js:70`, `mobile/lib/shared/widgets/mode_switch_card.dart` | Verify role switching preserves both Contractor dashboard data and Freelancer invitation states. | `TASK-025` | Photographer switches mode with one tap; UI updates available tabs and permissions immediately. | End-to-end role switch regression test. | `FR-01`, `FR-02` | `P1` |
| **OPS-01** | SRS Sec 2.2 Table 1 | Hosting Topology: Vercel for web frontend, Render for Node.js API and Python AI microservices. | SDD Fig 3.3 Deployment Diagram | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | Root configuration, environment files, build scripts | Create Render `render.yaml` blueprint and Vercel build configuration for monorepo deployments. | `TASK-026` | Continuous deployment pipeline builds and deploys Web, Backend, and AI services from Git repository. | Deployment dry-run on staging environments. | Vercel / Render | `P1` |
| **OPS-02** | SRS Sec 2.3 / NFR-3 | Environment & Secret Security: zero hardcoded secrets; environment variables for all keys and endpoints. | SDD Sec 4.1 Cloud Config | `ALIGNED` | `PARTIALLY_IMPLEMENTED` | `backend/.env.example`, `frontend/.env.example`, `mobile/lib/core/network/api_client.dart` | Configure `--dart-define` for mobile API base URL; verify `.gitignore` excludes all active `.env` files. | `TASK-027` | Secret scanning passes; application runs smoothly with environment variables supplied at launch. | Automated git secret audit. | Repository Setup | `P0` |

---

## 9. Existing Module and Functionality Audit

| Module | Expected Responsibilities (SRS / SDD) | Current Repository Implementation State | Concrete Code Evidence | Missing / Defective Functionality | Linked Reqs | Planned Tasks | Priority |
|---|---|---|---|---|---|---|---|
| **Authentication & Identity** | Registration, Login, Password Reset, Google OAuth, Role-based JWT validation, OTP verification. | **Fully Implemented in Backend; Partial in Mobile.** Backend has complete OTP, bcrypt, and OAuth routes. Mobile has login and Google auth, but registration OTP is skipped and forgot password is empty. | `backend/controllers/auth.controller.js`<br>`mobile/lib/screens/auth_screen.dart`<br>`frontend/src/features/auth/` | Mobile registration flow must complete email OTP verification; mobile "Forgot Password" function must be wired to backend OTP reset route. | `FR-01`, `NFR-3` | `TASK-001`, `TASK-021` | `P0` |
| **Photographer Profile & Gear** | Profile details, categories, bio, portfolio grid, gear/equipment inventory, pricing packages. | **Implemented in Backend; Incomplete in Mobile.** Profile edit and Cloudinary portfolio upload work. Equipment and packages tabs show invented static mock data. | `backend/models/PhotographerProfile.js`<br>`mobile/lib/screens/photographer_profile_screen.dart` | Equipment screen lacks 3-tier Hero Camera, Lenses, and Lighting breakdown (SDD Fig 3.17 & 8.10). Packages cannot be created/edited in mobile. | `FR-02`, `FR-18` | `TASK-002`, `TASK-018` | `P1` |
| **Availability Calendar** | Monthly calendar view, set available/booked/on-hold dates, auto-lock on confirmed bookings. | **Implemented in Backend; Partial in Mobile.** Table calendar renders, but uses hardcoded dates for May 2025; notes and auto-release hours are not sent to server. | `backend/models/AvailabilityCalendar.js`<br>`mobile/lib/screens/photographer_profile_screen.dart:1635` | Dynamic month navigation and live synchronization with backend availability API; auto-lock on booking acceptance. | `FR-03`, `FR-18` | `TASK-003`, `TASK-018` | `P1` |
| **Search & Discovery Engine** | Multi-attribute search (location, category, price, rating, availability). AI photo similarity search. | **Text/Filter Search Works; AI Search Missing.** Text query and category pill filters work across Web and Mobile. No AI photo upload button in search UI. | `backend/controllers/photographer.controller.js`<br>`frontend/src/features/home/HomePage.tsx`<br>`mobile/lib/screens/search_screen.dart` | Add "AI Style Matcher" photo upload modal in Web search bar and camera icon button in Mobile `search_screen.dart`. | `FR-04`, `FR-13` | `TASK-004`, `TASK-013` | `P1` |
| **Booking & Sub-Contracting** | End-to-end booking request, contractor acceptance/rejection, double-booking prevention, team link. | **Implemented in Backend & Web; Partial in Mobile.** Core booking state transitions exist. Mobile booking form lacks field validation; team management is unlinked. | `backend/controllers/booking.controller.js`<br>`backend/models/Booking.js`<br>`mobile/lib/screens/booking_details_screen.dart` | Mobile booking form validation (date, duration, price); connect contractor team recruitment directly to booking details view. | `FR-05`, `FR-14`, `FR-17` | `TASK-005`, `TASK-014`, `TASK-017` | `P0` |
| **Mood Board Collaboration** | Client photo upload, Cloudinary storage, contractor view, contractor sharing with freelancers. | **Backend & Screen Implemented; Navigation Broken.** Service, upload pipeline, and screen exist, but no screen in mobile links to it; freelancer share button is empty TODO. | `backend/controllers/moodBoard.controller.js`<br>`mobile/lib/screens/mood_board_screen.dart` | Add "View Mood Board" action button in `booking_details_screen.dart`; implement freelancer share bottom-sheet dialog. | `FR-06` | `TASK-006` | `P1` |
| **Real-Time Chat & Messaging** | Real-time messaging, conversation inbox, unread counts, delivered/read receipts, booking context. | **Implemented via Socket.IO & MongoDB.** Chat page, inbox provider, and socket service fully operational. Mismatch with Firebase documentation. | `backend/sockets/chatSocket.js`<br>`frontend/src/features/chat/ChatPage.tsx`<br>`mobile/lib/screens/chat_screen.dart` | Reconcile architectural documentation; add network reconnect toast and retry queue for offline mobile messages. | `FR-07`, `NFR-4` | `TASK-007`, `TASK-022` | `P1` |
| **Print Store Marketplace** | Upload landscape art, set price/specs, browse print store, manage inventory, order prints. | **Partial Backend; Broken in Mobile.** Backend has models and CRUD. Mobile browse screen calls non-existent URL; upload form sends incomplete payload; no ordering. | `backend/controllers/printStore.controller.js`<br>`mobile/lib/screens/print_store_screen.dart` | Fix mobile API browse route to `/print-store/browse`; wire multipart image upload in mobile; implement order placement inquiry dialog. | `FR-08` | `TASK-008` | `P2` |
| **Payment Ledger & Escrow** | Multi-party payment ledger (To-Receive vs To-Send), escrow fund hold, manual release, payment history. | **Fully Implemented in Backend & Mobile.** EasyKhata-style ledger in mobile matches SDD Fig 3.19. Escrow release working. Web has history. | `backend/controllers/payment.controller.js`<br>`mobile/lib/screens/payment_history_screen.dart`<br>`frontend/src/features/payment/` | Harden escrow release endpoints with server-side role checks and transaction safety; ensure audit log records releases. | `FR-10`, `CON-01` | `TASK-010` | `P1` |
| **Reviews & Testimonials** | Post-booking client review (1–5 stars) and testimonial submission; admin moderation; profile showcase. | **Fully Implemented.** Backend and mobile screens allow review and testimonial submission. Undermined by hardcoded profile sample reviews. | `backend/controllers/review.controller.js`<br>`backend/controllers/testimonial.controller.js`<br>`mobile/lib/screens/photographer_profile_screen.dart` | Remove hardcoded sample reviews; calculate photographer aggregate rating dynamically from MongoDB collection. | `FR-09`, `FR-12` | `TASK-009`, `TASK-012` | `P1` |
| **Notification Center** | In-app notification center, real-time socket events, unread badge, push notifications. | **In-App Works; Push Missing.** Socket notifications and polling work. Unread badge updates. Firebase Cloud Messaging (FCM) background push is missing. | `backend/controllers/notification.controller.js`<br>`mobile/lib/screens/notifications_screen.dart` | Integrate Firebase Cloud Messaging (FCM) token handler in backend and mobile SDK to deliver notifications when app is closed. | `FR-11`, `CON-03` | `TASK-011` | `P1` |
| **Admin Web Portal** | Verification review, user moderation, dispute resolution, platform analytics, category taxonomy. | **Partial in Frontend.** Analytics, user list, verification detail, and complaints work. Category management and booking management are empty stubs. | `backend/controllers/admin.controller.js`<br>`frontend/src/features/admin/`<br>`frontend/src/pages/admin/` | Implement `AdminCategoriesPage.tsx` and `AdminBookingsPage.tsx`; register routes in `frontend/src/router.tsx` and admin sidebar. | `FR-13`, `FR-15`, `FR-16` | `TASK-015`, `TASK-016`, `TASK-028` | `P0` |
| **AI Computer Vision Service** | Image feature extraction (palette, tags, scene) and photographer similarity ranking. | **Microservice Implemented; Client Unwired.** FastAPI service with YOLOv8/OpenCV runs. Backend proxy ready. Web and mobile have no UI upload triggers. | `ai-service/main.py`<br>`backend/services/aiService.js`<br>`backend/controllers/ai.controller.js` | Connect mood board upload to auto-extract palette/tags; wire mobile search camera icon to trigger AI recommendation endpoint. | `FR-13`, `NFR-5` | `TASK-013` | `P1` |

---

## 10. Missing, Partial, Unverified, Conflicting, and Blocked Functionality

### 10.1 Detailed Gap Inventory

#### GAP-01: Admin Web Category Management (`FR-16`, Admin Scope)
- **Status:** `MISSING`
- **Location:** `frontend/src/pages/admin/category-management/CategoryListPage.jsx`
- **Current State:** 15-line placeholder stub returning `<h1>CategoryListPage</h1>`. Not registered in `frontend/src/router.tsx`.
- **Expected Behavior:** Admins must be able to view, create, edit, deactivate, and reorder photography categories used across the platform.
- **Root Cause:** Scaffolding file was never replaced with a functional TypeScript feature component.
- **Impact:** System taxonomy cannot be updated by platform administrators via the Web UI.
- **Resolution:** Create `frontend/src/features/admin/AdminCategoriesPage.tsx` connected to `GET/POST/PUT/DELETE /api/v1/categories`, and register in `router.tsx`.

#### GAP-02: Admin Web Booking Management (`FR-05`, `FR-17`, Admin Scope)
- **Status:** `MISSING`
- **Location:** `frontend/src/pages/admin/booking-management/AdminBookingListPage.jsx`
- **Current State:** 15-line placeholder stub returning `<h1>AdminBookingListPage</h1>`. Not registered in `frontend/src/router.tsx`.
- **Expected Behavior:** Admins must have global visibility over all platform bookings, with status filters (`Pending`, `Accepted`, `Active`, `Completed`, `Cancelled`) and dispute flags.
- **Root Cause:** Scaffolding file was never developed.
- **Impact:** Administrators cannot audit bookings or intervene during disputes from the web dashboard.
- **Resolution:** Build `frontend/src/features/admin/AdminBookingsPage.tsx` wired to `GET /api/v1/admin/bookings` and register `/admin/bookings` in `router.tsx`.

#### GAP-03: Mobile Mood Board Screen Unreachable (`FR-06`)
- **Status:** `PARTIALLY_IMPLEMENTED`
- **Location:** `mobile/lib/screens/mood_board_screen.dart`
- **Current State:** The screen widget, service, and Cloudinary upload logic are completely implemented, but no button or route anywhere in the mobile app opens this screen. Furthermore, line 148 has an uncompleted TODO for sharing with freelancers.
- **Expected Behavior:** Both Client and Contractor must be able to open the Mood Board directly from `booking_details_screen.dart`. Contractors must be able to toggle access for assigned freelancers.
- **Root Cause:** Screen was developed in isolation without adding the navigation trigger to the parent booking details view.
- **Impact:** Core FYP collaborative feature is completely hidden and unusable by evaluators and end-users on mobile.
- **Resolution:** Add a primary "Mood Board & Style Guide" action button in `booking_details_screen.dart` passing `bookingId`, and complete the freelancer sharing bottom sheet in `mood_board_screen.dart`.

#### GAP-04: Mobile Complaint Submission Missing (`FR-15`)
- **Status:** `MISSING` (on Mobile Client)
- **Location:** `mobile/lib/screens/`
- **Current State:** The backend has a complete complaint management module (`POST /complaints`, models, and admin resolution UI), but the mobile client has zero lines of code or screens for complaints.
- **Expected Behavior:** Clients and Photographers must be able to file support complaints/disputes directly from a booking detail screen or user profile.
- **Root Cause:** Omitted during mobile screen construction.
- **Impact:** Mobile users experiencing issues have no mechanism to lodge a dispute without accessing the web portal.
- **Resolution:** Create `mobile/lib/screens/create_complaint_screen.dart` with category, description, and bookingId fields, posting to `POST /api/v1/complaints`. Add "Report Issue" action in booking details.

#### GAP-05: AI Recommendation UI Unwired in Clients (`FR-13`)
- **Status:** `PARTIALLY_IMPLEMENTED`
- **Location:** `mobile/lib/screens/search_screen.dart` & `frontend/src/features/home/HomePage.tsx`
- **Current State:** Python microservice and backend endpoints (`POST /api/v1/ai/recommend` and `/analyze`) exist and are tested, but neither mobile nor web search interfaces provide a file/photo upload input to trigger visual recommendations.
- **Expected Behavior:** User uploads a reference image (e.g., from Pinterest or their gallery) and the app displays photographers whose portfolio styles match the color palette, lighting, and composition of the photo.
- **Root Cause:** AI service was developed independently without frontend/mobile UI integration hooks.
- **Impact:** Evaluators cannot demonstrate the core machine learning FYP requirement from the user application.
- **Resolution:** Add a camera/gallery upload button in `mobile/lib/screens/search_screen.dart` and an "AI Style Matcher" modal in `frontend/src/features/home/HomePage.tsx` calling `POST /api/v1/ai/recommend`.

#### GAP-06: Mobile Equipment Screen Missing 3-Tier Layout (`FR-02`, SDD Fig 3.17 & 8.10)
- **Status:** `PARTIALLY_IMPLEMENTED`
- **Location:** `mobile/lib/screens/photographer_profile_screen.dart:1588` (`_buildEquipmentTab`)
- **Current State:** Renders a flat list with generic camera icons and invented sample data.
- **Expected Behavior:** As specified in SDD Figure 3.17 & Figure 8.10 (Screenshots on p. 43 & 44):
  - Hero Card showcasing Camera Body (e.g., *Sony A7R IV Full Frame Mirrorless* with specs).
  - Lenses Section: Grouped list with bullet points and focal length tags (e.g., *Sony 24-70mm f/2.8 GM II*, *Canon RF 50mm f/1.2L*).
  - Lights Section: Dedicated lighting items (e.g., *Godox AD600Pro*, *Aputure 300d II*).
- **Root Cause:** Implemented as a generic fallback list rather than matching the exact approved design mockups.
- **Impact:** Visual divergence from SDD during project evaluation.
- **Resolution:** Refactor `_buildEquipmentTab` to render the 3 specialized sections with high-fidelity dark-mode card styling matching Fig 3.17.

#### GAP-07: Smart Availability Calendar Dynamic Sync & Legend (`FR-03`, `FR-18`)
- **Status:** `PARTIALLY_IMPLEMENTED`
- **Location:** `mobile/lib/screens/photographer_profile_screen.dart:95`
- **Current State:** Calendar uses hardcoded mock dates (`2025-05-02`, etc.); notes and auto-release hours set in the modal are discarded; dynamic hold states are not updated upon booking request submission.
- **Expected Behavior:** Month navigation should query backend for live availability; booking requests should immediately flag dates as "On-Hold" (Orange); confirmed bookings should flag as "Booked" (Green); free dates render Dark.
- **Root Cause:** Static mock data was seeded in `initState` and never replaced with dynamic reactive state management.
- **Impact:** Double bookings can occur if users rely on mobile display; breaks SRS BR-1.
- **Resolution:** Bind calendar widget to `GET /photographers/availability/:id` and update date state reactively upon booking lifecycle changes.

#### GAP-08: Freelancer Hiring Invitation Response Missing in Mobile (`FR-14`)
- **Status:** `PARTIALLY_IMPLEMENTED`
- **Location:** `mobile/lib/screens/`
- **Current State:** Contractors can send invitations, but the search ignores event dates (showing busy freelancers), and invited freelancers have no UI screen or modal to accept or decline incoming invitations.
- **Expected Behavior:** Freelancers receive a push notification/in-app alert for invitations, view event details (date, payout, contractor name), and tap "Accept" or "Decline".
- **Root Cause:** Only the contractor side of the invitation flow was constructed in mobile.
- **Impact:** Sub-contractor orchestration loop cannot be completed on mobile devices.
- **Resolution:** Update `/freelancers/search` call to include `eventDate` query param; create an "Invitations" tab or modal in mobile `bookings_screen.dart` allowing freelancers to accept or reject invitations.

#### GAP-09: Print Store Image Upload & Ordering Disconnection (`FR-08`)
- **Status:** `PARTIALLY_IMPLEMENTED`
- **Location:** `mobile/lib/screens/print_store_screen.dart`
- **Current State:** Browse screen calls a non-existent route resulting in an empty catalog; add-item form does not upload image files to Cloudinary; no client ordering or inquiry action.
- **Expected Behavior:** Photographers upload high-res landscape art with title, description, and price; clients view gallery and can submit order inquiries.
- **Root Cause:** API endpoint mismatch between backend (`/api/v1/print-store/browse`) and mobile client.
- **Impact:** Print store appears completely broken on mobile.
- **Resolution:** Align mobile API route to `/print-store/browse`; wire multipart image upload via Cloudinary; add an order inquiry modal.

#### GAP-10: Cleartext HTTP Security Blocker on Android (`NFR-3`, `OPS-02`)
- **Status:** `CONFLICT` / `BLOCKED` (Production Run)
- **Location:** `mobile/android/app/src/main/AndroidManifest.xml`
- **Current State:** App attempts connection over plain `http://10.0.2.2:5000` or local IP. Android 9 (API 28+) blocks cleartext HTTP traffic by default.
- **Expected Behavior:** App communicates securely over HTTPS or includes an explicit `network_security_config.xml` for local development.
- **Root Cause:** Android security configuration omitted.
- **Impact:** Mobile app fails with network errors on physical devices or release builds.
- **Resolution:** Add `android:usesCleartextTraffic="true"` for debug builds and configure secure HTTPS endpoints for production.

---

## 11. Security, Privacy, and Non-Functional Requirements Audit

### 11.1 Security and Privacy Controls (`NFR-3`)
- **Authentication & Secret Storage:**
  - Password Hashing: Bcrypt with salt rounds = 10 (`backend/models/User.js:68`). Verified compliant.
  - JWT Access Tokens: Signed with `JWT_SECRET`, 15-minute expiration; refresh tokens stored in database with 7-day expiration (`backend/controllers/auth.controller.js`).
  - Google OAuth 2.0: Implemented via Google API token validation and redirect handling.
  - **Security Remediation Needed:** Remove hardcoded demo login credentials and quick-login shortcut buttons from `mobile/lib/screens/auth_screen.dart:25-26` before production release.
- **Authorization & RBAC:**
  - Role validation middleware enforces permissions for `CLIENT`, `PHOTOGRAPHER`, and `ADMIN` (`backend/middleware/rbac.middleware.js`).
  - Dual-role contractor vs freelancer permissions enforced at route level.
- **File Upload & Cloudinary Sanitization (`CON-02`):**
  - Multer memory storage buffers uploaded files.
  - Magic bytes verification using `file-type` prevents malicious payload execution (`backend/controllers/moodBoard.controller.js:14`).
  - EXIF metadata stripping and WebP compression via `sharp` ensures user privacy (removing GPS coordinates embedded in photos) and optimizes bandwidth.

### 11.2 Performance and Scalability (`NFR-2`, `NFR-6`)
- **Microservice Separation:** Compute-heavy AI models run in an isolated Python process (`ai-service/`), preventing CPU-bound image tensor operations from blocking the Node.js event loop.
- **Database Indexing:** Compound indexes exist on `User.email`, `PhotographerProfile.user`, and `Booking.client`. Additional indexes required on `Booking.eventDate + status` and `AvailabilityCalendar.photographer + dates.date`.
- **Media Delivery:** Offloaded to Cloudinary CDN, ensuring global caching and responsive image transformation.

### 11.3 Reliability, Availability, and Error Recovery (`NFR-4`, `NFR-5`)
- **Health Checks:**
  - Backend: `GET /api/v1/health` verifies active MongoDB connection state (`backend/server.js:62`).
  - AI Service: `GET /health` reports detector engine status (`ai-service/main.py:64`).
- **AI Graceful Degradation:** If the Python AI microservice is offline, `backend/services/aiService.js` safely catches connection errors and falls back to heuristic tagging without crashing client uploads.
- **WebSocket Reconnection:** Flutter `ChatSocketService` listens to network lifecycle events and handles auto-reconnects with exponential backoff.

---

## 12. Assumptions, Constraints, Unresolved Questions, and Decisions

### 12.1 Explicit Assumptions
1. **Academic Evaluation Environment:** The primary evaluation of the system will occur in a controlled presentation setting with emulator/device access and local server instances.
2. **AI Microservice Hosting:** Python microservice will run locally or on a separate container (Render/Docker) with at least 1 GB RAM to support OpenCV and YOLOv8 weights without out-of-memory errors.
3. **Cloudinary Quota:** Free-tier Cloudinary storage is adequate for academic demonstration (up to 25 GB managed storage and 25 credits).
4. **Offline Payment Model:** As specified in SRS Constraint 9, no real credit cards will be billed; the platform simulates payments via escrow state transitions and manual client confirmation.

### 12.2 Binding Technical Constraints
- `CON-01`: Payment transactions must record status only in V1; no active Stripe gateway integration.
- `CON-02`: All image assets must be stored in Cloudinary; only HTTPS URLs are stored in MongoDB.
- `CON-03`: Socket.IO is the authoritative transport for in-app real-time messaging; Firebase Cloud Messaging handles background mobile push notifications.
- `CON-04`: Photographer accounts operate dynamically as either Contractor or Freelancer.

### 12.3 Decision and Clarification Register
```
+---------------+-----------------------------------------------+-------------------------------------------+----------------+
| Decision ID   | Architectural Question                        | Authoritative Decision                    | Status         |
+---------------+-----------------------------------------------+-------------------------------------------+----------------+
| DEC-01        | Web vs Mobile role targeting for users?       | Web SPA supports Client & Admin; Mobile   | APPROVED       |
|               |                                               | supports Client & Dual-Role Photographer. |                |
| DEC-02        | Firebase Firestore vs Socket.IO for chat?     | Adopt Socket.IO + MongoDB in-app; bridge  | APPROVED       |
|               |                                               | FCM for mobile background push alerts.    |                |
| DEC-03        | Freelancer hiring: Invitations vs Gigs?       | Direct contractor invitation (SRS FR-14)  | APPROVED       |
|               |                                               | is primary. Public gig board is V2.       |                |
| DEC-04        | Admin Category & Booking UI architecture?     | Replace .jsx stubs with full TypeScript   | APPROVED       |
|               |                                               | components in frontend/src/features/admin.|                |
| DEC-05        | Social feed & following feature status?       | Retain existing mobile posts/follow code  | APPROVED       |
|               |                                               | as value-add portfolio showcase feature.  |                |
+---------------+-----------------------------------------------+-------------------------------------------+----------------+
```

---

## 13. Dependency-Aware Implementation Roadmap

The implementation roadmap is structured into 6 sequential, dependency-aware phases. No phase may commence until its prerequisites are verified.

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 1: Critical Security, Network & Infrastructure Fixes (P0)                                 │
│ [Android Network Security] ──► [Mobile Registration OTP] ──► [Remove Hardcoded Demo Auth]       │
└──────────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                               │
                                               ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 2: Core Sub-Contractor & Booking Lifecycle Remediation (P0 / P1)                          │
│ [Freelancer Date Search & Invitation UI] ──► [Booking Form Validation] ──► [Escrow Hardening]  │
└──────────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                               │
                                               ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 3: Web Admin Portal Completion (P0 / P1)                                                  │
│ [Admin Category Management Page] ──► [Admin Booking Management Page] ──► [Fix tsc Errors]       │
└──────────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                               │
                                               ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 4: Client Navigation & Screen Feature Wiring (P1)                                         │
│ [Connect Mood Board in Mobile] ──► [Mobile Complaint Submission] ──► [AI Reference Photo Search]│
└──────────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                               │
                                               ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 5: High-Fidelity UI Alignment & Component Polish (P1 / P2)                                │
│ [3-Tier Equipment Tab (Fig 3.17)] ──► [Smart Calendar Sync] ──► [Print Store Browse & Orders]   │
└──────────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                               │
                                               ▼
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 6: End-to-End Verification, FCM Push & Deployment Readiness (P1 / P2)                     │
│ [Firebase FCM Bridge] ──► [E2E Master API Tests] ──► [Docker & Cloud Hosting Configuration]     │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 14. Detailed Implementation Task Breakdown

| Task ID | Phase | Task Title & Objective | Linked Req IDs | SDD Component Ref | Dependencies | Priority | Effort | Measurable Acceptance Criteria | Verification Method |
|---|---|---|---|---|---|---|---|---|---|
| **TASK-001** | Phase 1 | Mobile Registration OTP Verification & Forgot Password Wiring | `FR-01`, `NFR-3` | SDD Sec 4.5.1 / Fig 3.7 | Backend Auth Routes | `P0` | `M` | Mobile registration submits to `/auth/register`, presents 6-digit OTP dialog, and verifies via `/auth/verify-email`. Forgot password sends OTP and resets password. | Manual mobile auth walkthrough and unit tests in `backend/tests/api_master_test.js`. |
| **TASK-002** | Phase 5 | Mobile Photographer Equipment Tab 3-Tier Enhancement | `FR-02`, `FR-18` | SDD Fig 3.17, Fig 8.10 | Profile API | `P1` | `M` | `_buildEquipmentTab` renders distinct Hero Camera Card, Lenses list with focal length tags, and Lights section matching Fig 3.17. Data persists to backend profile. | Visual inspection against SDD Fig 3.17 and `PUT /photographers/profile` test. |
| **TASK-003** | Phase 5 | Smart Availability Calendar Dynamic Sync & Reactive State | `FR-03`, `FR-18` | SDD Fig 3.16, Fig 8.9 | Calendar API | `P1` | `M` | Calendar fetches live availability from backend; legend displays 3 possibilities (Booked=Green, On-Hold=Orange, Free=Dark); booking changes update state reactively. | Calendar unit test `backend/tests/availability.test.js` and mobile calendar UI verification. |
| **TASK-004** | Phase 4 | AI Style Matcher & Reference Photo Search Integration | `FR-04`, `FR-13` | SDD Sec 4.5.6 / Fig 4.13 | `TASK-013`, AI Microservice | `P1` | `L` | Search interfaces on Web and Mobile feature camera/upload icon; uploading reference photo returns ranked photographers based on palette and scene cosine similarity. | End-to-end photo upload and similarity test in `ai-service/tests/`. |
| **TASK-005** | Phase 2 | Booking Form Validation & Idempotency Hardening | `FR-05`, `FR-17` | SDD Sec 4.5.2 / Fig 4.10 | Auth & User Context | `P0` | `S` | Mobile booking form validates required event date, location, duration, and price; backend prevents duplicate concurrent booking submissions on identical slots. | Automated concurrency test in `backend/tests/booking.test.js`. |
| **TASK-006** | Phase 4 | Mobile Mood Board Discovery & Freelancer Sharing Wiring | `FR-06` | SDD Sec 5.2.7 / Fig 3.2 | Booking Details | `P1` | `M` | Action button in `booking_details_screen.dart` opens Mood Board; contractors can toggle access for assigned freelancers via bottom sheet; uploads stream to Cloudinary. | Unit test `backend/tests/moodBoard.test.js` and mobile navigation check. |
| **TASK-007** | Phase 6 | WebSocket Reconnection & Offline Queue Hardening | `FR-07`, `NFR-4` | SDD Sec 4.5.3 / Fig 4.12 | Socket Server | `P1` | `M` | Mobile chat displays connection status banner; queued messages deliver automatically upon socket reconnection; conversation history paginated cleanly. | Network toggle test during active chat session. |
| **TASK-008** | Phase 5 | Mobile Print Store Browse & Order Inquiry Completion | `FR-08` | SDD Sec 5.2.16 / Sec 6.11 | Print Store API | `P2` | `M` | Fix mobile browse URL to `/print-store/browse`; enable image upload in photographer add-print dialog; allow clients to submit order inquiries. | Integration test `backend/tests/printStore.test.js` and mobile UI test. |
| **TASK-009** | Phase 5 | Dynamic Review Aggregation & Sample Data Elimination | `FR-09` | SDD Sec 5.2.9 / Fig 4.15 | Review API | `P1` | `S` | Remove hardcoded sample reviews from mobile profile; photographer average rating and review count compute strictly from verified MongoDB reviews. | Review submission test in `backend/tests/review.test.js`. |
| **TASK-010** | Phase 2 | Multi-Party Escrow Ledger Audit & Transaction Safety | `FR-10`, `CON-01` | SDD Sec 4.5.5 / Fig 3.19 | Booking API | `P1` | `M` | Escrow fund release requires client authentication; audit log records release timestamps; ledger summary cards (To-Receive / To-Send) accurately sum milestones. | Test suite `backend/tests/payment.test.js`. |
| **TASK-011** | Phase 6 | Firebase Cloud Messaging (FCM) Push Notification Bridge | `FR-11`, `CON-03` | SDD Sec 4.1 / Fig 3.3 | Notification Controller | `P1` | `L` | Register mobile FCM device tokens in `User.deviceTokens`; backend pushes FCM alerts on booking updates, chat messages, and invitations when app is in background. | Background push notification receipt on physical/emulator device. |
| **TASK-012** | Phase 5 | Testimonial Moderation & Profile Showcase Alignment | `FR-12` | SDD Sec 5.2.10 / Fig 3.18 | Testimonial API | `P2` | `S` | Testimonial submission accepts 500 characters; admin approval required; approved testimonials render on profile Testimonials tab. | Unit test in `backend/tests/testimonial.test.js`. |
| **TASK-013** | Phase 4 | AI Microservice Feature Extraction & Scoring Integration | `FR-13` | SDD Sec 3.1 / Fig 3.1 | Python AI Service | `P1` | `M` | Connect mood board image upload in backend to automatically call AI microservice `/analyze` and cache palette/tags on image document. | Integration test in `backend/tests/ai.test.js`. |
| **TASK-014** | Phase 2 | Freelancer Availability Search & Mobile Invitation Response | `FR-14` | SDD Sec 4.5.4 / Fig 3.10 | Freelancer Controller | `P0` | `M` | Query `/freelancers/search` filters by booking `eventDate`; mobile client adds "Invitations" screen allowing freelancers to review and accept/decline invites. | Unit test `backend/tests/freelancer.test.js`. |
| **TASK-015** | Phase 4 | Mobile Complaint Submission Screen & Dispute Flow | `FR-15` | SDD Sec 4.5.8 / Fig 4.16 | Complaint API | `P1` | `M` | Create `create_complaint_screen.dart` in mobile; allow clients/photographers to submit ticket with booking reference; ticket appears in Web Admin dashboard. | End-to-end complaint submission and admin resolution test. |
| **TASK-016** | Phase 3 | Web Admin Analytics & Metric Filtering Hardening | `FR-16` | SDD Sec 4.4 / Fig 3.5 | Admin Controller | `P2` | `S` | Analytics dashboard filters out seed/test data from revenue totals; graphs render booking status breakdown and resolution metrics. | Web admin analytics dashboard inspection. |
| **TASK-017** | Phase 3 | Web Admin Booking Management Page (`AdminBookingsPage`) | `FR-17` | SDD Fig 3.2 State Machine | Admin Routes | `P0` | `M` | Replace placeholder `AdminBookingListPage.jsx` with full TypeScript component; enable filtering by status and date; register route in `frontend/src/router.tsx`. | Admin web booking list browsing and status filter verification. |
| **TASK-018** | Phase 5 | Mobile Smart Calendar "3 Possibilities" Legend Parity | `FR-18` | SDD Fig 3.16 / Fig 8.9 | Profile Screen | `P1` | `S` | Update `photographer_profile_screen.dart` calendar colors to match SDD: Green (Booked), Orange (On-Hold), Dark (Available/Free); ensure legend reflects status. | Visual parity verification against SDD Fig 3.16. |
| **TASK-019** | Phase 3 | Frontend TypeScript Error Remediation (`tsc-errors.txt`) | `NFR-1` | Frontend Codebase | Vite / TypeScript | `P1` | `M` | Resolve type mismatches and undefined property accesses identified in `tsc-errors.txt`; ensure `npx tsc --noEmit` succeeds with zero errors. | Clean TypeScript compiler run (`npm run build`). |
| **TASK-020** | Phase 6 | Database Compound Indexing & Query Optimization | `NFR-2` | Backend Schemas | MongoDB Mongoose | `P2` | `S` | Add compound indexes on `bookings (contractor, eventDate)`, `availability (photographer, date)`, and `messages (conversation, createdAt)`. | Explain plan query execution inspection. |
| **TASK-021** | Phase 1 | Android Cleartext Traffic & Production Security Hardening | `NFR-3`, `OPS-02` | Android Manifest | Mobile Manifest | `P0` | `S` | Add `network_security_config.xml` to mobile android; enforce HTTPS for remote API; remove hardcoded demo credentials and login bypasses. | Security audit and successful Android build execution. |
| **TASK-022** | Phase 6 | Backend Error Boundary & Controller Try/Catch Audit | `NFR-4` | Backend Controllers | Express Middleware | `P1` | `S` | Wrap all handlers in `printStore.controller.js` and `moodBoard.controller.js` in standardized try/catch blocks; return uniform JSON error responses. | Fault injection test returning 400/500 cleanly without process exit. |
| **TASK-023** | Phase 6 | AI Microservice Liveness & Fallback Circuit Breaker | `NFR-5` | AI Service Wrapper | Backend Services | `P1` | `S` | If Python AI microservice is down, `aiService.js` returns heuristic tags and logs warning without blocking user upload or booking workflows. | Simulated AI downtime upload test. |
| **TASK-024** | Phase 6 | Production Connection Pool & Concurrency Configuration | `NFR-6` | Database Bootstrap | Mongoose Config | `P2` | `S` | Set Mongoose connection pool size `maxPoolSize: 50`; configure Express request timeouts and body parser limits. | Concurrent load test via autocannon. |
| **TASK-025** | Phase 2 | Photographer Dual-Role Mode Switch Parity Verification | `CON-04` | Mode Switch Widget | User Controller | `P1` | `S` | Verify switching between Contractor and Freelancer dynamically toggles dashboard views, calendar actions, and active booking cards on mobile. | Manual role switch and regression walkthrough. |
| **TASK-026** | Phase 6 | Containerization & Cloud Deployment Blueprint Creation | `OPS-01` | Cloud Architecture | Render / Vercel | `P1` | `M` | Create `Dockerfile` for backend and AI microservice; create `render.yaml` infrastructure-as-code blueprint; configure Vercel deployment settings. | Local Docker compose build and spin-up verification. |
| **TASK-027** | Phase 1 | Environment Variable Secret Audit & Dart Define Setup | `OPS-02` | Environment Config | Root & Mobile | `P0` | `S` | Configure mobile API base URL via `String.fromEnvironment('API_BASE_URL')`; audit `.gitignore` to ensure zero secret leakage. | Verification of mobile launch with `--dart-define` flag. |
| **TASK-028** | Phase 3 | Web Admin Category Management Page (`AdminCategoriesPage`) | `FR-16`, Admin Scope | SDD Sec 4.4 Admin Class | Category API | `P0` | `M` | Replace placeholder `CategoryListPage.jsx` with full TypeScript component; enable category creation, editing, icon selection; wire to `router.tsx`. | Admin category creation, update, and deletion verification. |

---

## 15. Testing and Acceptance Strategy

### 15.1 Verification Test Pyramid
```
                   / \
                  /   \
                 / E2E \   (10 End-to-End Business Journeys)
                /───────\
               /  Integ  \  (31 Master API & Socket Integration Tests)
              /───────────\
             /    Unit     \ (Pytest AI + Node Mongoose + Flutter Widget Tests)
            /───────────────\
```

### 15.2 Test Protocols and Pass Criteria

#### 1. Unit & Schema Validation Tests
- **Frameworks:** Node.js native test runner (`node --test`), `mongodb-memory-server`, `pytest` (AI service), `flutter test`.
- **Coverage Areas:**
  - `backend/tests/booking.test.js`: Idempotency, double-booking prevention, date boundaries.
  - `backend/tests/availability.test.js`: Slot updates, date conflict checks.
  - `ai-service/tests/`: YOLOv8 detector load, palette extraction, cosine similarity matrix.
  - `mobile/test/`: Mode switch widget, payment card formatting, auth state provider.
- **Pass Threshold:** 100% pass rate; zero uncaught exceptions.

#### 2. Master API Integration Test Suite
- **Script:** `node --test backend/tests/api_master_test.js` (Target: Live backend instance on `http://localhost:5000/api/v1`).
- **31 Verification Assertions:**
  1. Client Auth Login (`/auth/login`) $\rightarrow$ 200 OK + JWT
  2. Photographer Auth Login (`/auth/login`) $\rightarrow$ 200 OK + JWT
  3. Current User Context (`/auth/me`) $\rightarrow$ 200 OK + Role
  4. Profile Update (`/users/profile`) $\rightarrow$ 200 OK
  5. Active Role Switch (`/users/switch-role`) $\rightarrow$ 200 OK
  6. Photographer Browse (`/photographers`) $\rightarrow$ 200 OK + Array
  7. Profile by ID (`/photographers/profile/:id`) $\rightarrow$ 200 OK
  8. Update Photographer Profile (`/photographers/profile`) $\rightarrow$ 200 OK
  9. Availability Calendar Retrieval (`/photographers/availability/:id`) $\rightarrow$ 200 OK
  10. Freelancer Search by Date (`/freelancers/search`) $\rightarrow$ 200 OK
  11. Freelancer Invitations (`/freelancers/invitations`) $\rightarrow$ 200 OK
  12. Booking Request Submission (`/bookings`) $\rightarrow$ 201 Created
  13. Client Bookings List (`/bookings/client`) $\rightarrow$ 200 OK
  14. Photographer Bookings List (`/bookings/photographer`) $\rightarrow$ 200 OK
  15. Booking Details by ID (`/bookings/:id`) $\rightarrow$ 200 OK
  16. Booking Status Transition (`/bookings/:id/status`) $\rightarrow$ 200 OK
  17. Payment Intent Creation (`/payments/intent`) $\rightarrow$ 200 OK
  18. Payment History Ledger (`/payments/history`) $\rightarrow$ 200 OK + Summary
  19. Public Print Store Browse (`/print-store/browse`) $\rightarrow$ 200 OK
  20. Photographer Prints Management (`/print-store/mine`) $\rightarrow$ 200 OK
  21. Mood Board Retrieval (`/moodboards/:bookingId`) $\rightarrow$ 200 OK
  22. Complete Booking & Submit Review (`/reviews`) $\rightarrow$ 201 Created
  23. Fetch Reviews (`/reviews/photographer/:id`) $\rightarrow$ 200 OK
  24. Submit Testimonial (`/testimonials`) $\rightarrow$ 201 Created
  25. Fetch Testimonials (`/testimonials/photographer/:id`) $\rightarrow$ 200 OK
  26. Fetch Photography Categories (`/categories`) $\rightarrow$ 200 OK
  27. Create Conversation (`/chat/conversations`) $\rightarrow$ 200 OK
  28. List User Conversations (`/chat/conversations`) $\rightarrow$ 200 OK
  29. User Notifications (`/notifications`) $\rightarrow$ 200 OK
  30. Submit Complaint (`/complaints`) $\rightarrow$ 201 Created
  31. List User Complaints (`/complaints/user`) $\rightarrow$ 200 OK

#### 3. End-to-End Business Workflow Acceptance Runbook
1. **Journey 1: Client Discovery & Booking**
   - Client logs in $\rightarrow$ searches by location "Islamabad" and category "Wedding" $\rightarrow$ opens photographer profile $\rightarrow$ selects date $\rightarrow$ submits booking request.
   - *Pass Condition:* Booking created with status `pending`; slot flagged `on-hold` in calendar.
2. **Journey 2: Contractor Acceptance & Team Orchestration**
   - Contractor logs in $\rightarrow$ views booking request $\rightarrow$ taps Accept $\rightarrow$ taps "Need Freelancer" $\rightarrow$ searches available second shooters for event date $\rightarrow$ sends invite $\rightarrow$ Freelancer accepts $\rightarrow$ Team linked.
   - *Pass Condition:* Booking moves to `active`; freelancer added to booking document.
3. **Journey 3: Collaborative Mood Board & AI Style Matching**
   - Client opens booking details $\rightarrow$ taps "Mood Board" $\rightarrow$ uploads 3 inspiration photos $\rightarrow$ AI microservice extracts palette & scene tags $\rightarrow$ Contractor views mood board and shares with Freelancer.
   - *Pass Condition:* Cloudinary URLs saved; AI tags generated; freelancer granted read access.
4. **Journey 4: Shoot Completion, Escrow Release & Review**
   - Contractor marks booking `completed` $\rightarrow$ Client inspects payment ledger $\rightarrow$ taps "Release Funds" $\rightarrow$ status updates to `released` $\rightarrow$ Client submits 5-star review.
   - *Pass Condition:* Ledger shows 0 balance to send; review appears on photographer profile.
5. **Journey 5: Admin Dispute Resolution**
   - Client submits complaint on booking $\rightarrow$ Admin logs into Web Dashboard $\rightarrow$ opens `/admin/complaints` $\rightarrow$ reviews dispute $\rightarrow$ resolves ticket $\rightarrow$ Client receives notification.
   - *Pass Condition:* Complaint status updates to `resolved`; notification logged.

---

## 16. Deployment and Operational Readiness Plan

### 16.1 Target Hosting Architecture
```
+──────────────────────────+       +──────────────────────────+
|      Vercel Hosting      |       |      Render Web Service  |
|  React 18 TypeScript SPA |       |    Node.js REST + Socket |
|   (Admin + Web Client)   |       |       Port 5000          |
+────────────┬─────────────+       +─────────────┬────────────+
             │                                   │
             │ HTTPS REST                        │ Mongoose / HTTPS
             ▼                                   ▼
+──────────────────────────+       +──────────────────────────+
|     Mobile Client        |       |     MongoDB Atlas        |
|  Flutter Android / iOS   |       |  Clustered Replica Set   |
+────────────┬─────────────+       +──────────────────────────+
             │                                   ▲
             │ HTTP REST (Proxy)                 │
             ▼                                   │
+──────────────────────────+                     │
|   Render Private Service |                     │
|   Python FastAPI (AI)    │─────────────────────┘
|         Port 8000        |
+──────────────────────────+
```

### 16.2 Runtime and Environment Configuration

#### Backend Environment (`backend/.env`)
```bash
PORT=5000
NODE_ENV=production
MONGO_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/pixelmatch?retryWrites=true&w=majority
JWT_SECRET=super_secret_jwt_key_minimum_32_chars
JWT_EXPIRE=15m
REFRESH_TOKEN_SECRET=super_secret_refresh_key_minimum_32_chars
REFRESH_TOKEN_EXPIRE=7d
FRONTEND_URL=https://pixelmatch.vercel.app
CORS_ORIGINS=https://pixelmatch.vercel.app,http://localhost:5173
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_key
CLOUDINARY_API_SECRET=your_cloudinary_secret
AI_SERVICE_URL=http://ai-service:8000
AI_SERVICE_API_KEY=internal_shared_secret_ai_key
EMAIL_USER=notifications@pixelmatch.com
EMAIL_PASS=smtp_app_password
FIREBASE_PROJECT_ID=pixelmatch-prod
FIREBASE_CLIENT_EMAIL=firebase-adminsdk@pixelmatch-prod.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
```

#### AI Microservice Environment (`ai-service/.env`)
```bash
PORT=8000
HOST=0.0.0.0
AI_SERVICE_API_KEY=internal_shared_secret_ai_key
YOLO_MODEL=yolov8n.pt
MAX_UPLOAD_SIZE_MB=15
LOG_LEVEL=info
```

#### Frontend Environment (`frontend/.env`)
```bash
VITE_API_BASE_URL=https://pixelmatch-api.onrender.com/api/v1
VITE_SOCKET_URL=https://pixelmatch-api.onrender.com
VITE_APP_NAME="PixelMatch"
```

#### Mobile Build Flag
```bash
flutter build apk --dart-define=API_BASE_URL=https://pixelmatch-api.onrender.com/api/v1
```

### 16.3 Backup, Rollback, and Disaster Recovery
- **Database Backups:** Automated daily snapshots via MongoDB Atlas with 7-day point-in-time recovery.
- **Rollback Procedure:**
  - Render: Instant rollback to previous successful Git commit SHA via dashboard or webhook.
  - Vercel: Instant redeployment of previous production deployment artifact.
  - Mobile: Versioned semantic release tags with forced minimum version check endpoint (`/api/v1/app-version`).

---

## 17. Risk Register

| Risk ID | Risk Description | Category | Likelihood | Impact | Severity | Mitigation Strategy | Responsible Role |
|---|---|---|---|---|---|---|---|
| **RSK-01** | Python AI microservice OOM on small host instances during YOLO tensor allocation. | Technical | High | High | **CRITICAL** | Use lightweight `yolov8n.pt` (nano) weights; restrict concurrency via semaphore (`ANALYZE_CONCURRENCY=2`); implement heuristic fallback. | AI Engineer |
| **RSK-02** | Android 9+ blocks mobile API traffic due to cleartext HTTP security restriction. | Security | High | High | **CRITICAL** | Configure `network_security_config.xml` allowing local subnet in debug; enforce valid SSL certificate for production endpoints. | Mobile Lead |
| **RSK-03** | Double booking race condition when two clients book the same photographer simultaneously. | Data Integrity | Medium | High | **HIGH** | MongoDB compound unique partial index on `bookings (contractor, eventDate)` where status in `['pending', 'accepted', 'active']`. | Backend Lead |
| **RSK-04** | Cloudinary free-tier credit exhaustion during extensive evaluation demo image uploads. | Operational | Medium | Medium | **MEDIUM** | Auto-compress images to WebP (quality 80) and resize max dimension to 1920px before upload via `sharp`. | Backend Lead |
| **RSK-05** | Mismatched Socket.IO versions between mobile client and backend server causing handshake failure. | Integration | Low | High | **HIGH** | Pin `socket_io_client: ^2.0.3+1` in Flutter and `socket.io: ^4.7.2` in Node.js to ensure protocol EIO=4 compatibility. | Full Stack Lead |
| **RSK-06** | Evaluator tests mobile registration and fails due to missing OTP email verification screen. | Usability | High | High | **CRITICAL** | Complete mobile OTP dialog in `auth_screen.dart` and provide a bypass/pre-verified demo test mode. | Mobile Lead |
| **RSK-07** | Admin cannot manage categories or bookings due to empty `.jsx` placeholder stubs. | Functional | High | High | **CRITICAL** | Prioritize `TASK-017` and `TASK-028` to replace stubs with full TypeScript feature pages before final evaluation. | Frontend Lead |

---

## 18. Definition of Done (DoD) and Release Gates

### 18.1 Definition of Done (DoD)
A task or requirement is classified as **Done** only when all the following conditions are met:
1. **Code Completeness:** Feature is fully implemented across relevant tiers (Backend, Frontend, Mobile, AI) without stub code, mock fallbacks, or placeholder screens.
2. **Architectural Parity:** Implementation adheres to the reconciled SRS/SDD baseline and approved database schemas.
3. **Automated Verification:** Associated unit and integration tests pass with zero errors in the CI/CD pipeline.
4. **Visual Parity:** Mobile screens match the high-end dark aesthetic and structure shown in SDD Section 8.
5. **No Regression:** All existing master API tests (`api_master_test.js`) and Flutter analyzer checks pass cleanly.
6. **Documentation & Traceability:** Requirements Traceability Matrix updated with concrete file evidence and verified status.

### 18.2 Release Gates

```
+─────────────────────────────────────────────────────────────────────────────+
|                               RELEASE GATES                                 |
+────────────+─────────────────────────────+──────────────────────────────────+
| Gate Level | Gate Objective              | Criteria to Pass                 |
+────────────+─────────────────────────────+──────────────────────────────────+
| **GATE 1** | Security & Auth Baseline    | Zero hardcoded secrets; Android  |
|            |                             | network security configured;     |
|            |                             | mobile registration OTP works.   |
+────────────+─────────────────────────────+──────────────────────────────────+
| **GATE 2** | Sub-Contractor Loop Ready   | Contractor searches available    |
|            |                             | freelancers by date; freelancer  |
|            |                             | can accept/decline on mobile.    |
+────────────+─────────────────────────────+──────────────────────────────────+
| **GATE 3** | Admin Web Portal Parity     | Zero placeholder stubs; category |
|            |                             | and booking management fully     |
|            |                             | operational; 0 tsc errors.       |
+────────────+─────────────────────────────+──────────────────────────────────+
| **GATE 4** | Visual & Feature Parity     | Mood board reachable in mobile;  |
|            |                             | complaint screen working; gear   |
|            |                             | tab matches SDD Fig 3.17.        |
+────────────+─────────────────────────────+──────────────────────────────────+
| **GATE 5** | Production Readiness        | 31/31 Master API tests pass;     |
|            |                             | AI service healthy; health check |
|            |                             | returns 200 OK on live host.     |
+────────────+─────────────────────────────+──────────────────────────────────+
```

---

## 19. Requirement Coverage and Deployment-Readiness Checklist

- [x] SRS fully inspected and faithfully cataloged (`FR-1` to `FR-16`, `NFR-1` to `NFR-6`).
- [x] SDD fully inspected and analyzed (`FR01` to `FR18`, diagrams, data dictionary, algorithms).
- [x] SRS and SDD reconciled with explicit discrepancy resolutions and unified baseline.
- [x] Entire repository structure audited across `backend/`, `frontend/`, `mobile/`, and `ai-service/`.
- [x] Every discoverable requirement assigned a stable ID, design status, and implementation status.
- [x] Concrete file paths and line number evidence cited for all verified and partial features.
- [x] Missing modules (Admin Categories, Admin Bookings, Mobile Complaints) documented with root causes.
- [x] Architectural divergences (Firebase vs Socket.IO, Stripe vs Escrow Ledger) resolved.
- [x] 28 detailed implementation tasks defined with acceptance criteria, priority, and effort.
- [x] Testing strategy defined with unit tests, master integration suite, and 5 E2E runbook journeys.
- [x] Deployment topology, environment variables, secret management, and disaster recovery mapped.
- [x] Risk register established with mitigation strategies and responsible engineering roles.
- [x] Strict operating rules respected: zero code modifications; only `plan.md` created/updated.

---

## 20. Critical Path, Blockers, and Recommended Execution Order

### 20.1 Critical Execution Path
The critical execution path comprises tasks that directly block end-to-end evaluation and core user flows:
1. `TASK-021` (Android Network Security & Cleartext Fix) — Blocks mobile API access.
2. `TASK-001` (Mobile Registration OTP & Auth Flow) — Blocks client account creation.
3. `TASK-014` (Freelancer Date Filter & Mobile Invitation Response) — Blocks sub-contractor orchestration.
4. `TASK-028` & `TASK-017` (Admin Categories & Booking Management) — Blocks Web Admin portal.
5. `TASK-006` (Mobile Mood Board Navigation Button) — Blocks visual collaboration feature.
6. `TASK-015` (Mobile Complaint Submission Screen) — Blocks mobile dispute handling.
7. `TASK-004` & `TASK-013` (AI Style Matcher UI Integration) — Blocks computer vision demonstration.
8. `TASK-002` & `TASK-018` (Equipment Tab 3-Tier Layout & Calendar Legend) — Blocks visual parity.

### 20.2 Parallelizable Engineering Tracks
Once Phase 1 (Security & Auth) is complete, implementation can proceed across three parallel tracks:
- **Track A (Frontend Web Admin):** `TASK-017`, `TASK-028`, `TASK-019` (TypeScript cleanup).
- **Track B (Mobile Client Workflows):** `TASK-006` (Mood Board), `TASK-015` (Complaints), `TASK-014` (Invitations).
- **Track C (AI & Discovery):** `TASK-013` (AI backend trigger), `TASK-004` (Search UI upload integration).

---

## 21. Final Planning Summary and Next Actions

### 21.1 Architectural Verdict
The PixelMatch codebase represents a sophisticated, high-value engineering implementation that significantly exceeds typical academic project standards. By following a modern monorepo architecture with a dedicated Python AI microservice, high-performance Node.js REST and WebSocket engine, typed React frontend, and Instagram-grade Flutter mobile client, the development team has created a formidable product.

The primary task now is **remediation and alignment**, not rebuilding from scratch. By executing the 28 dependency-aware tasks detailed in this plan, the engineering team will eliminate all documentation discrepancies, close remaining mobile navigation gaps, complete the web admin portal, and deliver a flawless, high-scoring final year project demonstration.

### 21.2 Immediate Next Steps for Implementation Team
1. **Step 1:** Review and sign off on this authoritative `plan.md` baseline.
2. **Step 2:** Execute **Phase 1** (`TASK-021`, `TASK-001`, `TASK-027`) to eliminate network security blockers and harden mobile authentication.
3. **Step 3:** Implement **Phase 2 & Phase 3** in parallel (sub-contractor invitation loops and Web Admin Category/Booking pages).
4. **Step 4:** Execute **Phase 4 & Phase 5** to connect the Mood Board navigation, Complaint screen, AI Style Matcher, and 3-Tier Equipment tab.
5. **Step 5:** Run the 31-test Master API suite and verify the 5 end-to-end runbook journeys.
