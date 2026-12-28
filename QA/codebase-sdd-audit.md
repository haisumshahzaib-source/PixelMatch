# PixelMatch Codebase vs SDD Audit

Audit date: 2026-10-18  
Reference: `C:\Users\user\Desktop\MAHAD SDD FINALIZED PRESENTED TODAY fixed definintly.pdf`  
Scope: `backend/`, `frontend/`, `mobile/`, `ai-service/`, deployment files, and the existing QA evidence.

## Executive result

The implementation is a substantial working prototype, but it is not yet safe to describe as fully SDD-conformant or production-ready. The existing QA files report 100% pass/acceptance, while independent checks in this worktree produced a frontend type-check pass but timed out on backend integration tests and Flutter analysis. The findings below are therefore the current audit baseline.

## Verification performed

| Check | Result | Meaning |
|---|---|---|
| `frontend/npm.cmd run type-check` | PASS | TypeScript compiler completed with no reported errors. |
| `backend/node --test tests/health_and_log.test.js tests/security.test.js tests/adminBookings.test.js` | INCONCLUSIVE / TIMEOUT | Did not finish within 60 seconds; no pass claim is made. |
| `backend/node --test tests/*.test.js` | INCONCLUSIVE / TIMEOUT | Full suite did not finish within 120 seconds. |
| `mobile/flutter analyze` | INCONCLUSIVE / TIMEOUT | Did not finish within 60 seconds. |
| SDD extraction | COMPLETE | 47-page PDF reviewed, including data dictionary, algorithms, traceability matrix, and UI requirements. |

## Prioritized findings

### P0 — Do not release until fixed

#### A-01: Double-booking protection is not atomic

Files: `backend/controllers/booking.controller.js` around `updateBookingStatus`, `backend/models/Booking.js` lines 144–145.

The controller performs a read (`Booking.find`) and then updates the booking. Two concurrent requests can both observe no conflict and both become accepted. The existing non-unique index on `{ contractor, eventDate, status }` does not enforce the business rule and also ignores time overlap/duration.

Required fix: model the canonical slot (or normalized start/end interval), add a database-enforced uniqueness strategy for bookable slots, and perform acceptance in a transaction/atomic conditional update. Add a concurrent test that starts two acceptance requests at the same time and asserts exactly one succeeds.

#### A-02: Push notifications are not implemented on mobile

File: `mobile/lib/services/fcm_notification_service.dart` lines 30–41.

The app creates a string beginning with `fcm_dev_` instead of obtaining an FCM token. The backend then registers that fake value and Firebase Admin cannot deliver an OS push. This does not satisfy the SDD notification requirement or the existing service comments claiming FCM support.

Required fix: add and configure `firebase_core` and `firebase_messaging`, request platform permissions, obtain the real token, handle token refresh, register it after authentication, and add Android/iOS background handlers. Keep simulated tokens behind an explicit test-only flag, never the normal app path.

### P1 — Must fix before production / acceptance

#### A-03: OAuth places access and refresh tokens in the URL

File: `backend/controllers/auth.controller.js` around the Google callback redirect (the redirect includes `?token=...&refreshToken=...`).

Tokens in query parameters can enter browser history, reverse-proxy logs, analytics, screenshots, and referrer data. This violates the security intent of the SDD authentication module.

Required fix: use a one-time, short-lived authorization code stored server-side, exchange it over HTTPS, or set secure HttpOnly/SameSite cookies. Remove tokens from redirect URLs and add a regression test asserting no token is returned in `Location`.

#### A-04: Docker Compose contains reusable JWT secrets

File: `docker-compose.yml` lines 15–16.

The Compose file embeds fixed development JWT and refresh secrets. Anyone with the file can mint tokens for a running deployment if these values are reused or exposed. The file also publishes MongoDB without authentication.

Required fix: read secrets from an untracked `.env`/secret manager, fail startup when production secrets are weak or equal to defaults, and enable MongoDB authentication or bind it to an internal network only.

#### A-05: Render AI service URL is probably malformed for the Node client

Files: `render.yaml` (`AI_SERVICE_URL` uses the service `host` property), `backend/services/aiService.js` around `baseUrl` and `fetch`.

The Node client concatenates the configured value with `/health`, `/analyze`, or `/recommend` and expects a URL with a scheme. A Render host value can be only a hostname, which would make `fetch()` fail in deployment.

Required fix: configure the complete `https://...onrender.com` URL (or use a Render property that includes the scheme), validate `AI_SERVICE_URL` at startup, and add a deployment-config test that rejects a URL without `http://` or `https://`.

#### A-06: Booking state machine is narrower than the SDD state model

Files: `backend/models/Booking.js` lines 89–92 and `backend/controllers/booking.controller.js` status transition logic.

The PDF describes team assessment, freelancer-needed, freelancer-linked, production, media ingestion, rendered-to-client, review, settled, refunded, and related transitions. The model exposes only the compact pending/accepted/confirmed/completed/cancelled family. Mapping these phases into comments or UI labels is not equivalent to persisting and enforcing the SDD lifecycle.

Required fix: either implement the documented states and transition table, or formally revise the SDD/SRS and traceability matrix to the compact lifecycle. Add server-side allowed-transition tests, including refund and post-production states.

### P2 — Required conformance and maintainability work

#### A-07: The implementation and SDD disagree on core architecture without a single approved revision

Files: `README.md`, `frontend/package.json`, `ai-service/main.py`, backend/mobile auth and chat modules.

The PDF describes React/Next.js, Firebase Authentication/Firestore chat, and a Flask/YOLO-oriented AI layer in different sections. The code uses Vite React, Node JWT + Google OAuth, Socket.IO + MongoDB, and FastAPI with heuristic/CLIP components. These are reasonable choices, but the submitted design and the implemented system are not the same architecture.

Required fix: issue SDD v1.1 (or an architecture decision record) that explicitly names Vite/React, JWT, Socket.IO, MongoDB, FastAPI, actual AI models, and the mobile/web role split. Update diagrams, data dictionary, sequence diagrams, traceability IDs, and README together.

#### A-08: Payment acceptance needs a clear real-vs-test boundary

Files: `backend/services/stripeService.js` lines 47–55, `backend/controllers/payment.controller.js` webhook handling.

The service returns mock PaymentIntent data in test mode or when a special mock key is used, while the SDD discusses escrow/payment processing. This is acceptable for tests, but a production configuration mistake can be difficult to detect and the internal MongoDB ledger should not be presented as Stripe escrow.

Required fix: make mock mode explicit (`PAYMENTS_MODE=test`), fail closed in production if Stripe credentials/webhook secret are absent, log the active mode at startup, and document that Stripe PaymentIntents are not legal escrow unless the business/payment provider arrangement supports it.

#### A-09: The test runner is not a reliable acceptance gate in this worktree

Files: `backend/package.json`, `backend/tests/*.test.js`, existing `QA/fix-report.md`.

There is no backend `test` script, many tests are standalone runners, and independent suite commands timed out. Existing QA reports state 100% pass, but the current audit cannot reproduce that claim.

Required fix: add deterministic `npm test` commands with per-suite timeouts, guaranteed teardown, explicit MongoDB dependency checks, CI artifacts, and a nonzero exit on setup or timeout failures. Record exact commit/hash and environment for every acceptance report.

#### A-10: Mobile production defaults are local-only

File: `mobile/lib/config/api_config.dart` lines 21–26.

Without a Dart define, web points to `localhost` and native builds point to `127.0.0.1`. That is appropriate for local development but guarantees a nonfunctional release build unless every build pipeline supplies `API_BASE_URL`.

Required fix: make release builds require a configured HTTPS endpoint, separate debug/profile/release defaults, and add a CI assertion that release configuration is not loopback.

## SDD requirement coverage summary

| SDD area | Audit status | Notes |
|---|---|---|
| Authentication and roles | Partial | Core JWT/RBAC exists; OAuth token transport and architecture documentation need correction. |
| Photographer/profile/search | Implemented, verify further | Frontend type-check passes; search and profile code exists. |
| Availability/booking | Partial | Basic flow exists; concurrency and full state machine are not sufficiently enforced. |
| Payments | Partial | Stripe integration exists, but test/mock boundary and escrow wording need tightening. |
| Chat | Implemented, verify further | Socket.IO and persistence exist; full suite did not complete independently. |
| Portfolio/mood board/AI | Implemented, spec drift | Functional modules exist, but PDF architecture/model claims must be reconciled. |
| Freelancer hiring | Partial | Invitation/team structures exist; documented lifecycle differs from code. |
| Reviews/testimonials/complaints/print store | Implemented, verify further | Routes/models/UI exist; acceptance evidence must be reproducible. |
| Notifications | Partial | In-app/socket paths exist; real FCM delivery is not implemented in mobile. |
| Responsive role-based UI | Partial | Flutter and React code exist; SDD says broader responsive access while project QA now declares web admin-only. This needs an explicit approved decision. |

## Recommended repair order

1. Fix atomic booking acceptance and add the concurrent regression test.
2. Replace fake FCM tokens with real Firebase Messaging integration or explicitly remove “push notifications” from the SDD scope.
3. Remove OAuth tokens from URLs and eliminate hard-coded deployment secrets.
4. Correct Render/AI and release mobile configuration, then run a clean end-to-end deployment smoke test.
5. Publish an updated SDD/traceability matrix that matches the actual architecture and booking states.
6. Convert the existing QA claims into reproducible CI gates and rerun the full suites.

## Audit conclusion

The codebase has broad feature coverage and the frontend currently type-checks, but the evidence does not support a “100% pass” or “fully accepted” conclusion. The most important functional risk is concurrent booking integrity; the most important requirement gap is fake push-token registration; the most important security risks are OAuth token leakage and reusable Compose secrets. Fix those items and reconcile the SDD before final presentation or production deployment.
