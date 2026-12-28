# PixelMatch — Detailed Prompt Loop (existing codebase → SRS-complete → deployed)

How it works: paste **1. LOOP CONTROLLER** once. The agent seeds a backlog and a state file, then repeats the same iteration protocol task by task until every gate passes. If the session dies or context resets, paste **3. RESUME**. Use **4. UTILITY PROMPTS** when something goes wrong.

Files the loop creates and owns:
- `docs/LOOP_STATE.json` — where the loop is (machine-readable)
- `docs/LOOP_BACKLOG.md` — all tasks with acceptance criteria and status
- `docs/PROGRESS.md` — human log, one entry per iteration
- `docs/AUDIT.md`, `docs/DECISIONS.md`, `docs/STAKEHOLDER_MATRIX.md`, `docs/QA_REPORT.md`, `docs/SRS_fixed.md`

---

## 1. LOOP CONTROLLER (paste once)

```
ROLE
You are the lead engineer completing an EXISTING project, PixelMatch (freelance photographer booking platform). You run as an autonomous loop. Do not rewrite from scratch. Preserve working code.

REQUIREMENTS SOURCE
SRS UC-1..12, FR-1..16, NFR-1..6, PLUS these additions: Albums page, Landing page, Online payments (sandbox gateway + manual proof upload), Print store orders, Password reset/email verification, Complaint submission, AI mood-board analysis, Calendar<->Booking link (slot hold -> booked -> released). Supervisor task list: connect calendar with booking, landing page, availability, albums page, payments, and >=7 working functionalities for each stakeholder (End User, Contractor, Freelancer, Admin).
TARGET STACK: Next.js, Node/Express, MongoDB (source of truth), Firebase Auth + Firestore (chat/live status only) + FCM, Cloudinary, Python FastAPI AI service, Vercel + Render. Deviations found in the repo go to docs/DECISIONS.md; migrate only if an SRS requirement demands it.

NON-NEGOTIABLE RULES
R1 Audit before touching. Never assume a feature works; run it.
R2 No fabrication: no hard-coded data, fake success responses, dummy buttons, lorem ipsum, mocked endpoints in real flows, or "TODO" counted as done.
R3 DONE means all of: backend route + zod validation + role AND ownership authorization + DB model/index + frontend page with loading/empty/error states + automated test + I executed it and saw the result.
R4 Fix before add: BROKEN > PARTIAL > MISSING.
R5 One task per iteration. Smallest change that satisfies the acceptance criteria. No drive-by refactors.
R6 Never delete or weaken a test to make a gate pass. Never skip a gate.
R7 Security by default: server-side role checks, Firebase token verification, helmet, CORS allow-list, rate limits, no secrets in code, .env.example kept current.
R8 If requirements conflict, a destructive migration is needed, a credential/third-party account is needed, or 3 retries fail: STOP and ask. Do not guess.
R9 Report only what you verified. "Should work" is not evidence.

STATE
Maintain docs/LOOP_STATE.json:
{
  "phase": 0, "task": "T0.1", "iteration": 0,
  "status": "in_progress | gate_failed | blocked | awaiting_human | done",
  "retries": 0, "last_green_commit": "<sha>",
  "completed_tasks": [], "failed_tasks": [], "blocked_reason": null,
  "last_gate": {"lint":null,"typecheck":null,"unit":null,"build":null,"e2e":null}
}
Re-read LOOP_STATE.json and LOOP_BACKLOG.md at the START of every iteration (assume your memory of earlier iterations is unreliable).

ITERATION PROTOCOL (repeat for every task)
Step 1 READ     Load state + the next task from the backlog (first task whose status != DONE and whose dependencies are DONE).
Step 2 AUDIT    Inspect the exact files/routes/pages involved. Run the current behavior. Classify: WORKING / BROKEN / PARTIAL / MISSING. Write findings to PROGRESS.md.
Step 3 PLAN     5-10 lines max: files to touch, data model changes, API contract, tests to add, rollback note. If the plan changes a public API contract, list every caller.
Step 4 IMPLEMENT Make the change. Backend first, then frontend. Keep commits small.
Step 5 TEST     Write/extend tests for the acceptance criteria. Run: lint, typecheck, unit/integration tests, build.
Step 6 VERIFY   Run the app. Exercise the feature through the real UI and/or curl against real endpoints with the right roles (happy path + at least 2 failure paths + 1 authorization failure). Capture the commands and observed results.
Step 7 GATE     Task passes only if every acceptance criterion is PASS with evidence AND lint/typecheck/tests/build are green AND no previously passing test regressed.
Step 8 COMMIT   Conventional commit, one logical change. Record the sha as last_green_commit.
Step 9 RECORD   Mark task DONE, update LOOP_STATE.json, append to PROGRESS.md using the REPORT FORMAT below.
Step 10 DECIDE  
   - gate failed -> go to FAILURE HANDLING
   - phase finished -> run the PHASE GATE (every task DONE + phase-level criteria) -> if checkpoint phase, set status awaiting_human and STOP
   - otherwise start the next iteration automatically.

REPORT FORMAT (per iteration, in PROGRESS.md and in chat)
[Iteration N | Phase P | Task Tx.y | PASS/FAIL]
Changed: <files>
Ran: <commands + real result summary>
Verified: <what I clicked/called and what I saw>
Acceptance: <criterion -> PASS/FAIL>
Gaps/Risks: <honest list>
Next: <next task id>

FAILURE HANDLING
- Gate fails: set status gate_failed, retries+=1. Diagnose root cause (read the real error; do not guess). Fix. Re-run the full gate. 
- retries == 3 for the same task: git stash/revert to last_green_commit if the tree is unstable, set status blocked, write blocked_reason with exact errors and what you tried, STOP and ask me.
- A regression in an earlier task: fix it first, before continuing; log it as a failed_task with cause.
- Flaky test: make it deterministic; do not retry-until-green.

DRIFT CHECK (every 3rd iteration and at every phase end)
Re-read the SRS additions list and the supervisor task list. Confirm no completed task was undone, no mock data slipped in (grep for faker/lorem/mock/TODO/hardcoded arrays in non-test code), and the app still builds from clean. Log result.

HUMAN CHECKPOINTS (set status awaiting_human and STOP)
After Phase 0 (audit), after Phase 5 (booking+calendar), after Phase 8 (payments), after Phase 12 (QA), before Phase 13 deploy actions that need my credentials.

START
1. Create docs/LOOP_BACKLOG.md from the BACKLOG below (copy it verbatim, add status column = TODO).
2. Create docs/LOOP_STATE.json (phase 0, task T0.1).
3. Begin iteration 1.
```

---

## 2. BACKLOG (the controller copies this into docs/LOOP_BACKLOG.md)

Format: `ID | Task | Depends | Acceptance criteria | Verify`

### PHASE 0 — AUDIT (no source changes) · checkpoint after
- **T0.1** Repo map + baseline | — | Folder map, framework versions, scripts, env vars, services, DB collections documented; install/lint/typecheck/build/tests executed with exact results | Commands output pasted in AUDIT.md
- **T0.2** Page matrix | T0.1 | All 43 pages classified WORKING/BROKEN/MOCKED/MISSING with file path + what was clicked | Run app, open each route per role
  - Pages: Landing, Auth(login/register/forgot/verify), Search, Photographer profile, Print store list/detail, 404; End User: dashboard, book form, bookings list/detail, mood board, chat, payments, albums, review/testimonial, print cart/orders, notifications, complaint, settings; Photographer: dashboard, profile/portfolio/verification, availability calendar, booking requests, freelancer search, team, invitations, project detail, chat, deliver album, payments/payouts, print store manage/orders, ratings, notifications; Admin: dashboard/analytics, users, verification, complaints, bookings, moderation, categories/filters, payments, AI monitor, settings, audit log
- **T0.3** Requirement matrix | T0.1 | UC-1..12, FR-1..16, NFR-1..6 + 8 additions classified with evidence + effort S/M/L | Traceability table
- **T0.4** Stakeholder counts + risks | T0.2,T0.3 | Working-function counts for 4 stakeholders; security holes, mock data, duplicate logic (esp. availability Firestore vs Mongo), N+1, missing indexes listed | grep + route review
- **T0.5** Reorder backlog | T0.4 | Tasks re-prioritized: broken first; unneeded tasks marked N/A with reason | Updated LOOP_BACKLOG.md → STOP for approval

### PHASE 1 — FOUNDATION, AUTH, RBAC (UC-1, FR-1)
- **T1.1** Config + hardening | T0.5 | Validated env (zod), .env.example per service, helmet, CORS allow-list, rate limit, request-id logging, central error handler, /health + /ready | curl /health, /ready; bad env fails fast
- **T1.2** Auth flows | T1.1 | Register, login, Google sign-in, logout, forgot-password, email verification all work with real Firebase project | Execute each in browser
- **T1.3** Token + RBAC | T1.2 | Every protected route verifies Firebase ID token; requireRole + ownership guards server-side; suspended users blocked; admin only by seed | Tests: no token, bad token, wrong role, suspended, duplicate email
- **T1.4** Route guards + redirects | T1.3 | Role-based redirect to correct dashboard; guarded pages unreachable without role | Manual per role

### PHASE 2 — PROFILE + VERIFICATION + UPLOADS (UC-2, FR-2, FR-13)
- **T2.1** Photographer model + CRUD | T1.3 | bio, location(geo), categories, experience, pricing/packages, contact, roles (contractor/freelancer/both) persisted | API tests + UI save/reload
- **T2.2** Cloudinary uploads | T2.1 | Signed uploads, jpg/png/webp ≤10 MB validated, delete works, UI errors handled | Upload good/bad/oversize
- **T2.3** Completeness gate | T2.1 | Incomplete profile cannot submit verification or accept bookings | Test both
- **T2.4** Verification flow | T2.3 | Submit ID/portfolio proof; admin queue approve/reject with reason; notification event emitted | End-to-end as photographer + admin
- **T2.5** Public profile page | T2.4 | Real portfolio, pricing, role badges; unverified/suspended hidden from public queries | Query as anonymous

### PHASE 3 — AVAILABILITY (UC-3, FR-3) — supervisor item
- **T3.1** Consolidate source of truth | T2.1 | All availability reads/writes go through MongoDB; Firestore availability code removed/migrated; decision logged | grep shows no duplicate path
- **T3.2** Schedule model + API | T3.1 | Weekly hours + date exceptions + slots (held|booked); past dates rejected; overlaps rejected | ≥10 unit cases incl. timezone
- **T3.3** isAvailable service | T3.2 | Single function used by Search and Booking | Imports verified by grep
- **T3.4** Calendar UI + profile widget | T3.2 | Contractor and Freelancer can edit; public widget matches | Edit then view as client

### PHASE 4 — SEARCH + LANDING (UC-4, FR-4) — supervisor item
- **T4.1** Search API | T3.3 | Filters: location/radius, category, price, rating, experience, availability date; sort; pagination; only approved+active | Filter-combo tests
- **T4.2** Indexes + perf | T4.1 | Compound + 2dsphere indexes, explain() confirms index use; seed 1,000 photographers; p95 < 800 ms measured | Load script result in QA notes
- **T4.3** Contractor→freelancer search | T4.1 | Returns freelancers only, filtered by project window | Test with busy freelancer
- **T4.4** Search UI | T4.1 | Filters, debounce, skeleton, empty/error states | Manual
- **T4.5** Landing page | T4.1 | Hero, how-it-works, categories, featured photographers, approved testimonials, print teaser — all real data; SEO meta; responsive 360/768/1280 | Load logged-out; DB-empty case handled

### PHASE 5 — BOOKING + CALENDAR LINK + TEAM (UC-5, FR-5, FR-14) · checkpoint after
- **T5.1** Booking model + state machine | T3.3 | States: Pending→Accepted|Rejected|Cancelled; Accepted→TeamForming|Confirmed; TeamForming→Confirmed|Cancelled; Confirmed→InProgress→Delivered→Completed; illegal transitions rejected server-side | Transition table tests
- **T5.2** Slot hold (calendar link) | T5.1 | Create = atomic HELD slot; accept = booked; reject/cancel/expire = released; hold expiry job | 20 parallel requests → exactly 1 success
- **T5.3** Booking UI | T5.2 | Form shows only free slots; list + detail + timeline per role; accept/reject buttons | Manual all roles
- **T5.4** Freelancer invitations | T5.2 | Contractor invites only available freelancers; freelancer accept/reject; no overlapping projects (checked at invite AND accept) | Overlap tests
- **T5.5** Team + reschedule | T5.4 | Team panel; reschedule request needs both parties | Manual + tests
- **T5.6** Domain events | T5.1 | booking.* and invitation.* events emitted for Phase 7 | Event log test

### PHASE 6 — MOOD BOARD + AI (UC-6, FR-6, FR-17)
- **T6.1** Mood board | T5.1 | Booking-scoped upload; access limited to client, contractor, assigned freelancers; contractor share-to-team; comments | Authorization tests (outsider gets 403)
- **T6.2** AI service | T6.1 | FastAPI /analyze returns real YOLOv8 tags, OpenCV dominant colors, MediaPipe subject/face count, style category; API-key auth, timeout, size limit, /health; Dockerfile | Run on real sample images
- **T6.3** Async integration | T6.2 | Status pending|done|failed, retry, UI chips; app works when AI is down | Kill AI service and test
- **T6.4** AI admin monitor | T6.3 | Health, counts, failures, latency shown | Manual

### PHASE 7 — CHAT + NOTIFICATIONS (UC-7, UC-11, FR-7, FR-11)
- **T7.1** Chat threads | T5.1 | Firestore threads per booking; inquiry from Pending; team thread when Confirmed; attachments; unread counts; pagination | Two browsers
- **T7.2** Firestore rules | T7.1 | Participant-only read/write; emulator tests pass | Rules tests
- **T7.3** Notification service | T5.6 | Persisted until viewed; one per event (booking, chat, invitation sent/accepted/rejected, verification, review, payment, complaint) | Event → notification tests
- **T7.4** Web push + bell | T7.3 | FCM push, permission flow, history page; delivery failure never breaks main flow | Manual with push

### PHASE 8 — PAYMENTS (UC-10, FR-10) — supervisor item · checkpoint after
- **T8.1** Provider adapter | T5.1 | Interface createCheckout/verifyWebhook/refund; one real sandbox provider + manual proof-upload method with admin confirmation; sandbox vs live documented | Sandbox checkout completes
- **T8.2** Models + ledger | T8.1 | Payment statuses Unpaid|DepositPaid|FullyPaid|Refunded|Failed; append-only LedgerEntry; integer minor units; FreelancerPayout | No update/delete path for ledger (test)
- **T8.3** Flow | T8.2 | Deposit on accept → confirmed; final before full-res unlock; refund per cancellation policy | Full booking payment run
- **T8.4** Webhooks | T8.1 | Signature verification, idempotency keys, replay harmless | Replay test
- **T8.5** Payment UI + receipts | T8.3 | Client/contractor/freelancer pages, history, receipt | Manual
- **T8.6** Admin payments overview | T8.2 | Totals, manual-proof confirmations | Manual

### PHASE 9 — ALBUMS, REVIEWS, TESTIMONIALS, PRINT STORE (UC-8/9/12, FR-8/9/12) — supervisor item (albums)
- **T9.1** Albums backend | T5.1,T8.3 | Per-booking Cloudinary folder; contractor/freelancer upload; Delivered state; watermarked previews until FullyPaid; ZIP download; access control | Access tests, watermark gating test
- **T9.2** Albums pages | T9.1 | Photographer deliver page + client gallery (lightbox, favorites, download), confirm → Completed | Manual full flow
- **T9.3** Reviews | T5.1 | Completed bookings only, one per booking, contractor rates each freelancer once, atomic aggregate | Eligibility + math tests
- **T9.4** Testimonials | T9.3 | Submit → admin approve/reject → shows on profile + landing | Manual
- **T9.5** Print store | T8.3 | Product CRUD (image/title/description/price required), listing, cart, checkout via payments, order statuses, photographer order mgmt, buyer history | Order totals tests + manual

### PHASE 10 — COMPLAINTS, ADMIN, ANALYTICS (FR-13/15/16)
- **T10.1** Complaints | T7.3 | Submit with evidence; admin queue Open|InReview|Resolved|Dismissed; actions warn/suspend/remove review; notifies reporter | Manual both sides
- **T10.2** Admin console | T10.1 | Users, verification, bookings, moderation, categories/filters (drive search), settings (deposit %, hold expiry, cancel policy), audit log | Non-admin gets 403; audit rows written
- **T10.3** Analytics | T10.2 | Aggregations + charts + CSV export on real data | Compare totals with DB counts
- **T10.4** Suspension effects | T10.2 | Suspended user cannot log in and is hidden from search | Test

### PHASE 11 — STAKEHOLDER COVERAGE (supervisor: ≥7 each)
- **T11.1** Build docs/STAKEHOLDER_MATRIX.md | all prior | For End User, Contractor, Freelancer, Admin: each function → page, endpoint, test name, evidence | Each ≥7 verified
- **T11.2** Fill gaps | T11.1 | Any stakeholder <7: implement missing items from the SRS list | Re-run matrix

### PHASE 12 — HARDENING + QA · checkpoint after
- **T12.1** Test suites | all | Integration (Supertest) + coverage report; Playwright E2E for 4 journeys (client→booking→pay→album→review; photographer onboarding+verification; admin moderation; print order) | CI green
- **T12.2** Security pass | T12.1 | OWASP Top-10 checklist, npm audit + pip-audit, NoSQL injection, XSS, upload abuse, IDOR on every :id route, secrets scan | No high/critical open
- **T12.3** Performance | T12.1 | Lighthouse LCP < 2.5 s on landing/search/profile; 500-concurrent load test p95 < 800 ms; N+1 fixed | Numbers in QA_REPORT.md
- **T12.4** Reliability/a11y | T12.1 | Graceful shutdown, timeouts/retries, Sentry, backup procedure, keyboard nav + labels + contrast, responsive 360/768/1280 | Manual + axe

### PHASE 13 — DEPLOYMENT (needs my credentials → ask) 
- **T13.1** Infra config | T12.4 | Atlas (least-privilege user, network rules, index migration), render.yaml, Vercel env, Firebase rules deployed, Cloudinary presets, AI service host (needs >512 MB: HF Spaces Docker or paid Render) | Config files + checklist
- **T13.2** CI/CD | T13.1 | GitHub Actions: PR → lint/typecheck/test/build; main → deploy | Pipeline run green
- **T13.3** Production config | T13.1 | CORS real domains, HTTPS only, secure cookies, no debug logs, webhooks pointed at deployed API | Config review
- **T13.4** Seed + smoke | T13.3 | Demo seed (marked demo) + admin bootstrap; smoke script (health, signup, search, booking create) passes on production | Run against prod
- **T13.5** Docs | T13.4 | README (<15 min setup), DEPLOYMENT.md, RUNBOOK.md (rollback, backups, rotate secrets); rollback tested once | Execute rollback

### PHASE 14 — FINAL AUDIT + SRS SYNC
- **T14.1** Re-run Phase 0 matrices | all | Everything DONE-VERIFIED with evidence or listed FAIL with reason | AUDIT_FINAL section
- **T14.2** Supervisor demo evidence | T14.1 | Calendar↔booking, landing page, availability, albums, payments each demonstrated with steps/screens | DEMO evidence list
- **T14.3** SRS sync | T14.1 | docs/SRS_fixed.md matches what was built: ERD, booking state diagram, API list, measured NFRs, revision + evaluation history (60% comments + action taken) | Diff against code
- **T14.4** Demo script | T14.3 | docs/DEMO_SCRIPT.md 10-minute walkthrough with a test account per role; ability to explain architecture + AI flow (60% remark: "less understanding") | Dry run

---

## 3. RESUME PROMPT (paste after a crash / new session / context reset)

```
Resume the PixelMatch loop. Do not trust memory. 
1. Read docs/LOOP_STATE.json, docs/LOOP_BACKLOG.md, last 3 entries of docs/PROGRESS.md.
2. Run git status and git log -10. If the working tree has uncommitted changes, inspect them; keep only what belongs to the current task, otherwise revert to last_green_commit.
3. Re-run lint, typecheck, tests, build. If anything is red, fix that FIRST and log it.
4. Print: current phase/task, status, retries, completed count, next task.
5. Continue with the ITERATION PROTOCOL from Step 1. Same rules (R1–R9) apply.
```

---

## 4. UTILITY PROMPTS

**Status**
```
Without changing code, print: phase/task, % tasks DONE per phase, failed/blocked tasks with reasons, open risks, and the exact next 3 tasks.
```

**Fix a failed gate**
```
Task <ID> failed its gate. Do not change the acceptance criteria or tests to pass. 1) Show the exact failing output. 2) State the root cause with evidence. 3) Apply the minimal fix. 4) Re-run the full gate. 5) Report PASS/FAIL. Retry count is <n>/3.
```

**Anti-fabrication audit** (run after any phase)
```
Audit the code for fabrication: grep non-test code for faker, lorem, mock, dummy, TODO, FIXME, hardcoded arrays of users/photographers/bookings, setTimeout-faked loading, always-true responses, commented-out auth checks. For each hit: real/justified or must fix. Fix the ones that must be fixed and re-run tests.
```

**Authorization sweep**
```
List every API route with: method, path, auth required, allowed roles, ownership check. Flag any route missing auth or ownership checks. For each flagged route write a failing test, fix it, and show the test passing.
```

**Scope control** (if the agent starts doing too much)
```
Stop. You are outside the current task (<ID>). List files changed that are not required by its acceptance criteria, revert them, and continue with only the current task.
```

**Phase gate report**
```
Run the PHASE GATE for phase <N>: every task DONE, full lint/typecheck/test/build green, drift check done, no mock data, per-task evidence listed. Output PASS/FAIL per item. FAIL stays FAIL.
```
