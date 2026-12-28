# PixelMatch — Comprehensive Test Plan

## 1. Document Overview & Scope
This test plan defines the complete verification and validation strategy for the **PixelMatch** Photography Marketplace & Contractor/Freelancer Orchestration Platform. It covers all documented requirements derived from the authoritative **SRS** (Software Requirements Specification), **SDD** (Software Design Description), and the binding baseline plan (`plan.md`).

### Target Systems
1. **Frontend Web Application**: React 18, TypeScript, TailwindCSS, Vite, Zustand, TanStack React Query, Framer Motion.
2. **Mobile Application**: Flutter 3.x, Dart, Provider state management, Socket.io client, Shared Preferences.
3. **Backend API Service**: Node.js, Express, MongoDB (Mongoose), Socket.IO, Multer, JWT, Bcrypt.
4. **AI Style & Matching Service**: Python FastAPI, OpenCV, Ultralytics YOLOv8, Pillow, NumPy.

---

## 2. Test Objectives & Strategy
1. **100% Traceability**: Map every functional (`FR-01` to `FR-18`), non-functional (`NFR-1` to `NFR-6`), constraint (`CON-01` to `CON-04`), and operational requirement (`OPS-01`, `OPS-02`) to concrete implementation symbols and test cases.
2. **Multi-Tier Automated Testing**:
   - **Static Analysis & Type Checking**: Zero lint or TypeScript errors, strict Flutter static analysis.
   - **Unit Testing**: Business logic, data models, serializers, validators, hashing, and algorithms.
   - **Integration Testing**: Database persistence, API request/response schemas, role access control (RBAC), Socket.io real-time messaging, and circuit breaker behavior.
   - **Concurrency & Race Conditions**: Atomic booking status transitions, double-booking prevention, optimistic locking for print store, idempotent chat messaging.
   - **Security Auditing**: Secret detection, authentication/authorization boundaries, CORS, rate limiting, and tamper resistance.
   - **Visual Verification**: Pixel-level comparison of actual mobile screens against the 12 authoritative SDD mockups extracted from SDD Section 8.

---

## 3. Test Environments & Execution Configuration

| Environment Component | Specification | Configuration / Notes |
|---|---|---|
| **OS Platform** | Windows 11 Enterprise | Drive D: primary workspace (`D:\PixelMatch`) |
| **Disk Constraint** | Drive C: 0.00 GB free, Drive D: 10.48 GB free | `$env:TEMP = "D:\temp"; $env:TMP = "D:\temp"` required for all tool invocations |
| **Node.js Runtime** | Node.js v20.x, npm.cmd | Backend: Port 5000, Frontend: Port 5173 |
| **Database** | MongoDB / `mongodb-memory-server` | In-memory ephemeral DB for isolated test suites |
| **Flutter SDK** | Flutter 3.29.0, Dart 3.7.0 | Windows host with `D:\temp` cache |
| **Python Runtime** | Python 3.14 (Host) / Docker 3.11-slim | CV core tested via unittests; backend circuit-breaker verified |

---

## 4. Test Pyramid & Execution Schedule

### Phase 1: Static Analysis & Compilation Baseline
- Frontend: `npm.cmd run type-check` (`tsc --noEmit`), `npm.cmd run build` (`vite build`)
- Mobile: `flutter analyze`
- Backend: Dependency validation and syntax check

### Phase 2: Unit & Model Layer Tests
- Availability calendar schemas and working hours logic (`availability.test.js`)
- Payment escrow ledger calculations and status transitions (`payment.test.js`)
- Chat sequence counter and deduplication logic (`chat_provider_test.dart`)
- Testimonial data models and avatar sanitization (`testimonial_test.dart`, `testimonial.test.js`)

### Phase 3: Integration & Security Access Control
- Booking state machine & conflict rejection (`booking.test.js`)
- Real-time Socket.IO chat authentication and channel RBAC (`chat.test.js`, `chat_inbox.test.js`)
- Mood board contractor/client access control and quota enforcement (`moodBoard.test.js`)
- AI service HTTP communication and circuit breaker fallback (`ai.test.js`)
- Search filtering, pricing boundaries, and photographer status verification (`search.test.js`)
- Print store concurrency and optimistic locking (`printStore.test.js`)

### Phase 4: UI & Visual Verification against SDD
- Comparison of SDD Figures 8.1 through 8.12 against mobile screen implementations
- Inspection of typography, colors (amber accent #E6A23C vs purple #8A2BE2), dark theme, and equipment cards.
