# PixelMatch Testing and Verification Strategy

**Document Version:** 2.0  
**Status:** Complete & Active  
**Date:** October 2026  

---

## 1. Test Harness Overview & Commands

The repository contains isolated test suites across all active tiers. All suites are runnable with local disposable resources without touching external production services.

| Layer | Runner / Command | Working Directory | Target / Scope | Baseline Exit Code | Current Status |
|:---|:---|:---:|:---|:---:|:---:|
| **Backend Unit & Regression** | `node --test tests/*.test.js` | `backend/` | 31 test files (Admin bookings, payments, chat, moodboard, prints, search, testimonials, fail-closed tests) | 0 | **31 suites / 100% PASS** |
| **Backend Availability Calendar** | `node --test tests/availability.test.js` | `backend/` | Calendar slot creation, blocking, conflict prevention, working hours | 0 | **23/23 PASS** |
| **Backend Search Verification** | `node tests/verify_req4.js` | `backend/` | Dynamic cities, category/city/price/rating filters | 0 | **8/8 PASS** |
| **Live Backend API Master** | `node tests/api_master_test.js` | `backend/` | Full live HTTP integration against local Express server on port 5000 | 0 | **34/34 PASS** |
| **AI Microservice PyTest** | `python -m pytest tests` | `ai-service/` | CLIP embeddings, style similarity, palette analysis, prompt scoring | 0 | **25/25 PASS** |
| **Flutter Static Analysis** | `flutter analyze` | `mobile/` | Dart static analysis, type soundness, linting rules | 0 | **0 Issues Found** |
| **Flutter Widget & Unit Tests** | `flutter test` | `mobile/` | Chat inbox, message sorting, screen tabs, moodboard permissions, home header | 0 | **17/17 PASS** |
| **Frontend TypeScript Check** | `npx tsc --noEmit` | `frontend/` | Strict TypeScript verification across all admin and shared components | 0 | **0 Errors** |
| **Frontend Production Build** | `npm run build` | `frontend/` | Vite production bundle compilation | 0 | **557 modules built cleanly** |

---

## 2. Regression Testing Suite Index

1. `backend/tests/adminBookings.test.js` — Verifies `GET /admin/bookings` population without strictPopulate errors, ensuring `assignedFreelancers` contract matches frontend expectations.
2. `backend/tests/test_setup_failure_exit.test.js` — Verifies test runner exits with code 1 upon fatal setup or database errors, eliminating false-green test results.
3. `backend/tests/verify_d04_real_mongo.test.js` — Verifies Mongoose projection on `findByIdAndUpdate`, `$unset` on session revocation, `$avg` aggregation on `Review`, and `$elemMatch` availability filter on real MongoDB.
4. `backend/tests/health_and_log.test.js` — Verifies root `GET /health`, `GET /api/v1/health`, `GET /api/health`, and host logging accuracy.
5. `backend/tests/chat.test.js` & `chat_inbox.test.js` — Socket.IO authentication, dual-channel authorization (CLIENT vs TEAM), message sequence monotonicity, and room eviction upon team departure.
6. `backend/tests/printStore.test.js` — Optimistic concurrency conflict detection (`HTTP 409`), pHash perceptual hashing, and role access restrictions.
7. `mobile/test/mood_board_screen_test.dart` — Visual permission checks ensuring contractor share buttons are hidden from clients and freelancers.
8. `backend/tests/phase1_role_separation.test.js` — Verifies rejection of public admin registration with 403, server-side `isAdmin` route protection against client/photographer tokens, and 401 unauthenticated enforcement.
