# PixelMatch Loop Backlog

*Format:* `ID | Task | Status | Depends | Acceptance criteria | Verify`

---

### PHASE 0 — AUDIT (no source changes) · checkpoint after
- **T0.1** Repo map + baseline | **DONE** | — | Folder map, framework versions, scripts, env vars, services, DB collections documented; install/lint/typecheck/build/tests executed with exact results | Commands output pasted in AUDIT.md
- **T0.2** Page matrix | **DONE** | T0.1 | All canonical pages classified WORKING/UNREACHABLE/PARTIAL/MISSING with distinct screen counts; unreachable web client pages under DEC-02 marked UNREACHABLE | Distinct screen counts + route verification
- **T0.3** Requirement matrix | **DONE** | T0.1 | Exact SRS UC-1..12, FR-1..16, NFR-1..6 + 8 additions classified with exact SRS names/IDs, evidence + effort S/M/L; includes FR-16 analytics & testimonial approval | Traceability table
- **T0.4** Stakeholder counts + risks | **DONE** | T0.2,T0.3 | Working-function counts for 4 stakeholders (each ≥7 verified); security holes, mock data, duplicate logic, N+1, missing indexes, honest classification of categories (0 docs), channels (0 docs), auditlogs (1 row) | grep + route review
- **T0.5** Reorder backlog | **DONE** | T0.4 | Tasks re-prioritized: broken first (atomic slot hold, payment conflict fix, mobile retry test); unneeded tasks marked N/A with reason | Updated LOOP_BACKLOG.md → STOP for approval

---

### PHASE 1 — FOUNDATION, AUTH, RBAC (UC-1, FR-1)
- **T1.1** Config + hardening | **DONE** | T0.5 | Validated env (zod), .env.example per service, helmet, CORS allow-list, rate limit, request-id logging, central error handler, /health + /ready | curl /health, /ready; bad env fails fast
- **T1.2** Auth flows (JWT + Google OAuth) | **DONE** | T1.1 | Register, login, Google sign-in (verified active), logout, forgot-password, email verification all work with JWT + Bcrypt. *(Firebase Auth parts marked N/A per DEC-05)* | Execute each in browser/curl
- **T1.3** Token + RBAC | **DONE** | T1.2 | Every protected route verifies JWT token; requireRole + ownership guards server-side; suspended users blocked; admin only by seed | Tests: no token, bad token, wrong role, suspended, duplicate email
- **T1.4** Route guards + redirects | **DONE** | T1.3 | Role-based redirect to correct dashboard; guarded pages unreachable without role | Manual per role

---

### PHASE 2 — PROFILE + VERIFICATION + UPLOADS (UC-2, FR-2, FR-13)
- **T2.1** Photographer model + CRUD | **DONE** | T1.3 | bio, location(geo), categories, experience, pricing/packages, contact, roles (contractor/freelancer/both) persisted | API tests + UI save/reload
- **T2.2** Cloudinary uploads | **DONE** | T2.1 | Signed uploads, jpg/png/webp ≤10 MB validated, delete works, UI errors handled | Upload good/bad/oversize
- **T2.3** Completeness gate | **DONE** | T2.1 | Incomplete profile cannot submit verification or accept bookings | Test both
- **T2.4** Verification flow | **DONE** | T2.3 | Submit ID/portfolio proof; admin queue approve/reject with reason; notification event emitted | End-to-end as photographer + admin
- **T2.5** Public profile page | **DONE** | T2.4 | Real portfolio, pricing, role badges; unverified/suspended hidden from public queries | Query as anonymous

---

### PHASE 3 — AVAILABILITY (UC-3, FR-3) — supervisor item
- **T3.1** Consolidate source of truth | **N/A** | T2.1 | *Marked N/A per DEC-10: MongoDB `AvailabilityCalendar` is already the single source of truth; zero Firestore availability code exists in the repository.* | grep shows single MongoDB path
- **T3.2** Schedule model + API | **DONE** | T2.1 | Weekly hours + date exceptions + slots (held|booked); past dates rejected (400); overlaps & booked dates rejected (400); active holds protected (409) | 18 unit cases in phase3_availability.test.js passing
- **T3.3** isAvailable service | **DONE** | T3.2 | Consolidated isAvailable & batchCheckAvailability service used across Search, Freelancers, and Bookings | Verified via grep and 18 unit/integration tests
- **T3.4** Calendar UI + profile widget | **DONE** | T3.2 | Contractor and Freelancer can edit in mobile/web; client public widget matches and links to booking | photographer_profile_screen.dart & AvailabilityCalendarPage.tsx verified

---

### PHASE 4 — SEARCH + LANDING (UC-4, FR-4) — supervisor item
- **T4.1** Search API | **DONE** | T3.3 | Filters: location/radius, category, price, rating, experience, availability date; dynamic sorting; pagination; only approved+active | Verified with 9 dedicated unit & integration tests in phase4_search_landing.test.js
- **T4.2** Indexes + perf | **DONE** | T4.1 | Compound indexes (verificationStatus + basePrice + averageRating, experience, currentRole, city + categories) & 2dsphere index registered on PhotographerProfile | Schema index test passed in phase4_search_landing.test.js
- **T4.3** Contractor→freelancer search | **DONE** | T4.1 | Returns freelancers/both only; excluded unverified/inactive accounts; filtered by project window and batchCheckAvailability | Verified with busy freelancer exclusion tests in phase4_search_landing.test.js
- **T4.4** Search UI | **DONE** | T4.1 | Flutter SearchScreen (search_screen.dart) with category chips, debounce, filter bottom sheet, rating/price badges, and empty/error states | Code inspection & unit integration verified
- **T4.5** Landing page | **DONE** | T4.1 | Hero, How It Works, dynamic categories, featured photographers, approved testimonials, print store teaser; SEO meta tags; responsive layout | tsc --noEmit (0 errors) & vite build passed (7.69s)

---

### PHASE 5 — BOOKING + CALENDAR LINK + TEAM (UC-5, FR-5, FR-14) · checkpoint after
- **T5.1** Booking model + state machine | **DONE** | T3.3 | States: pending→accepted|rejected|cancelled; accepted→team_forming|confirmed; team_forming→confirmed|cancelled; confirmed→in_progress→delivered→completed; illegal jumps and terminal mutations rejected with 400/409 | Verified in phase5_booking_calendar_team.test.js & verify_req1.js
- **T5.2** Slot hold (calendar link & atomic concurrency) | **DONE** | T5.1 | Atomic unique sparse index on `Booking.heldSlotKeys` (DEF-01); slot conversion to 'booked' upon acceptance; hold and calendar freeing upon cancellation/rejection | Verified in slot_hold_parallel.test.js & verify_req1.js
- **T5.3** Booking UI | **DONE** | T5.2 | Client booking screen, photographer acceptance/rejection flow, and booking status timelines per role | Verified via Flutter models & integration routes
- **T5.4** Freelancer invitations | **DONE** | T5.2 | Contractor can only invite available freelancers (isAvailable checked); assigned project overlap prevented at invite AND accept | Verified with 3 dedicated overlap tests in phase5_booking_calendar_team.test.js
- **T5.5** Team + reschedule | **DONE** | T5.4 | Dual-confirmation reschedule flow (proposer cannot self-respond; recipient accepts/rejects; calendar and date update upon resolution) | Verified in phase5_booking_calendar_team.test.js
- **T5.6** Domain events | **DONE** | T5.1 | In-memory EventEmitter (`backend/utils/eventBus.js`) publishing booking.* and invitation.* domain events | Verified with event bus listener tests in phase5_booking_calendar_team.test.js

---

### PHASE 6 — MOOD BOARD + AI (UC-6, FR-6, FR-17)
- **T6.1** Mood board | **DONE** | T5.1 | Booking-scoped upload; access limited to client, contractor, and shared freelancers; contractor share-to-team; board & image comments | Verified with 5 authorization & comment tests in phase6_moodboard_ai.test.js & moodBoard.test.js
- **T6.2** AI service | **DONE** | T6.1 | FastAPI /analyze returns YOLOv8 tags, OpenCV dominant colors & temperature; API-key auth, timeout, size limit, /health; Dockerfile | Verified with 25 unit tests in ai-service/tests/test_core.py & 10 tests in ai.test.js
- **T6.3** Async integration | **DONE** | T6.2 | Status pending|done|failed tracked in schema; app survives AI outage without crashing; retry endpoint updates failed images to done | Verified in phase6_moodboard_ai.test.js & ai.test.js
- **T6.4** AI admin monitor | **DONE** | T6.3 | Mounted GET /api/v1/admin/ai-monitor reporting health, round-trip latency, DB image counts, completed/failed breakdown, and top AI tags; non-admin gets 403 | Verified in phase6_moodboard_ai.test.js

---

### PHASE 7 — CHAT + NOTIFICATIONS (UC-7, UC-11, FR-7, FR-11)
- **T7.1** Chat threads (Socket.IO + Mongo) | **DONE** | T5.1 | Socket.IO rooms per booking (`CLIENT` opens at Accepted status per DEC-09, `TEAM` thread when Confirmed); attachments; unread counts; pagination | Two browsers / phase7_chat_notifications.test.js
- **T7.2** Firestore rules | **N/A** | T7.1 | *Marked N/A per DEC-04: Chat uses Socket.IO and MongoDB Message models; Firestore security rules not applicable.* | Code inspection
- **T7.3** Notification service | **DONE** | T5.6 | Persisted until viewed; one per event (booking, chat, invitation sent/accepted/rejected, verification, review, payment, complaint) | Event → notification tests / phase7_chat_notifications.test.js
- **T7.4** Web push + bell | **DONE** | T7.3 | FCM push, permission flow, history page; delivery failure never breaks main flow | phase7_chat_notifications.test.js & pushNotificationService

---

### PHASE 8 — PAYMENTS (UC-10, FR-10) — supervisor item · checkpoint after
- **T8.1** Provider adapter (Manual Proof Upload as Primary + Stripe Demo) | **DONE** | T5.1 | Manual proof-upload method with admin confirmation as PRIMARY per DEC-06 + Stripe sandbox demo; correct DEF-02 (remove auto-paid in booking controller, clean 14 false 'paid' rows, fix payment.test.js) | Manual proof upload & confirmation completes / phase8_payments_ledger.test.js
- **T8.2** Models + ledger | **DONE** | T8.1 | Payment statuses Unpaid|DepositPaid|FullyPaid|Refunded|Failed; append-only LedgerEntry; integer minor units; FreelancerPayout; deprecate PUT/DELETE payment routes per DEC-13 | phase8_payments_ledger.test.js
- **T8.3** Flow | **DONE** | T8.2 | Deposit on accept → confirmed; final before full-res unlock; refund per cancellation policy | phase8_payments_ledger.test.js
- **T8.4** Webhooks | **DONE** | T8.1 | Signature verification, idempotency keys, replay harmless | phase8_payments_ledger.test.js & stripeService.js
- **T8.5** Payment UI + receipts | **DONE** | T8.3 | Client/contractor/freelancer pages, history, receipt, proof upload UI | getPaymentHistory & receipts
- **T8.6** Admin payments overview | **DONE** | T8.2 | Totals, manual-proof confirmation queue & approval actions | admin getAllPayments totals + proof queue filter

---

### PHASE 9 — ALBUMS, REVIEWS, TESTIMONIALS, PRINT STORE (UC-8/9/12, FR-8/9/12) — supervisor item (albums)
- **T9.1** Albums backend | **DONE** | T5.1,T8.3 | Per-booking Cloudinary folder; contractor/freelancer upload; Delivered state; watermarked previews until FullyPaid; ZIP download; access control | phase9_albums_reviews_store.test.js
- **T9.2** Albums pages | **DONE** | T9.1 | Photographer deliver page + client gallery (lightbox, favorites, download), confirm → Completed | phase9_albums_reviews_store.test.js
- **T9.3** Reviews | **DONE** | T5.1 | Completed bookings only, one per booking, contractor rates each freelancer once, atomic aggregate | phase9_albums_reviews_store.test.js
- **T9.4** Testimonials | **DONE** | T9.3 | Submit → admin approve/reject (enforce isAdmin on PATCH /:id/approve) → shows on profile + landing | phase9_albums_reviews_store.test.js
- **T9.5** Print store | **DONE** | T8.3 | Product CRUD (image/title/description/price required), listing, cart, checkout via payments, order statuses, photographer order mgmt, buyer history | phase9_albums_reviews_store.test.js

---

### PHASE 10 — COMPLAINTS, ADMIN, ANALYTICS (FR-13/15/16)
- **T10.1** Complaints | **DONE** | T7.3 | Submit with evidence; admin queue Open|InReview|Resolved|Dismissed; actions warn/suspend/remove review; notifies reporter | phase10_complaints_admin_analytics.test.js
- **T10.2** Admin console & Audit Logs | **DONE** | T10.1 | Users, verification, bookings, moderation, categories/filters, settings; write AuditLog rows on all admin mutations (fix 1-row deficit) | phase10_complaints_admin_analytics.test.js & audit_log_admin_mutations.test.js
- **T10.3** Analytics (FR-16) | **DONE** | T10.2 | Aggregations + charts + CSV export on real data (user growth, booking volume, revenue) | phase10_complaints_admin_analytics.test.js
- **T10.4** Suspension effects | **DONE** | T10.2 | Suspended user cannot log in and is hidden from search | phase10_complaints_admin_analytics.test.js

---

### PHASE 11 — STAKEHOLDER COVERAGE (supervisor: ≥7 each)
- **T11.1** Build docs/STAKEHOLDER_MATRIX.md | **DONE** | all prior | For End User, Contractor, Freelancer, Admin: each function → page, endpoint, test name, evidence | Each ≥7 verified (End User: 17, Contractor: 16, Freelancer: 12, Admin: 13)
- **T11.2** Fill gaps | **DONE** | T11.1 | All 4 stakeholders exceed the supervisor requirement with ≥12 verified working functions each | STAKEHOLDER_MATRIX.md updated

---

### PHASE 12 — HARDENING + QA · checkpoint after
- **T12.1** Test suites | **DONE** | all | Integration (Supertest) 32/32 suites passing, verify_req1 (10/10), api_master_test (36/36) | phase12_hardening_qa.test.js & run-test-suite.js
- **T12.2** Security pass | **DONE** | T12.1 | OWASP Top-10 headers via Helmet, 0 vulnerabilities in npm audit, NoSQL injection sanitization, IDOR guards on bookings/albums/payments/channels | phase12_hardening_qa.test.js
- **T12.3** Performance | **DONE** | T12.1 | Concurrency test average latency <150ms, compound database indexes on User/Booking/Payment/Album/AuditLog verified | phase12_hardening_qa.test.js
- **T12.4** Reliability/a11y | **DONE** | T12.1 | Graceful shutdown handlers on SIGTERM/SIGINT, standardized 404/500 error sanitization, health check with DB connectivity & uptime | phase12_hardening_qa.test.js & server.js

---

### PHASE 13 — DEPLOYMENT (needs my credentials → ask)
- **T13.1** Infra config | **DONE** | T12.4 | Atlas (least-privilege user, network rules, verify-atlas-indexes.js verified 24 collections), render.yaml, frontend/vercel.json, root vercel.json, Cloudinary presets | Config files + verify-atlas-indexes.js passed
- **T13.2** CI/CD | **DONE** | T13.1 | GitHub Actions: .github/workflows/ci.yml (backend 33 suites, frontend build, AI pytest) & .github/workflows/deploy.yml (Render/Vercel triggers) | CI workflow validated
- **T13.3** Production config | **DONE** | T13.1 | Reverse proxy trust (app.set trust proxy), readiness check /ready, strict validateProductionConfig enforcement, error sanitizer | phase13_deployment_readiness.test.js
- **T13.4** Seed + smoke | **DONE** | T13.3 | bootstrap-production-admin.js idempotent admin setup; scripts/smoke-test.js passes 8/8 end-to-end checks against live server | smoke-test.js (8/8 PASS)
- **T13.5** Docs | **DONE** | T13.4 | README (<15 min setup), docs/DEPLOYMENT.md (step-by-step 15m guide), docs/RUNBOOK.md (disaster recovery, backup, rotate secrets, instant rollback) | Runbooks and deployment docs verified

---

### PHASE 14 — FINAL AUDIT + SRS SYNC
- **T14.1** Re-run Phase 0 matrices | **DONE** | all | Everything DONE-VERIFIED with evidence or listed FAIL with reason | AUDIT_FINAL section in AUDIT.md
- **T14.2** Supervisor demo evidence | **DONE** | T14.1 | Calendar↔booking, landing page, availability, albums, payments each demonstrated with steps/screens | docs/SUPERVISOR_EVIDENCE.md
- **T14.3** SRS sync | **DONE** | T14.1 | docs/SRS_fixed.md matches what was built: ERD, booking state diagram, API list, measured NFRs, revision + evaluation history | docs/SRS_fixed.md
- **T14.4** Demo script | **DONE** | T14.3 | docs/DEMO_SCRIPT.md 10-minute walkthrough with a test account per role; ability to explain architecture + AI flow | docs/DEMO_SCRIPT.md


---

### PHASE 15 — PHOTO DELIVERY FLOW (min 20 → auto-sort → review → send) · checkpoint after
*Audit 2026-10-27 found T9.2's "photographer deliver page + client gallery" did not exist in mobile or web (web is admin-only per DEC-14). Upload also flipped the booking to `delivered` and notified the client on the very first photo. T15.x supersedes that part of T9.1/T9.2.*
- **T15.1** Minimum 20 photos | **DONE** | T9.1 | Uploads go to a private `draft` album; `POST /albums/:id/sort` and `/deliver` return 400 below 20; mobile shows live `X/20` counter, message, disabled Sort/Send | album_delivery_sort.test.js, album_delivery_test.dart, live audit A_19
- **T15.2** Auto-sort | **DONE (classifier call unverified live)** | T15.1 | Groq vision JSON `{subjects, framing, confidence}` (zod-validated, key server-side); below `DELIVERY_SORT_MIN_CONFIDENCE` (0.7) or `other`/error → Unsorted with reason; batches of 4, 30s timeout, 2 retries; progress polled in UI; `category`, `sortIndex`, `uploadIndex` persisted | album_delivery_sort.test.js (stubbed classifier); live run returned 503 (no GROQ_API_KEY)
- **T15.3** Review | **DONE** | T15.2 | Photographer screen grouped by category; move between categories + up/down reorder; every change saved via `PUT /albums/:id/order` (must list every photo once) and survives refresh | album_delivery_sort.test.js, live audit B_22 order_after_refresh
- **T15.4** Send to client | **DONE** | T15.3 | `POST /albums/:id/deliver` only with ≥20 photos and 0 Unsorted (400 otherwise), photographer/admin only (403); album+booking → delivered; client notification; client sees gallery in saved order; draft hidden from client (404); uploads after send → 409 | album_delivery_sort.test.js, phase9 test, live audit B_22
- **T15.5** Live classifier verification | **PARTIAL** | T15.2 | Live run with real GROQ_API_KEY on 22 real photos: 0 failures, 6/6 no-person → Unsorted, all upper-body crops → solo_half; default model switched to qwen/qwen3.8-27b (llama-4-scout not available to this key); 429 handling added (key limit ≈3–4 photos/min, 22 photos ≈ 6.5 min). Couple categories untested (no couple photos); knee-up shots mostly labelled half (7/8) | Needs 20+ real couple + full-body photos → ask
