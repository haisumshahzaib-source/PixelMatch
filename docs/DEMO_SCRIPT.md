# PixelMatch — 10-Minute Supervisor Demonstration Script

**Document Version:** 1.0  
**Target Audience:** Final Year Project Evaluation Committee & Project Supervisor  
**Estimated Duration:** 10 Minutes (Strictly Timed)  
**Demonstration Stack:**
- **Web Portal:** React 18 / Vite 5 running at `http://localhost:3000`
- **Mobile Client:** Flutter app running on connected physical Android device / emulator
- **Core API:** Node.js Express at `http://localhost:5000/api/v1`
- **AI Microservice:** Python FastAPI at `http://localhost:8000`
- **Database:** MongoDB Atlas 7.0 Multi-Region Replica Set

---

## 1. Pre-Configured Demonstration Accounts

The demo uses accounts created by `node seed.js --apply` (see `backend/scripts/seed-users.js`: 26 clients, 12 contractors, 12 freelancers with Pakistani names and complete profiles). Run `node seed.js` (dry run) to list sample logins. Passwords are not kept in this document: seeded accounts use the value of `SEED_USER_PASSWORD`, and the admin password is held by the project owner.

| Role | Email | Primary Interface | Key Capabilities |
|---|---|---|---|
| **Platform Administrator** | `admin@pixelmatch.com` | **Web Portal** | Verification queue, disputes, proof approval, AI monitor |
| **Lead Contractor** | `mahadhussain.isb82@gmail.com` | **Mobile App** | Calendar management, booking pipeline, crew hiring, album delivery |
| **Associate Freelancer** | `arslanhaider.lhr81@gmail.com` | **Mobile App** | Accept invites, team group chat, mood board access, payouts |
| **End User (Client)** | `ayeshakhan.lhr10@gmail.com` | **Mobile App** | Search, atomic booking, escrow deposit proof, watermark reviews |

Seeded accounts never receive email (they are flagged `isSeedAccount`), and seeded photographers start with no reviews.

---

## 2. Timed Demonstration Walkthrough (00:00 – 10:00)

```
00:00 ──────────────── 01:30 ──────────────── 03:30 ──────────────── 05:00 ──────────────── 06:30 ──────────────── 08:00 ──────── 09:15 ──── 10:00
  Architecture &      Client Search &       Contractor Accept &   Chat & AI Mood     Payments Escrow &     Album Delivery &   Admin KPI   Q&A
  Web Landing Page    Atomic Slot Hold      Freelancer Crew       Board Analysis     Admin Proof Approval  Watermark Gating   & AI Monitor
```

---

### Minute 0:00 – 01:30 | Introduction & Architecture Overview (Web)
**Interface:** Browser at `http://localhost:3000`

1. **Open Landing Page:**
   - Display the responsive PixelMatch public landing page (`PublicLandingPage.tsx`).
   - Highlight the dynamic categories catalog fetched directly from `/api/v1/categories`, verified top-rated photographers, approved testimonials carousel, and fine-art print store showcase.
2. **Explain the 4-Tier Architecture:**
   - *"PixelMatch is engineered as a production-grade 4-tier system: a Flutter mobile application for clients and photographers, a React administrative dashboard for platform governance, a Node.js/Express core API with Socket.IO, and a specialized Python FastAPI microservice executing asynchronous AI computer vision models."*

---

### Minute 01:30 – 03:30 | Client Search, Discovery & Atomic Booking (Mobile)
**Interface:** Mobile App logged in as `ayeshakhan.lhr10@gmail.com`

1. **Search & Filter:**
   - Navigate to the **Search** screen (`search_screen.dart`).
   - Filter photographers by category (*"Wedding"*), city (*"Islamabad"*), and price range.
   - Point out that only verified photographers (`verificationStatus: "VERIFIED"`) are returned by the marketplace API.
2. **Inspect Photographer Dossier & Smart Calendar:**
   - Tap on **Contractor's Profile** (`photographer_profile_screen.dart`).
   - Show the interactive **Smart Availability Calendar** with 3-color status logic:
     - **Green:** Open working days and available slots.
     - **Amber:** Pending bookings currently on hold.
     - **Red:** Confirmed bookings or manual date blocks.
3. **Submit Booking & Concurrency Conflict Defense (DEF-01):**
   - Select an upcoming open slot (e.g., `10:00 AM - 12:00 PM`) and tap **Book Now**.
   - Explain the concurrency fix:
     - *"Under the hood, we resolved DEF-01 using an atomic unique sparse index on `heldSlotKeys` in MongoDB. If two clients simultaneously attempt to book the identical slot, the database atomically rejects the second insert with an `E11000` conflict (HTTP 409), eliminating double-booking race conditions."*
   - Slot status updates to **Amber (On-Hold)**.

---

### Minute 03:30 – 05:00 | Contractor Acceptance & Crew Team Formation (Mobile)
**Interface:** Mobile App switched to `mahadhussain.isb82@gmail.com`

1. **Review & Accept Booking Request:**
   - Navigate to the **Bookings** tab (`bookings_screen.dart`).
   - Open the incoming booking request (`booking_details_screen.dart`).
   - Tap **Accept Booking** (`PATCH /api/v1/bookings/:id/status` -> `ACCEPTED`).
   - Show that the calendar slot updates from **On-Hold** to **Booked (Red)**.
2. **Recruit Associate Freelancers:**
   - Within the booking details screen, tap **Add Team Member**.
   - The app queries `GET /api/v1/freelancers/search`, filtering associate photographers who are free on the shoot date.
   - Select `arslanhaider.lhr81@gmail.com` and tap **Send Project Invitation**.
3. **Freelancer Acceptance:**
   - Switch briefly or show notification: Freelancer receives the invitation and taps **Accept**.
   - The freelancer is officially assigned to the project team roster.

---

### Minute 05:00 – 06:30 | Real-Time Chat & AI Mood-Board Analysis (Mobile)
**Interface:** Mobile App (`ayeshakhan.lhr10@gmail.com` and `mahadhussain.isb82@gmail.com`)

1. **Sub-30ms Real-Time Chat:**
   - Open the booking chat channel (`chat_screen.dart`).
   - Send messages between Client and Contractor.
   - Explain DEC-09:
     - *"Chat opens immediately upon booking acceptance for shoot planning. Team communication channel unlocks once confirmed. In automated benchmarks, message delivery clocks at a p95 latency of 28.74 milliseconds."*
2. **Mood Board Reference Upload:**
   - Navigate to the **Mood Board** tab (`mood_board_screen.dart`).
   - Client uploads a sample photo reference.
3. **Demonstrate AI Computer Vision Pipeline:**
   - Show the image card updating with AI tags.
   - Explain the backend AI integration:
     - *"The Node.js backend pushes the image asynchronously to our Python FastAPI service. The AI pipeline runs YOLOv8 for photographic subject detection and OpenCV for color temperature and dominant palette extraction. A circuit breaker ensures the main booking flow never hangs if the AI service experiences network latency."*
   - Contractor taps **Share to Team**, unlocking mood board visibility for the recruited freelancer.

---

### Minute 06:30 – 08:00 | Payments Escrow, Manual Proof Upload & Admin Approval
**Interface:** Mobile App (`ayeshakhan.lhr10@gmail.com`) + Web Admin Portal (`http://localhost:3000/admin`)

1. **Client Manual Payment Proof Upload:**
   - Client navigates to **Payment Screen** (`booking_payments_screen.dart`).
   - Explains DEC-06/13:
     - *"Per SRS specifications, manual bank transfer and EasyPaisa proof upload is built as our primary payment workflow, alongside Stripe demo sandbox."*
   - Client uploads a bank transfer receipt image. Payment status transitions to `processing`.
2. **Admin Proof Review & Escrow Confirmation (Web):**
   - Switch to browser at `http://localhost:3000/admin/payments`.
   - Admin views the pending payment in the **Manual Proof Queue**.
   - Admin inspects the receipt attachment and clicks **Confirm Proof**.
   - Payment status transitions to `held_in_escrow`, and booking status transitions to `confirmed`.
   - Explain DEF-02 resolution:
     - *"Previously, accepting a booking created a duplicate ungrounded payment record. We removed the legacy auto-create code, cleaned the database, and instituted an append-only `LedgerEntry` model where balances are strictly audited and immutable."*

---

### Minute 08:00 – 09:15 | Album Delivery, Watermark Gating & Escrow Release
**Interface:** Mobile App (`mahadhussain.isb82@gmail.com` and `ayeshakhan.lhr10@gmail.com`)

1. **Deliver Photos (upload, auto-sort, review, send):**
   - Contractor opens the booking and taps **Deliver Photos** (`album_delivery_screen.dart`).
   - Contractor (and team freelancers) upload at least 20 photos. They are saved to a private draft album; the client sees nothing yet, and the booking status does not change.
   - Contractor taps **Sort**. Photos are auto-sorted into Solo · Half body, Solo · Full body, Couple · Half body, Couple · Full body (thigh-up and knee-up count as half body; full is head to feet). Groups, photos without people, or unclear framing go to Unsorted.
   - If the sorting service hits its usage limit, sorting pauses and continues on its own when the limit resets; configured fallback providers are used first.
   - Contractor moves any Unsorted photos into a category, reorders if needed, and taps **Send to client**. Only then does the booking move to `delivered` and the client get notified.
2. **Watermark Preview Protection:**
   - Client opens the album on their device.
   - Photos display prominent Cloudinary watermark previews (`w_800,l_pixelmatch_watermark`).
   - Attempting to download high-resolution ZIP returns HTTP 403 Forbidden.
3. **Escrow Release & Full-Resolution Unlock:**
   - Client taps **Release Escrow Payment** (`POST /api/v1/payments/:id/release`).
   - Funds are disbursed from escrow to Contractor wallet.
   - Full-resolution photos and ZIP bundle download immediately unlock!
4. **Client Delivery Confirmation & Reviews:**
   - Client taps **Confirm Delivery & Complete** -> Booking status transitions to `completed`.
   - Client submits a 5-star rating and review (`POST /api/v1/reviews`), which atomically recalculates the photographer's overall rating.
   - Contractor submits performance review for the recruited associate freelancer.

---

### Minute 09:15 – 10:00 | Administrative Oversight & AI Monitor (Web)
**Interface:** Web Admin Portal at `http://localhost:3000/admin`

1. **Admin KPI Analytics:**
   - Open **Admin Dashboard** (`AdminDashboardPage.tsx`).
   - Display real-time KPI metrics: active user count, booking pipeline breakdown, and platform escrow volume calculated via MongoDB aggregation pipelines.
2. **Photographer Verification Console:**
   - Open **Verification Queue** (`PhotographerVerificationPage.tsx`).
   - Show how pending photographer registrations require Admin review of CNIC/identity and portfolio proofs before appearing in marketplace search.
3. **AI Health Monitor:**
   - Open `/admin/ai-monitor` showing live AI service round-trip latency, total images processed, and top detected tags.
4. **Conclusion & Q&A:**
   - Conclude presentation, open floor for supervisor questions.

---

## 3. Quick Reference Card for Evaluator Questions

- **Q: How does PixelMatch guarantee no double-bookings occur during high concurrent traffic?**
  - **A:** We do not rely on check-then-write code. MongoDB enforces a unique sparse index on `Booking.heldSlotKeys` (`contractorId:date:slot`). Any concurrent collision produces an atomic database error `E11000` (HTTP 409), mathematically guaranteeing slot exclusivity.
- **Q: Why is manual proof upload the primary payment method?**
  - **A:** To comply with domestic Pakistani payment realities (bank transfer, Raast, EasyPaisa) and SRS §2.3.9 specifications. The system also supports Stripe sandbox for card processing.
- **Q: Where is the source of truth for photographer availability?**
  - **A:** Exclusively in MongoDB (`AvailabilityCalendar`). All modules (Search, Freelancers, Bookings) query the unified `isAvailable` backend service.
- **Q: How does the AI pipeline prevent system downtime if the Python service fails?**
  - **A:** Mood board uploads save references immediately with `aiStatus: 'pending'`. The AI analysis runs asynchronously with a circuit breaker. If the AI service is offline, the core application continues operating with zero downtime.
