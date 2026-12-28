# PixelMatch System Architecture

**Document Version:** 2.0  
**Status:** Approved & Implemented  
**Date:** October 2026  

---

## 1. High-Level Product Architecture & Platform Split

The PixelMatch platform connects clients (End Users), contractor photographers, gig freelancers, and platform administrators. It is organized into two distinct client applications connecting to a shared authoritative backend and AI microservice:

```
+-------------------------------------------------------+      +-------------------------------------------------------+
|                 WEB APPLICATION                       |      |                 MOBILE APPLICATION                    |
|                 (Admin ONLY)                          |      |       (Clients, Contractors, Freelancers)             |
|                                                       |      |                                                       |
|  - React 18 + Vite + TypeScript                       |      |  - Flutter 3.x (Null-safe Dart)                       |
|  - Platform Stats & Analytics                         |      |  - Search & Discovery, Portfolios                     |
|  - User Management & Suspensions                      |      |  - Booking Request, Acceptance, Team Invites          |
|  - Photographer Verification Review                   |      |  - Real-time Dual-channel Chat (CLIENT & TEAM)        |
|  - Categories & Booking Oversight                     |      |  - Escrow Payment & Direct Transfers                  |
|  - Complaints Resolution & Moderation                 |      |  - Mood Boards & Print Store Ordering                 |
+---------------------------+---------------------------+      +---------------------------+---------------------------+
                            |                                                              |
                 HTTPS / REST / WSS                                             HTTPS / REST / WSS
                            |                                                              |
                            v                                                              v
+----------------------------------------------------------------------------------------------------------------------+
|                                              SHARED BACKEND (NODE / EXPRESS)                                         |
|                                                                                                                      |
|  - Centralized Authentication & RBAC (Admin, Client, Photographer: Contractor / Freelancer)                          |
|  - Core Domain Controllers: Bookings, Availability, Users, Payments, Testimonials, Moodboards, Prints, Complaints   |
|  - Real-Time Duplex Gateway: Socket.IO (Monotonic sequence counters, room eviction, token auth)                      |
|  - Storage Abstraction: Cloudinary (Portfolio, Mood Board, Print assets)                                             |
|  - Service Orchestration: AI style-matching proxy with circuit-breaker                                              |
+------------------------------------+-----------------------------------------------------+---------------------------+
                                     |                                                     |
                          Mongoose Driver (Port 27017)                               HTTP / REST (Port 8000)
                                     |                                                     |
                                     v                                                     v
          +--------------------------------------+                      +--------------------------------------+
          |           MONGODB DATABASE           |                      |          AI MICROSERVICE             |
          |                                      |                      |                                      |
          |  - Users, PhotographerProfiles       |                      |  - Python FastAPI                    |
          |  - Bookings, AvailabilityCalendars   |                      |  - PyTorch / CLIP Model              |
          |  - Payments (Escrow Ledger)          |                      |  - Palette & Style Extraction        |
          |  - Channels, Messages (Sequenced)    |                      |  - Semantic Similarity Scoring       |
          |  - MoodBoards, Prints, Complaints    |                      +--------------------------------------+
          +--------------------------------------+
```

---

## 2. Platform Split & Security Boundaries

### A. Web Application: Platform Administrators Only
- **Target Audience:** Authorized platform operations and support personnel.
- **Allowed Roles:** Strictly `admin`.
- **Enforcement Mechanisms:**
  - **Server-Side API Guard:** `isAdmin` middleware on all administrative endpoints rejects non-admin JWTs with HTTP 403 Forbidden.
  - **Client-Side Gate:** `LoginPage.tsx` validates authenticated user role post-login. Non-admin logins clear storage and display an access restriction alert directing users to the mobile app.
  - **Route Guards:** `AdminRoute` wrappers in `router.tsx` block deep-linking to dashboard features.
  - **End-User Isolation:** End-user dashboards (`/client/*`, `/photographer/*`) are not permitted for normal web accounts.

### B. Mobile Application: Clients and Freelancers
- **Target Audience:** End users (clients seeking photographers), studio contractor photographers, and field gig freelancers.
- **Allowed Roles:** `client`, `photographer` (with active roles `contractor` or `freelancer`).
- **Enforcement Mechanisms:**
  - Administrative routes are strictly unmapped in mobile navigation.
  - Mobile authentication requests standard end-user access.
  - Backend endpoints reject client/freelancer tokens attempting administrative mutation.

### C. Shared Backend: Single Source of Truth
- Unified MongoDB database preserving all entities.
- Shared authentication (`/api/v1/auth/*`) validating credentials with bcrypt hashing (salt rounds 10) and JWT HMAC-SHA256 tokens.
- Symmetrical business rule execution across both platforms.

---

## 3. Communication Protocols & Ports

| Subsystem | Technology | Port | Primary Protocols |
|:---|:---|:---:|:---|
| Backend API | Express.js / Node.js | 5000 | HTTP/1.1 REST, WebSocket (Socket.IO) |
| Web Dashboard (admin) | React / Vite | 3000 | HTTP/1.1 Web App |
| Mobile App | Flutter / Dart | Native | HTTP REST, Socket.IO Client |
| AI Microservice | FastAPI / Python | 8000 | HTTP REST JSON |
| Database | MongoDB | 27017 | MongoDB Wire Protocol |

---

## 4. Key Design Patterns & Reliability Controls

1. **Optimistic Locking:** Print store edits use Mongoose `optimisticConcurrency: true` and version comparison (`__v`), returning HTTP 409 Conflict upon concurrent modification.
2. **Circuit Breaker:** The backend `ai.service.js` isolates AI microservice outages by entering a 60-second cooldown upon network failure, preventing cascading timeouts to end users.
3. **Monotonic Message Sequencing:** Real-time messaging assigns incrementing sequence numbers per channel in MongoDB, guaranteeing out-of-order socket delivery is reconciled deterministically on mobile.
4. **Escrow Financial State Machine:** Payment intents lock funds in `held_in_escrow`. Payees cannot self-release; funds are only released upon verified booking completion.
