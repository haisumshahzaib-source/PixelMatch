# PixelMatch Deployment-Readiness Plan

## Goal

Make PixelMatch production-ready across the Node/Express API, MongoDB, Socket.IO chat, Flutter mobile app, React admin portal, Stripe, Firebase push notifications, Cloudinary, email, Google OAuth, and AI service.

“100% working” means every approved requirement has a verified implementation, every release-critical flow passes in a production-like environment, and known failures fail closed. It does not mean claiming that untested paths work.

## Release policy

No production deployment until all P0/P1 items are closed and the release gates at the end of this document pass. Existing uncommitted work must be preserved and reviewed; do not mix unrelated changes into the release branch.

## Phase 0 — Freeze the baseline and specification

1. Create a release branch and record the current commit, Node, Flutter, Dart, Python, MongoDB, and package versions.
2. Review `QA/codebase-sdd-audit.md`, `QA/requirements-traceability-matrix.md`, `QA/spec-conflicts.md`, and the PDF SDD with the project owner.
3. Decide and record one authoritative architecture:
   - Flutter: client, contractor, and freelancer application.
   - React: admin portal, or formally restore supported non-admin web flows.
   - MongoDB: system of record.
   - JWT/Google OAuth: authentication authority.
   - Socket.IO: real-time chat and in-app events.
   - FastAPI: AI service.
4. Publish an updated SDD/ADR covering the actual stack, role model, payment mode, notification model, booking states, and deployment topology.
5. Convert every SDD requirement into a traceability row with: requirement ID, source section, implementation files, test, owner, and acceptance evidence.

Deliverable: approved specification and a clean release baseline.

## Phase 1 — Make verification deterministic

Files: `backend/package.json`, `backend/tests/`, `frontend/package.json`, `mobile/`, `ai-service/tests/`.

1. Add standard scripts:
   - backend: `test`, `test:unit`, `test:integration`, `test:security`, `test:smoke`;
   - frontend: `type-check`, `lint`, `build`;
   - mobile: analyze, unit/widget tests, release build checks;
   - AI: pytest and service smoke test.
2. Ensure every test has guaranteed teardown for HTTP servers, Socket.IO clients, MongoDB connections, timers, and temporary files.
3. Remove standalone test runners that can exit successfully after setup failure; all setup failures and timeouts must return nonzero.
4. Use a dedicated test MongoDB database or MongoDB Memory Server with a documented offline fallback. Never run destructive test cleanup against a developer or production database.
5. Add CI with pinned tool versions, dependency caching, test logs, coverage, and an overall timeout.
6. Re-run the complete suite and record exact output. Any timeout is a failure until diagnosed.

Exit gate: all test commands complete within defined limits and return reliable exit codes.

## Phase 2 — Correct booking and state integrity

Files: `backend/controllers/booking.controller.js`, `backend/models/Booking.js`, availability models/controllers, booking client screens.

1. Define the canonical booking state machine and allowed transitions, including pending, hold expiry, accepted/confirmed, freelancer/team states, in-progress, media delivery, review, completed/settled, cancelled, and refunded—or formally remove unsupported SDD states.
2. Normalize event date, start time, end time, timezone, and duration.
3. Replace the current read-then-write conflict check with an atomic transaction/conditional update.
4. Add database indexes/constraints for the canonical bookable slot and verify them against concurrent requests.
5. Make hold creation, expiration, acceptance, cancellation, refund, and calendar updates idempotent.
6. Add tests for:
   - two concurrent acceptance requests;
   - overlapping durations, not only equal start times;
   - timezone/day-boundary behavior;
   - expired holds;
   - retrying every mutating request;
   - calendar rollback after cancellation/refund.

Exit gate: concurrency tests prove that at most one valid booking occupies a slot.

## Phase 3 — Secure authentication and authorization

Files: `backend/controllers/auth.controller.js`, `backend/middleware/auth.middleware.js`, `backend/routes/auth.routes.js`, `backend/models/User.js`, frontend/mobile session clients.

1. Remove access and refresh tokens from Google OAuth query-string redirects. Use a one-time authorization code or secure HttpOnly cookies.
2. Separate access-token and refresh-token secrets, algorithms, issuer, audience, and expiry validation.
3. Enforce refresh-token rotation and revoke the previous token on every successful refresh.
4. Verify role switching server-side, including contractor/freelancer permissions and active-mode changes.
5. Add authorization tests for every resource owner, unrelated user, inactive user, suspended user, and admin-only route.
6. Validate redirect allowlists and reject production localhost URLs.
7. Review password reset/OTP rate limits, expiry, single-use behavior, anti-enumeration responses, and session revocation after password change.
8. Audit logs must record admin actions without storing passwords, tokens, payment secrets, or unnecessary personal data.

Exit gate: security tests pass and no credential appears in URL, logs, repository, or client bundle.

## Phase 4 — Complete payments safely

Files: `backend/services/stripeService.js`, `backend/controllers/payment.controller.js`, `backend/models/Payment.js`, mobile payment service, webhook routes.

1. Define whether v1 uses Stripe PaymentIntents, record-only payments, or both. Update the SDD and UI accordingly.
2. Make mock payments available only under an explicit test configuration. Production must fail closed if Stripe keys and webhook secret are missing.
3. Verify amount, currency, payer, booking, and metadata server-side; never trust client-supplied totals.
4. Make webhook processing signature-verified, idempotent, replay-safe, and transactionally consistent with booking status.
5. Implement refund, cancellation, release, and failure transitions with an auditable ledger.
6. Never expose Stripe secret keys or persist client secrets in public API responses beyond their intended payment-session use.
7. Run Stripe test-mode smoke tests for create, success webhook, duplicate webhook, failure, refund, and unauthorized release.

Exit gate: a complete payment journey passes using Stripe test mode and no mock path is active in production.

## Phase 5 — Implement real notifications and chat reliability

Files: `mobile/pubspec.yaml`, `mobile/lib/services/fcm_notification_service.dart`, `backend/services/pushNotificationService.js`, `backend/sockets/chat.socket.js`, notification models/controllers.

1. Add Firebase Messaging to mobile and configure Android/iOS Firebase projects.
2. Request notification permission, obtain real FCM tokens, handle token refresh, register after login, and unregister on logout.
3. Add background message handling and notification-tap routing for booking, payment, chat, and complaint events.
4. Keep fake tokens only in test builds behind an explicit feature flag.
5. Validate Socket.IO authentication, room membership, client-message idempotency, sequence ordering, read receipts, reconnect behavior, and authorization after freelancer removal.
6. Add integration tests with two clients and a reconnect/failure scenario.

Exit gate: a real test device receives a push notification and chat messages remain ordered and authorized after reconnect.

## Phase 6 — Complete client and AI production configuration

Files: `mobile/lib/config/api_config.dart`, `frontend/.env.example`, `backend/.env.example`, `render.yaml`, `docker-compose.yml`, `ai-service/main.py`, `backend/services/aiService.js`.

1. Make mobile release builds require an HTTPS `API_BASE_URL`; reject loopback URLs in release mode.
2. Validate frontend API and Socket.IO URLs at build time.
3. Fix Render AI service URL configuration so the Node client receives a complete `https://` URL; add startup validation.
4. Configure AI API-key symmetry and test `/health`, `/analyze`, and `/recommend` through the backend.
5. Set explicit AI timeouts, payload-size limits, rate limits, circuit-breaker behavior, and safe fallback responses.
6. Ensure Cloudinary, email, OAuth, Stripe, Firebase, and MongoDB configuration is documented with production examples that contain no secrets.
7. Verify all upload paths enforce file type, size, image decoding, ownership, and safe storage behavior.

Exit gate: clean production-like configuration starts all services and completes one end-to-end AI, upload, email, OAuth, and API flow.

## Phase 7 — Harden deployment and operations

Files: `docker-compose.yml`, `render.yaml`, Dockerfiles, `backend/server.js`, database configuration, `.gitignore`.

1. Remove hard-coded JWT secrets from Compose and load secrets from the deployment secret store.
2. Bind MongoDB to an internal network, enable authentication where applicable, and disable public database exposure.
3. Add health and readiness probes that distinguish process liveness from database/AI readiness.
4. Configure HTTPS, secure CORS allowlists, Helmet, request size limits, rate limits, structured logs, and error correlation IDs.
5. Add graceful shutdown for HTTP, Socket.IO, MongoDB, and background resources.
6. Configure backups, restore testing, indexes, retention, monitoring, alerting, and log redaction.
7. Add rollback instructions and a documented database migration/compatibility strategy.
8. Run dependency vulnerability scans and remove unused or obsolete packages.

Exit gate: deployment can be recreated from documented configuration, health checks are meaningful, and rollback has been rehearsed.

## Phase 8 — Full acceptance testing

Run these journeys in a production-like staging environment:

1. Register, verify OTP, log in, refresh, log out, reset password, and Google login.
2. Search photographers by category, location, price, rating, equipment, and availability.
3. Create a booking, hold a slot, accept it concurrently from two clients, cancel it, and verify calendar recovery.
4. Pay through Stripe test mode, process duplicate/signed webhooks, refund, and verify ledger/status notifications.
5. Create a mood board, upload portfolio/media, analyze images, and receive ranked AI results.
6. Create a freelancer invitation/team, accept/reject it, verify team-chat permissions, and remove access.
7. Send chat messages from multiple clients, reconnect, mark read, and verify unread counters.
8. Submit reviews, testimonials, complaints, print-store orders, and admin moderation actions.
9. Verify real mobile push notifications, deep links, permissions, offline/error states, and release builds on supported Android/iOS versions.
10. Verify admin web routes, non-admin denial behavior, responsive layouts, accessibility basics, and browser refresh/deep links.

## Final release gates

- Updated SDD/ADR approved and traceability matrix has no unowned requirement.
- No open P0 or P1 defects.
- Backend, frontend, mobile, and AI test suites complete with reliable nonzero failure behavior.
- Frontend type-check, lint, production build, Flutter analyze, mobile tests, release builds, backend tests, security tests, and AI tests pass.
- Concurrent booking, webhook idempotency, auth/RBAC, upload validation, and chat authorization tests pass.
- Staging smoke tests pass against real configured integrations or explicitly approved test-mode equivalents.
- No secrets in tracked files, images, logs, URLs, or client bundles.
- Production configuration uses HTTPS, non-loopback URLs, secret-managed credentials, protected MongoDB, and real FCM.
- Backup restore and rollback are tested.
- Monitoring, incident response, support contacts, and deployment runbook are complete.

## Recommended execution order

1. Phase 0 and Phase 1: specification and reliable test baseline.
2. Phase 2: booking/concurrency correctness.
3. Phase 3 and Phase 4: authentication and payments.
4. Phase 5: real notifications and chat.
5. Phase 6 and Phase 7: integrations, configuration, and operations.
6. Phase 8: staging acceptance and final release decision.
