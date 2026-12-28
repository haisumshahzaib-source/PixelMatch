# PixelMatch — Supervisor Demonstration Evidence Guide

**Prepared For:** Project Supervisor & Evaluation Committee  
**System Version:** PixelMatch 1.0.0 (Production Candidate)  
**Date:** October 2026  
**Scope:** Verification and empirical proof of the 5 core evaluation requirements.

---

## 1. Executive Summary of Core Evaluation Features

This document provides step-by-step verification evidence, screenshots, endpoints, database state, and test suites for the 5 primary supervisor demonstration items:
1. **Calendar ↔ Booking Synchronization & Concurrency Conflict Defense**
2. **Public Landing Page & Discovery Engine with Dynamic Catalog**
3. **Smart Availability Calendar (3-Color State Engine & Slot Gating)**
4. **Deliverable Albums, Watermarked Previews & Escrow-Gated Downloads**
5. **Multi-Party Payments Ledger, Proof Upload & Freelancer Payouts**

---

## 2. Feature 1: Calendar ↔ Booking Synchronization & Concurrency Conflict Defense

### 2.1 Description & Architecture
PixelMatch links client bookings directly to the photographer's availability calendar. To prevent double-booking race conditions (DEF-01), the system implements an **atomic unique sparse index** in MongoDB on `Booking.heldSlotKeys`:
`bookingSchema.index({ heldSlotKeys: 1 }, { unique: true, sparse: true })`

### 2.2 Concrete Step-by-Step Flow
1. **Client Selects Slot:** Client opens photographer profile in mobile app (`photographer_profile_screen.dart`) and views available slots on `2026-11-15`.
2. **Pending Hold Placed:** Client taps **Book Slot** (`POST /api/v1/bookings`). The server atomically holds the slot key `${photographerId}:2026-11-15:10:00-12:00` and sets calendar status to `on-hold`.
3. **Conflict Rejection (DEF-01):** If a second client attempts to book the identical slot concurrently, MongoDB rejects the second insert with `E11000 duplicate key error`. The server returns **HTTP 409 Conflict** with an informative message (`"Selected time slot is already held or booked"`).
4. **Contractor Accepts Booking:** Contractor receives booking notification and taps **Accept** in `booking_details_screen.dart` (`PATCH /api/v1/bookings/:id/status` -> `ACCEPTED`). The calendar status updates from `on-hold` to `booked`.
5. **Cancellation & Release:** If the booking is cancelled or rejected, `heldSlotKeys` is unset, and the slot immediately returns to `available` on the photographer's calendar.

### 2.3 Verification Evidence & Test Suites
- **Automated Regression Suite:** `backend/tests/verify_req1.js` (10/10 PASS)
- **High-Concurrency Race Test:** `backend/tests/slot_hold_parallel.test.js` (PASS — verified under 10 parallel requests)
- **Active Endpoints:**
  - `POST /api/v1/bookings` — Create booking with atomic slot hold
  - `GET /api/v1/photographers/availability/:id` — Inspect real-time slot statuses
  - `PATCH /api/v1/bookings/:id/status` — State transitions (accept, decline, cancel)
- **UI Screens:**
  - Mobile: `mobile/lib/screens/photographer_profile_screen.dart`
  - Mobile: `mobile/lib/screens/booking_details_screen.dart`
  - Web: `frontend/src/features/photographer/AvailabilityCalendarPage.tsx`

---

## 3. Feature 2: Public Landing Page & Discovery Engine

### 3.1 Description & Architecture
A high-converting, responsive web landing page (`PublicLandingPage.tsx`) serving anonymous and prospective clients at `/` under **DEC-14**, accompanied by the mobile discovery feed (`home_screen.dart`, `search_screen.dart`).

### 3.2 Dynamic Components
1. **Dynamic Category Showcase:** Categories are fetched dynamically from `/api/v1/categories` and aggregated from active verified photographers (`Wedding`, `Fashion`, `Corporate`, `Product`, `Landscape`, `Portrait`).
2. **Featured Verified Photographers:** Returns top-rated, active photographers with price starting-rates, badges, and city locations.
3. **Approved Testimonials Carousel:** Only testimonials that have received administrative review and approval (`isApproved: true`) via `PATCH /api/v1/testimonials/:id/approve` appear publicly.
4. **Print Store Showcase:** Real prints published by verified photographers with image preview, dimensions, and prices.
5. **SEO & Performance:** Fully compliant with HTML5 semantics, meta description tags, OpenGraph tags, and mobile responsive breakpoints.

### 3.3 Verification Evidence & Test Suites
- **Automated Test Suite:** `backend/tests/phase4_search_landing.test.js` (15/15 PASS)
- **Frontend Typecheck & Build:** `tsc --noEmit` (0 errors), `vite build` (528 modules transformed, zero bundle errors)
- **Active Endpoints:**
  - `GET /api/v1/categories` — Dynamic taxonomy catalog
  - `GET /api/v1/photographers?limit=6&sortBy=rating` — Featured photographers
  - `GET /api/v1/testimonials?approved=true` — Moderated testimonials
  - `GET /api/v1/print-store/browse` — Published print products
- **UI Screens:**
  - Web: `frontend/src/features/public/PublicLandingPage.tsx` (live on `http://localhost:3000/`)
  - Mobile: `mobile/lib/screens/home_screen.dart`
  - Mobile: `mobile/lib/screens/search_screen.dart`

---

## 4. Feature 3: Smart Availability Calendar (3-Color State Engine)

### 4.1 Description & Architecture
The single source of truth for photographer scheduling resides in MongoDB (`AvailabilityCalendar`). The calendar supports weekly recurring working hours, specific date overrides/exceptions, and dynamic slot reservations.

### 4.2 Status Color Logic
- **Green (`available`):** Open working days and unheld slots during photographer operating hours.
- **Amber (`on-hold`):** Pending booking request holds a temporary lock on the slot awaiting contractor review.
- **Red (`booked`):** Accepted booking or manual date block (`type: 'blocked'`), preventing any bookings.

### 4.3 Validation Engine
- Rejects booking creation on past dates with **HTTP 400 Bad Request**.
- Rejects booking creation outside working hours or exceeding remaining shift duration.
- Consolidates status checks through `isAvailable` service across marketplace search, contractor freelancer recruitment, and direct booking creation.

### 4.4 Verification Evidence & Test Suites
- **Automated Test Suite:** `backend/tests/phase3_availability.test.js` (18/18 PASS)
- **Standalone Unit Suite:** `backend/tests/availability.test.js` (23/23 PASS)
- **Active Endpoints:**
  - `GET /api/v1/photographers/availability/:id` — Full calendar schedule
  - `POST /api/v1/photographers/availability` — Configure weekly hours & date exceptions
  - `GET /api/v1/photographers/availability/:id/check?date=...&startTime=...` — Real-time validation
- **UI Screens:**
  - Mobile: `mobile/lib/screens/photographer_profile_screen.dart`
  - Web: `frontend/src/features/photographer/AvailabilityCalendarPage.tsx`

---

## 5. Feature 4: Deliverable Albums, Watermarked Previews & Escrow-Gated Downloads

### 5.1 Description & Architecture
Once a photoshoot is completed, the deliverable assets are uploaded to Cloudinary into a booking-scoped folder (`pixelmatch/albums/{bookingId}`). To guarantee payment security, the client can only access watermarked previews until full escrow release is confirmed.

### 5.2 Access Control & Delivery Lifecycle
1. **Deliverables Upload (draft):** Contractor or assigned team freelancer uploads high-resolution shoot photos (`POST /api/v1/albums/:bookingId/photos`). Photos go into a private draft album; the client cannot see it and the booking status does not change.
1a. **Auto-sort and review:** With at least 20 photos, the contractor starts auto-sorting (`POST /api/v1/albums/:bookingId/sort`). A vision model classifies each photo as solo/couple and half/full body (thigh-up and knee-up count as half; full is head to feet), and the album is ordered solo half → solo full → couple half → couple full, with unclear photos in Unsorted. Providers are tried in order with automatic failover; if every provider hits a usage limit, sorting pauses and resumes on its own when the limit resets. Manual moves and reordering are saved with `PUT /api/v1/albums/:bookingId/order`.
1b. **Send to client:** `POST /api/v1/albums/:bookingId/deliver` requires at least 20 photos and none Unsorted. It marks the album and booking `delivered` and notifies the client, who sees the photos in the saved order.
2. **Watermarked Client Previews:** Unpaid clients requesting album photos receive Cloudinary watermarked URLs (`w_800,l_pixelmatch_watermark`) via `GET /api/v1/albums/:bookingId`. The full-resolution assets and ZIP download bundle (`/download`) return **HTTP 403 Forbidden**.
3. **Escrow Confirmation / Release:** Once the client or admin releases payment (`status: 'released'`), the full-resolution URLs are immediately unlocked.
4. **Client Acceptance:** The client reviews high-resolution photos and confirms delivery (`POST /api/v1/albums/:bookingId/confirm`). Booking and album statuses transition to `completed`.

### 5.3 Verification Evidence & Test Suites
- **Automated Test Suites:** `backend/tests/phase9_albums_reviews_store.test.js` (sub-suites T9.1 & T9.2), `backend/tests/album_delivery_sort.test.js` (20-photo minimum, sort order, pause/auto-resume, fallback provider), `backend/tests/photo_classifier.test.js` (classifier request, reply parsing, provider failover)
- **Active Endpoints:**
  - `POST /api/v1/albums/:bookingId/photos` — Upload album photos to the draft (contractor & freelancers only)
  - `POST /api/v1/albums/:bookingId/sort` — Start auto-sorting (20+ photos, photographer only)
  - `PUT /api/v1/albums/:bookingId/order` — Save manual category moves and order
  - `POST /api/v1/albums/:bookingId/deliver` — Send to the client -> `delivered`
  - `GET /api/v1/albums/:bookingId` — Role-gated album viewer (watermark vs full-res)
  - `GET /api/v1/albums/:bookingId/download` — Full-resolution ZIP bundle download
  - `POST /api/v1/albums/:bookingId/confirm` — Client signs off on delivery -> `completed`
- **UI Screens:**
  - Mobile: `mobile/lib/screens/album_delivery_screen.dart` (photographer: upload, sort, review, send)
  - Mobile: `mobile/lib/screens/album_gallery_screen.dart` (client: delivered photos in order)
  - Mobile: `mobile/lib/screens/booking_details_screen.dart`

---

## 6. Feature 5: Multi-Party Payments Ledger, Proof Upload & Freelancer Payouts

### 6.1 Description & Architecture
PixelMatch incorporates an escrow financial engine with an **append-only `LedgerEntry` audit trail** and a **manual proof upload workflow as the primary payment method** (DEC-06/13), supplemented by Stripe sandbox integration.

### 6.2 Escrow & Payout Lifecycle
1. **Booking Acceptance:** Contractor accepts booking -> Initial deposit payment record created with status `unpaid`.
2. **Client Proof Upload:** Client transfers funds via bank/easypaisa and uploads transaction receipt image/PDF (`POST /api/v1/payments/:id/proof`). Payment status transitions to `processing`.
3. **Admin Verification Queue:** Admin inspects the proof in the Web Admin Console (`AdminPaymentsPage.tsx`).
   - If rejected (`reject-proof`), status reverts to `unpaid`.
   - If approved (`confirm-proof`), status transitions to `held_in_escrow`, booking transitions to `confirmed`, and an immutable ledger credit is created.
4. **Escrow Release:** When the shoot completes and client signs off, escrow is released (`status: 'released'`).
5. **Contractor Freelancer Payouts:** Contractor disburses agreed project fees to recruited associate freelancers (`POST /api/v1/payments/freelancer-payout`). The system records a `FreelancerPayout` document and an immutable ledger debit.
6. **Immutability Defense (DEC-13):** Direct modification or deletion (`PUT /payments/:id`, `DELETE /payments/:id`) is disabled, returning **HTTP 405 Method Not Allowed**.

### 6.3 Verification Evidence & Test Suites
- **Automated Test Suite:** `backend/tests/phase8_payments_ledger.test.js` (14/14 PASS)
- **Controlled Transitions Suite:** `backend/tests/payment_controlled_transitions.test.js` (12/12 PASS)
- **Active Endpoints:**
  - `POST /api/v1/payments/intent` — Generate escrow payment intent
  - `POST /api/v1/payments/:id/proof` — Upload manual bank transfer proof
  - `PATCH /api/v1/payments/:id/confirm-proof` — Admin approves receipt -> `held_in_escrow`
  - `POST /api/v1/payments/:id/release` — Client/Admin releases escrow funds
  - `POST /api/v1/payments/freelancer-payout` — Contractor disburses freelancer fee
  - `GET /api/v1/payments/history` — Balance overview (`toReceive`, `toSend`)
- **UI Screens:**
  - Mobile: `mobile/lib/screens/booking_payments_screen.dart`
  - Mobile: `mobile/lib/screens/payment_history_screen.dart`
  - Web: `frontend/src/features/admin/AdminPaymentsPage.tsx`
