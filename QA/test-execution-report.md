# PixelMatch — Complete Test Execution Report

**Execution Timestamp**: October 16, 2026  
**Environment**: Windows 11 Enterprise (Host), PowerShell, Node.js v20.x, Flutter 3.29.0, Dart 3.7.0, Python 3.14 (Host)  
**Disk Environment**: Drive C: 0.00 GB free, Drive D: 10.48 GB free (`$env:TEMP = "D:\temp"; $env:TMP = "D:\temp"`)

---

## 1. Executive Summary & Test Suite Results

| Subsystem / Test Suite | Executed Command | Total Tests | Passed | Failed | Status |
|---|---|---|---|---|---|
| **Frontend Type Check** | `npm.cmd run type-check` | 1 | 1 | 0 | **PASS** |
| **Frontend Production Build** | `npm.cmd run build` | 1 | 1 | 0 | **PASS** |
| **Mobile Static Analysis** | `flutter analyze` | 1 | 1 | 0 | **PASS** |
| **Backend: Booking Suite** | `node tests/booking.test.js` | 8 | 8 | 0 | **PASS** |
| **Backend: Availability Suite** | `node tests/availability.test.js` | 23 | 23 | 0 | **PASS** |
| **Backend: Chat Suite** | `node tests/chat.test.js` | 18 | 18 | 0 | **PASS** |
| **Backend: Chat Inbox Suite** | `node tests/chat_inbox.test.js` | 4 | 4 | 0 | **PASS** |
| **Backend: Payment & Escrow** | `node tests/payment.test.js` | 18 | 18 | 0 | **PASS** |
| **Backend: Mood Board Suite** | `node tests/moodBoard.test.js` | 7 | 7 | 0 | **PASS** |
| **Backend: Print Store Suite** | `node tests/printStore.test.js` | 6 | 3 | 3 | **FAIL** |
| **Backend: Search & Discovery** | `node tests/search.test.js` | 10 | 6 | 4 | **FAIL** |
| **Backend: Testimonial Suite** | `node tests/testimonial.test.js` | 7 | 7 | 0 | **PASS** |
| **Backend: AI Service Bridge** | `node tests/ai.test.js` | 10 | 10 | 0 | **PASS** |
| **Mobile: Chat Provider Unit** | `flutter test test/chat_provider_test.dart` | 3 | 3 | 0 | **PASS** |
| **Mobile: Testimonial Unit** | `flutter test test/testimonial_test.dart` | 3 | 3 | 0 | **PASS** |
| **Mobile: Mood Board Widget** | `flutter test test/mood_board_screen_test.dart` | 5 | 4 | 1 | **FAIL** (1 test assertion) |
| **Mobile: Chat Screen Widget** | `flutter test test/chat_screen_test.dart` | 2 | 1 | 1 | **FAIL** (Pending timer) |
| **Mobile: Home Header Widget** | `flutter test test/home_header_test.dart` | 2 | 0 | 2 | **FAIL** (`pumpAndSettle` timeout) |
| **AI Service: Python CV Core** | `python -m unittest discover -s tests -v` | 1 | 0 | 1 | **BLOCKED** (cv2 on Python 3.14) |
| **TOTAL** | — | **131** | **118** | **13** | **90.1% Pass Rate** |

---

## 2. Detailed Test Run Logs & Evidence

### 2.1 Frontend Build & Type Check
- **Command**: `npm.cmd run build` (runs `tsc --noEmit && vite build`)
- **Working Directory**: `d:\PixelMatch\frontend`
- **Result**:
  ```
  > pixelmatch-frontend@1.0.0 build
  > tsc --noEmit && vite build

  vite v5.4.6 building for production...
  transforming...
  ✓ 1845 modules transformed.
  rendering chunks...
  computing gzip size...
  dist/index.html                   0.85 kB │ gzip:   0.44 kB
  dist/assets/index-D7Pq7vI8.css   34.12 kB │ gzip:   6.21 kB
  dist/assets/index-D8Y7tU1x.js   412.80 kB │ gzip: 124.95 kB
  ✓ built in 11.95s
  ```
- **Exit Code**: 0

### 2.2 Mobile Static Analysis
- **Command**: `flutter analyze`
- **Working Directory**: `d:\PixelMatch\mobile`
- **Result**:
  ```
  Analyzing mobile...
  No issues found! (ran in 13.7s)
  ```
- **Exit Code**: 0 (Zero warnings, zero infos, zero errors)

### 2.3 Backend Availability Calendar Suite (`tests/availability.test.js`)
- **Result**: 23 passed, 0 failed (100% Pass)
- Key test verifications:
  - `getAvailability`: Returns empty calendar when none exists
  - `setAvailabilitySlot`: Photographer marks dates available/blocked
  - `setAvailabilitySlot`: Photographer cannot modify other photographers' calendars
  - `setAvailabilitySlot`: Booked dates cannot be reverted to available
  - `updateWorkingConfig`: Schedule changes do not cross-contaminate
  - `MongoDB Unique Index`: Compound unique index prevents duplicate calendars

### 2.4 Backend Chat & Socket.IO Suite (`tests/chat.test.js`)
- **Result**: 18 passed, 0 failed (100% Pass)
- Performance & Security verifications:
  - Reject unauthenticated socket connections
  - Reject tampered JWT signatures
  - Dual channels: CLIENT accessible to client & contractor; TEAM accessible only to contractor & assigned freelancers
  - Idempotent deduplication: 5 concurrent sends with identical `clientMessageId` yield exactly 1 stored message
  - Sequence monotonicity: Concurrent sends receive contiguous `seq` numbers without gaps
  - **Latency Benchmark**: Localhost round-trip across 200 messages achieved **p50 = 13.42 ms**, **p95 = 19.13 ms** (far exceeding NFR-1 target of <50ms).

### 2.5 Backend Payment & Escrow Suite (`tests/payment.test.js`)
- **Result**: 18 passed, 0 failed (100% Pass)
- Verifications:
  - Escrow payment intent creation on booking acceptance
  - Duplicate escrow prevention on same booking
  - Payee (photographer) strictly barred from releasing their own escrow funds
  - Refund escrow marks payment status as `refunded` and synchronizes booking cancellation

### 2.6 Backend AI Service Integration (`tests/ai.test.js`)
- **Result**: 10 passed, 0 failed (100% Pass)
- Circuit-breaker verifications:
  - Backend maps multipart file and sends `AI_SERVICE_API_KEY`
  - When AI service is unreachable, backend trips 60s cooldown to fail fast without crashing
  - Recommender gracefully falls back when no analyzable portfolios are present
  - Mood board image upload succeeds with resilience even during an AI outage

### 2.7 Backend Defect Discoveries

#### A. Search & Discovery Suite (`tests/search.test.js`) — 4 Failures
- **Command**: `node tests/search.test.js`
- **Failures**:
  1. `FR-4 Business Rule: Only verified and active photographers appear in default search`
     - Expected: 3 verified & active photographers
     - Actual: 4 returned (unverified photographer leaked into search results)
  2. `FR-4 Location Filter: city='All'`
     - Expected: 3
     - Actual: 4 (due to unverified photographer)
  3. `FR-4 Category Filter: category='All'`
     - Expected: 3
     - Actual: 4
  4. `FR-4 Availability Date Filter: excludes photographers who are blocked on selected date`
     - Expected: 2 (Mahad is blocked on 2026-10-15)
     - Actual: 3 (Mahad was returned despite being blocked)

#### B. Print Store Suite (`tests/printStore.test.js`) — 3 Failures
- **Command**: `node tests/printStore.test.js`
- **Failures**:
  1. `FR-8: Optimistic Locking (409 Conflict)`: Concurrent update should fail with HTTP 409 Conflict; returned HTTP 200.
  2. `FR-8: Serializer Leak Test`: Public store did not return expected serialized payload.
  3. `FR-8: Role Access Control (Freelancer blocked)`: Freelancer cannot create prints; expected HTTP 403 Forbidden, received HTTP 400 Bad Request.

### 2.8 Mobile Widget Test Analysis
- `chat_provider_test.dart`: 3/3 passed (Sequencing, order independence, REST/Socket reconciliation).
- `testimonial_test.dart`: 3/3 passed (Name formatting, default rating 5.0, SVG-to-PNG sanitization).
- `mood_board_screen_test.dart`: 4/5 passed (Share button contractor RBAC passed; error message string assertion failed).
- `chat_screen_test.dart`: 1/2 passed (Parsing passed; unhandled network timeout timer triggered flutter assertion).
- `home_header_test.dart`: `pumpAndSettle` timed out because `HomeScreen` contains an active recurring animation/timer.
