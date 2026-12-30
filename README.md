# PixelMatch

## External FYP evaluation

[Download the signed Android APK (v1.0.1)](https://github.com/haisumshahzaib-source/PixelMatch/releases/download/fyp-v1.0.1/PixelMatch-FYP-Firebase.apk) · [Matching source code](https://github.com/haisumshahzaib-source/PixelMatch/tree/fyp-v1.0.1) · [Installation and evaluation guide](https://github.com/haisumshahzaib-source/PixelMatch/blob/fyp-v1.0.1/docs/FYP-Evaluation.md)

The Android demo connects to the hosted API and uses simulated payments. See the guide for setup, test results, and the status of email verification and push notifications.


PixelMatch is a photography marketplace. Clients find and book verified photographers; a lead photographer (contractor) can invite other photographers (freelancers) onto a big shoot. Discovery, booking, rescheduling, real-time chat, payments with escrow, photo delivery, reviews and disputes all live in one system.

It is a monorepo with four parts:

| Part | Folder | What it is | Local port |
|---|---|---|---|
| **API** | `backend/` | Node.js + Express REST API and Socket.IO server, MongoDB via Mongoose | **5000** |
| **Mobile app** | `mobile/` | Flutter app for **clients and photographers** (Android, iOS, web) | 8081 when served as a web build |
| **Admin dashboard** | `frontend/` | React + Vite web app, **admin only** (end-user web routes redirect to the mobile app) | **3000** |
| **AI service** | `ai-service/` | Python FastAPI + YOLOv8 image analysis for mood boards and recommendations (optional) | **8000** |

> **AI agents and new developers:** read [Quick Start](#quick-start) first, then [AGENTS.md](./AGENTS.md) for conventions, test commands and known pitfalls.

---

## Table of Contents

- [Quick Start](#quick-start)
- [What the Platform Does](#what-the-platform-does)
- [Architecture](#architecture)
- [User Roles](#user-roles)
- [Feature Set](#feature-set)
- [Repository Layout](#repository-layout)
- [Technology Stack](#technology-stack)
- [Prerequisites](#prerequisites)
- [Environment Variables](#environment-variables)
- [Running Each Part](#running-each-part)
- [Trying It Out (Demo Accounts, Test Cards, Seed Data)](#trying-it-out-demo-accounts-test-cards-seed-data)
- [Running the Tests](#running-the-tests)
- [API Reference](#api-reference)
- [Real-Time Events](#real-time-events)
- [Mobile App Structure](#mobile-app-structure)
- [Admin Dashboard Data Flow](#admin-dashboard-data-flow)
- [Security Model](#security-model)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)

---

## Quick Start

The shortest path to a working system on one machine (Windows, macOS or Linux):

```bash
# 1. Backend API (needs Node.js 22+ and a MongoDB URI)
cd backend
cp .env.example .env          # Windows: copy .env.example .env; then set MONGODB_URI (see below)
npm install
npm run doctor                # checks Node, .env, database, ports; tells you how to fix anything missing
npm run dev                   # nodemon; prints "PixelMatch Server running on PORT: 5000 (0.0.0.0)"
curl http://localhost:5000/api/v1/health   # {"success":true,...,"data":{"database":"connected",...}}

# 2. Mobile app (needs Flutter 3.32+), in a second terminal
cd mobile
flutter pub get
flutter run -d chrome         # or: flutter run   (Android: run `adb reverse tcp:5000 tcp:5000` first)

# 3. Admin dashboard (optional), in a third terminal
cd frontend
npm install
npm run dev                   # http://localhost:3000/login  (admin accounts only)

# 4. AI service (optional), in a fourth terminal
cd ai-service
python -m venv .venv && source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

A plain copy of `.env.example` boots as-is once `MONGODB_URI` points at a database (`mongodb://127.0.0.1:27017/pixelmatch` for a local MongoDB, or the team's Atlas URI). It already uses `PAYMENTS_MODE=demo` and leaves every third-party key empty: uploads go to `backend/public/uploads`, sign-up codes are printed in the backend console (and returned as `devOtp` in development), and push notifications are logged. Fill in Cloudinary, SMTP, Google, Stripe, Firebase or Groq only when you work on those features. Leftover `your_...` placeholder values are ignored in development with a warning, so they can't break uploads or email.

Use Node 22 (`.nvmrc`; `nvm use` picks it up). Older Node versions print a warning at startup and `npm run doctor` fails.

To log in without creating accounts, also set the `DEMO_*` variables (see [Trying It Out](#trying-it-out-demo-accounts-test-cards-seed-data)); the app's login screen then shows **Quick demo login** buttons.

Alternative: `docker compose up` starts the backend (development mode, demo payments), the AI service and MongoDB 7 together (set `JWT_SECRET`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in a root `.env` first). The backend container also reads `backend/.env` when it exists (so it gets the same `DEMO_*` accounts and one-tap demo login as `npm run dev`); the compose settings for MongoDB, the AI service URL, payments mode and port take precedence. It does not start the admin dashboard or the mobile app, and MongoDB is only reachable from inside Docker. That MongoDB starts empty apart from the demo accounts: accounts from the shared database do not exist in it, so sign up again or use a demo login (Forgot password tells you when an email has no account there).

---

## What the Platform Does

**Direct marketplace.** A client searches photographers by category, city, price and rating, looks at portfolios, gear, packages and reviews, picks a date and time slot on the photographer's availability calendar, and sends a booking request. The photographer accepts or declines. Either side can propose a new time. The client pays (in full or in instalments) into escrow, the photographer delivers an album, and the client releases payment and leaves a review.

**Contractor and freelancer teams.** A photographer who accepts a big booking can invite other photographers as freelancers (second shooter, editor and so on), assign them to the booking, chat with the team in a separate channel and pay them through freelancer payouts. Every photographer account can act as contractor, freelancer or both.

---

## Architecture

```
+------------------------------------------------------------------+
|  Flutter mobile app (clients + photographers)   React admin app  |
|  Provider, http, socket_io_client               Vite, Zustand,   |
|                                                 TanStack Query   |
+------------------------------------------------------------------+
            | REST /api/v1                      | Socket.IO
            v                                   v
+------------------------------------------------------------------+
|  Node.js + Express API  +  Socket.IO server (backend/server.js)  |
|  JWT auth, RBAC, zod validation, helmet, rate limits             |
|  Event bus -> notifications, live booking/payment/feed updates   |
+------------------------------------------------------------------+
     | Mongoose                  | HTTP                 | SDKs
     v                           v                      v
  MongoDB (Atlas or local)   ai-service (FastAPI,    Cloudinary, SMTP mail,
                             YOLOv8, optional)       Google OAuth, Stripe,
                                                     Firebase push, Groq
```

All REST routes live under `/api/v1` (also mounted under `/api` for older clients). Real-time events go over Socket.IO; each signed-in user joins the room `user:<userId>`, and chats use `conversation:<id>` rooms.

---

## User Roles

| Role | Where | Can |
|---|---|---|
| **Client** | Mobile app | Search and book photographers, reschedule, pay, chat, build mood boards, view delivered albums, review, complain |
| **Photographer** | Mobile app | Everything a client can (via "client mode"), plus: profile, portfolio, gear, packages, availability, accept/decline bookings, deliver albums, invite freelancers, print store |
| **Administrator** | Admin web dashboard only | Verify photographers, manage categories, users and testimonials, resolve complaints, view analytics. Admins cannot sign in to the mobile app |

A photographer switches between **photographer mode** and **client mode** in the app (the active mode is stored on the user as `activeMode`).

---

## Feature Set

### Accounts and sign-in
- Email + password with OTP email verification at sign-up (OTP valid 10 minutes); password reset by OTP
- Google sign-in (mobile and web)
- JWT access token (`JWT_EXPIRES_IN`, 15 minutes by default) and refresh token (`JWT_REFRESH_EXPIRES_IN`, 7 days) with rotation; the current refresh token is stored on the user so it can be revoked
- Account lockout for 15 minutes after 5 failed logins
- **Quick demo login (development only):** one tap on the login screen signs in to the shared demo client or photographer. Switched off automatically when `NODE_ENV=production`

### Discovery
- Home feed of verified photographers with category, city, price and rating filters; the feed refreshes live when a photographer's public profile changes
- Photographer profiles: portfolio, gear, packages, availability calendar, reviews
- Profile completeness guide: a photographer must finish bio, category, city, pricing and phone before accepting bookings, and the app shows exactly what is missing

### Booking lifecycle
State machine (enforced on the server in `backend/utils/constants.js → BOOKING_TRANSITIONS`):

```
pending ──accept──▶ accepted ──▶ confirmed / team_forming ──▶ in_progress (active) ──▶ delivered ──▶ completed
   │                   │                                          │
   ├─decline─▶ rejected└───────────── cancel ─────────────────────┴──▶ cancelled
   └─cancel──▶ cancelled
```

- The photographer accepts or declines; the client can cancel a pending request or confirm a delivery. A change that isn't allowed comes back with a plain reason ("This booking is already completed, so it can't be cancelled.")
- Bookings use a date, a time-of-day slot (morning, noon, evening, night), a start time and a time zone; the server stores the exact UTC start and blocks double bookings
- **Rescheduling:** either side proposes a new date, time and duration with an optional reason. The booking keeps its current time until the other person accepts
- Both people see every change live, with in-app and push notifications

### Payments
- `PAYMENTS_MODE=demo`: Stripe-like card form, Stripe test cards only, no money moves (refused in production)
- `test` / `live`: real Stripe (test or live keys, webhook at `POST /api/v1/payments/webhook`); `mock`: used by the tests
- Instalments: pay any part (minimum 10% of the price); the ledger shows agreed, paid, held in escrow, released, refunded and still owed
- Escrow: the client releases or refunds held payments; a booking completes when it is fully paid and released
- Manual payment proofs (bank transfer receipts) with admin confirmation

### Chat and notifications
- Real-time chat (client ↔ photographer, plus team channels for freelancers) with delivered/read receipts, typing indicators and presence
- In-app notifications pushed live, Firebase push notifications when configured, and email for key events

### Albums, mood boards, posts, print store
- Photographers upload the delivered album; photos can be sorted automatically by a Groq vision model with fallback providers; clients see watermarked previews until the booking is paid
- Mood boards per booking (images analysed by the AI service when it is running)
- Social posts feed, follows and connections
- Print store for photographers' prints and digital products

### Reviews and disputes
- **Booking reviews (verified):** after a completed booking the client rates the photographer; shown with a "Verified booking" badge
- **Profile reviews:** anyone signed in can review a photographer (not themselves). One review per person, editable; admins can hide one
- A photographer's star rating is the average of every review shown on their profile, so feed cards and profiles agree
- Complaints and disputes per booking, resolved by admins (warnings, suspensions)

---

## Repository Layout

```
PixelMatch/
├── AGENTS.md                    # Guide for AI agents: commands, conventions, pitfalls
├── README.md
├── docker-compose.yml           # backend + ai-service + mongo:7 (no admin web, no mobile)
├── render.yaml                  # Render deployment (backend + ai-service)
├── vercel.json                  # Vercel deployment (admin dashboard)
├── .nvmrc                       # Node 22
├── run_mobile.bat               # Windows: adb reverse + flutter run on a USB phone (personal
│                                # settings go in git-ignored run_mobile.local.bat)
├── .github/workflows/           # ci.yml (tests), deploy.yml
├── docs/                        # DEPLOYMENT.md, RUNBOOK.md, architecture, SRS, decisions
├── backend/
│   ├── server.js                # Express + Socket.IO bootstrap; also runs ensure-accounts on start
│   ├── seed.js                  # Entry for scripts/seed-users.js (non-destructive seeding)
│   ├── Dockerfile
│   ├── config/                  # database.js (connect + category seeding), cloudinary.js,
│   │                            # socket.js, validate-production-config.js
│   ├── controllers/             # Request handlers, one per domain
│   ├── middleware/              # auth (JWT, roles), validation (zod), uploads, errors, sanitizing
│   ├── models/                  # Mongoose schemas (User, PhotographerProfile, Booking, Payment,
│   │                            # Review, Testimonial, Conversation, Message, Notification, ...)
│   ├── routes/                  # index.js mounts the 19 route files under /api/v1
│   ├── services/                # email, push, Stripe, demo cards, availability, AI, photo sorting,
│   │                            # bookingRealtimeBridge (booking events -> sockets)
│   ├── sockets/                 # Socket.IO handlers (chat, presence, typing)
│   ├── utils/                   # constants (statuses, transitions), booking time, balances,
│   │                            # profile completeness, ratings, realtime, feed broadcast
│   ├── mail/templates/          # HTML email templates
│   ├── scripts/                 # seeding, demo accounts, admin bootstrap, test runner, maintenance
│   ├── tests/                   # node:test / plain-node test files (run via scripts/run-test-suite.js)
│   └── public/uploads/          # local uploads when Cloudinary is not configured (git-ignored)
├── mobile/
│   ├── lib/
│   │   ├── main.dart
│   │   ├── config/api_config.dart   # how the app finds the API (see Environment Variables)
│   │   ├── core/                # network client, theme, utils
│   │   ├── providers/           # AuthProvider, ChatInboxProvider, ...
│   │   ├── screens/             # 25 screens (see Mobile App Structure)
│   │   ├── services/            # ChatSocketService (singleton), payments, location, push
│   │   └── shared/              # widgets and helpers (booking status, time picker, guides)
│   └── pubspec.yaml
├── frontend/                    # Admin dashboard (React 18 + Vite 5 + TypeScript/JS)
│   ├── src/                     # api/, components/, features/, pages/, router.tsx, store/, ...
│   ├── vite.config.ts           # dev server on :3000, proxies /api to :5000, builds to dist/
│   └── ARCHITECTURE.md
└── ai-service/                  # FastAPI + ultralytics YOLOv8 (see ai-service/README.md)
```

---

## Technology Stack

### Backend (`backend/package.json`)

| Concern | Technology |
|---|---|
| Runtime | **Node.js 22+** (file-type, firebase-admin and google-auth-library require it) |
| Framework | Express 4, Socket.IO 4 |
| Database | MongoDB with Mongoose 8 |
| Validation and security | zod, helmet, express-rate-limit, express-mongo-sanitize, cors |
| Auth | jsonwebtoken, bcryptjs, google-auth-library, otp-generator |
| Media | Cloudinary SDK, Multer, Sharp, file-type |
| Mail and push | Nodemailer (SMTP), firebase-admin |
| Payments | stripe (plus a built-in demo card processor) |
| AI | Groq SDK (photo sorting), HTTP calls to ai-service |
| Dev and tests | nodemon, supertest, mongodb-memory-server, node:test |

### Mobile (`mobile/pubspec.yaml`)

| Concern | Technology |
|---|---|
| Framework | Flutter **3.32+** (Dart 3.9+, as resolved in pubspec.lock) |
| State | provider |
| Networking | http, socket_io_client |
| Auth and storage | google_sign_in 7, flutter_secure_storage, shared_preferences |
| Payments | flutter_stripe |
| Push | firebase_core, firebase_messaging |
| Other | google_fonts, image_picker, file_picker, geolocator, connectivity_plus, table_calendar, audioplayers, app_links, share_plus |

### Admin dashboard (`frontend/package.json`)

| Concern | Technology |
|---|---|
| Framework | React 18, Vite 5 (`npm run dev` / `npm run build` / `npm run preview`) |
| Language | TypeScript and JavaScript (mixed) |
| Routing | React Router 7 |
| State | Zustand, TanStack React Query 5 |
| HTTP and sockets | Axios, socket.io-client |
| Styling | Tailwind CSS 3, Framer Motion |

`npm run build` writes to `frontend/dist`, which both `vercel.json` files publish.

### AI service (`ai-service/requirements.txt`)

Python 3.10+ (Docker image and CI use 3.11), FastAPI, uvicorn, ultralytics YOLOv8. The first start downloads `yolov8n.pt` (about 6 MB).

---

## Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Node.js | **22 or newer** | Backend, admin dashboard |
| Flutter SDK | **3.32 or newer** | Mobile app |
| MongoDB | Atlas connection string, or local MongoDB 7 | Database (also needed to run the tests) |
| Python | 3.10+ (optional) | AI service |
| Android SDK + adb | optional | Running the app on an Android phone or emulator |
| Git | any recent | |

Optional accounts: Cloudinary (media; without it uploads are stored in `backend/public/uploads`), an SMTP mailbox such as Gmail with an App Password (OTP emails; in development the OTP is also logged and shown in the app), Google OAuth client IDs, Stripe test keys (only for `PAYMENTS_MODE=test`), a Firebase service account (push), a Groq API key (photo sorting).

---

## Environment Variables

### Backend: `backend/.env`

Copy `backend/.env.example` and fill it in. Never commit `.env`. **nodemon does not reload `.env`**: restart the backend after changing it.

```env
# Server
PORT=5000
NODE_ENV=development                  # production enables strict config checks
# TRUST_PROXY=true                    # behind a proxy/load balancer

# Database (the server exits if this is missing). MONGO_URI is read by some scripts.
MONGODB_URI=mongodb+srv://user:pass@cluster.example.mongodb.net/pixelmatch

# JWT: long random strings (32+ characters)
JWT_SECRET=replace_with_random_secret
JWT_ACCESS_SECRET=replace_with_random_secret
JWT_REFRESH_SECRET=replace_with_different_random_secret
JWT_EXPIRES_IN=15m                    # access token lifetime
JWT_REFRESH_EXPIRES_IN=7d

# URLs and CORS
CLIENT_URL=http://localhost:3000
FRONTEND_URL=http://localhost:3000
CORS_ORIGINS=http://localhost:3000    # comma-separated; localhost ports are allowed in development
# PUBLIC_URL=                         # public base URL for links to local uploads
# SERVER_LAN_IP=                      # LAN IP used in upload URLs for phones on Wi-Fi

# Mail (SMTP_* preferred; EMAIL_* also accepted as fallbacks)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password
# SMTP_SECURE=false
MAIL_FROM=PixelMatch Platform <no-reply@pixelmatch.com>

# Google sign-in
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:5000/api/v1/auth/google/callback
# GOOGLE_ALLOWED_CLIENT_IDS=          # extra client IDs (Android/iOS/web) accepted for ID tokens
# OAUTH_REDIRECT_ALLOWLIST=           # allowed app redirect URIs after Google login

# Media
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# Payments: demo | test | live | mock (unset = test, i.e. real Stripe test mode)
PAYMENTS_MODE=demo
PAYMENTS_CURRENCY=pkr
STRIPE_SECRET_KEY=
STRIPE_PUBLISHABLE_KEY=
STRIPE_WEBHOOK_SECRET=

# Push notifications (optional; without them pushes are logged)
FIREBASE_SERVICE_ACCOUNT_JSON=
FIREBASE_SERVICE_ACCOUNT_PATH=

# AI
GROQ_API_KEY=                         # album photo sorting (GROQ_VISION_MODEL, PHOTO_CLASSIFY_* tune it)
AI_SERVICE_URL=http://localhost:8000  # optional Python service; uploads still work if it is down
# AI_SERVICE_ENABLED=false

# Seeding and admin
SEED_USER_PASSWORD=change_me_strong_password   # password for accounts created by seed.js
# ADMIN_EMAIL=admin@pixelmatch.com             # used by scripts/bootstrap-production-admin.js
# ADMIN_PASSWORD=

# Shared team accounts, created/repaired on every server start (scripts/ensure-accounts.js).
# Get the values from the team privately; never commit the password.
DEMO_CLIENT_EMAIL=
DEMO_CLIENT_NAME=
DEMO_PHOTOGRAPHER_EMAIL=
DEMO_PHOTOGRAPHER_NAME=
DEMO_FREELANCER_EMAIL=          # optional: a freelancer photographer for the team-hiring flow
DEMO_FREELANCER_NAME=
DEMO_ACCOUNTS_PASSWORD=
# One-tap demo login: on by default when NODE_ENV=development, always off in production.
# DEMO_LOGIN_ENABLED=true

# Tuning (optional): AUTH_RATE_LIMIT_MAX, GENERAL_RATE_LIMIT_MAX, DISABLE_RATE_LIMIT,
# CHAT_MAX_MESSAGE_LENGTH, CHAT_READ_ONLY_DAYS, DELIVERY_SORT_MIN_CONFIDENCE
```

### Admin dashboard: `frontend/.env`

Only two variables are read (`src/api/axiosClient.ts`, `src/services/socket.service.js`):

```env
VITE_API_BASE_URL=http://localhost:5000/api/v1
VITE_SOCKET_URL=http://localhost:5000
```

In development you can leave them out: the Vite dev server proxies `/api` to `http://localhost:5000`. Other names in `frontend/.env.example` (`REACT_APP_*`, `VITE_GOOGLE_CLIENT_ID`, `VITE_CLOUDINARY_CLOUD_NAME`) are not used.

### Mobile

There is no file to edit. The app finds the API through `mobile/lib/config/api_config.dart`:

| How you run it | API it uses |
|---|---|
| `flutter run -d chrome` (debug, web) | `http://localhost:5000/api/v1` |
| `flutter run` on an Android phone or emulator (debug) | `http://127.0.0.1:5000/api/v1`, so run `adb reverse tcp:5000 tcp:5000` once per connection |
| Any build with `--dart-define=API_BASE_URL=...` | that URL (the socket uses the same host) |
| Release builds | must pass `API_BASE_URL`, and it must be `https://` unless it is `localhost` / `127.0.0.1` |

If login fails with "connection refused" on a phone, the backend isn't running or `adb reverse` wasn't run. Release Android builds also need `android/app/google-services.json` and signing keys (see `mobile/README.md`).

---

## Running Each Part

### Backend

```bash
cd backend
npm install
npm run dev        # development (nodemon, restarts on .js changes, NOT on .env changes)
npm start          # plain node server.js
```

On start the backend:
1. forces DNS to 8.8.8.8 / IPv4-first (helps Atlas `mongodb+srv` lookups on some networks);
2. connects to MongoDB and exits if it can't;
3. seeds the default photography categories if missing;
4. runs `scripts/ensure-accounts.js` (creates/repairs the `DEMO_*` accounts if configured);
5. listens on `PORT` and prints `PixelMatch Server running on PORT: 5000 (0.0.0.0)`.

Health check (also at `/health`, `/ready`, `/api/health`, `/api/v1/ready`):

```
GET http://localhost:5000/api/v1/health
200 {"success":true,"message":"PixelMatch API is live and healthy.","timestamp":"...","data":{"database":"connected","uptime":12.3}}
503 {"success":false,"message":"Database not connected", ...}   when MongoDB is down
```

### Mobile app

```bash
cd mobile
flutter pub get
flutter run -d chrome            # browser
flutter run                      # Android phone/emulator: run `adb reverse tcp:5000 tcp:5000` first
flutter devices                  # list devices; flutter run -d <device-id>
```

**Fast browser build for testing two accounts side by side** (debug web builds can be slow to load):

```bash
cd mobile
flutter build web --release --dart-define=API_BASE_URL=http://localhost:5000/api/v1
python -m http.server 8081 --bind 127.0.0.1 --directory build/web
```

Open `http://localhost:8081` in two windows (one normal, one incognito) to be the client and the photographer at the same time. Rebuild after code changes and reload the page.

### Admin dashboard

```bash
cd backend && node scripts/bootstrap-production-admin.js   # once: creates the admin (ADMIN_EMAIL / ADMIN_PASSWORD)
cd ../frontend
npm install
npm run dev                                                 # http://localhost:3000/login -> /admin/dashboard
```

Only admin accounts can sign in here; clients and photographers use the mobile app. Change the admin password immediately on any shared database.

### AI service (optional)

```bash
cd ai-service
python -m venv .venv && source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
curl http://localhost:8000/health
```

If it is not running, the backend skips image analysis and everything else keeps working.

Startup takes about 25 s: it loads the YOLO model and runs one warm-up analysis, so the first real request is fast (`/health` answers once it is ready). If the service was down, the backend notices within a few seconds that it is back. Mood board photos uploaded while it was down are analysed automatically the next time the board is opened.

---

## Trying It Out (Demo Accounts, Test Cards, Seed Data)

**Log in without typing anything (development only).** With `DEMO_CLIENT_EMAIL`, `DEMO_PHOTOGRAPHER_EMAIL` and `DEMO_ACCOUNTS_PASSWORD` set in `backend/.env`, the backend creates both accounts on start (the photographer gets a complete, verified profile), and the login screen shows a **Quick demo login** card with *Photographer* and *Client* buttons. Add `DEMO_FREELANCER_EMAIL` (and optionally `DEMO_FREELANCER_NAME`) for a third, *Freelancer* button: a verified photographer whose profile role is freelancer, so the demo photographer can find it under *Hire freelancers*, invite it to a booking, and you can accept the invitation as the freelancer. The app never holds the password: the development server issues the session (`POST /api/v1/auth/demo-login`). The card is hidden, and the endpoint answers 404, whenever `NODE_ENV=production` or `DEMO_LOGIN_ENABLED=false`.

**Seed realistic users.** 50 users with Pakistani names (26 clients, 12 contractors, 12 freelancers), complete verified photographer profiles and availability. Non-destructive; re-running updates the same accounts:

```bash
cd backend
node seed.js            # dry run
node seed.js --apply    # write to MONGODB_URI (new accounts get SEED_USER_PASSWORD)
```

Seeded accounts are flagged `isSeedAccount` and never receive email.

**Seed demo reviews.** Gives every verified photographer 3–7 believable reviews from the seeded clients. Each review sits on its own past, completed booking, with varied ratings, events and wording; ratings are recomputed:

```bash
node scripts/seed-reviews.js            # dry run: prints the reviews it would add
node scripts/seed-reviews.js --apply    # write (re-running skips photographers that already have them)
node scripts/seed-reviews.js --remove   # take out exactly what it added, before launch
```

The shared development database already has these (127 reviews across 25 photographers, added December 2026). Remove them before real users arrive. To remove the old `@demo.com` mock data: `node scripts/remove-demo-data.js --apply` (backs up first; restore with `scripts/restore-demo-data.js`).

**Paying without real money.** With `PAYMENTS_MODE=demo`, the pay sheet takes these Stripe test cards (any future expiry, any CVC):

| Card | Result |
|---|---|
| `4242 4242 4242 4242` | Succeeds (held in escrow until the client releases it) |
| `4000 0000 0000 0002` | Declined |
| `4000 0000 0000 9995` | Insufficient funds |
| `4000 0000 0000 0069` | Expired card |

**A full walk-through with two windows:**
1. Photographer: complete the profile (the app's guide lists what's missing). Client: find them on the home feed and request a booking.
2. Photographer: accept it. The client's bookings list updates live.
3. Either side: open the booking → **Request a new date or time**. The other side accepts or declines.
4. Client: **Payment Ledger** → pay in full or in parts with `4242 4242 4242 4242`, then **Release** the escrow.
5. Photographer: deliver photos and/or **Mark as completed**. Client: leave a review on the booking, or on the photographer's **Reviews** tab.

---

## Running the Tests

Backend tests are plain Node scripts (`node:test` or a small custom runner), **not Jest**. They need a MongoDB they may write to. **Never point them at a shared database.**

```bash
# any throwaway local mongod works
mongod --dbpath /tmp/pixelmatch-test --port 27017

cd backend
MONGODB_URI=mongodb://127.0.0.1:27017/pixelmatch_test \
MONGO_URI=mongodb://127.0.0.1:27017/pixelmatch_test \
NODE_ENV=test PAYMENTS_MODE=mock \
npm test                                          # every file listed in scripts/run-test-suite.js
node tests/booking_lifecycle_feedback.test.js     # or one file
```

On Windows PowerShell set the variables with `$env:MONGODB_URI="..."` first. If you have no `mongod`, the `mongodb-memory-server` package downloads one into `backend/node_modules/.cache/mongodb-memory-server/` that you can start the same way. New test files must be added to `scripts/run-test-suite.js`.

Mobile: `cd mobile && flutter analyze lib`. Admin dashboard: `cd frontend && npm run build` (type-checks, then builds).

---

## API Reference

All routes are under `/api/v1` (`backend/routes/index.js`). Request bodies are validated with zod in `middleware/validate.middleware.js`.

| Prefix | Domain | Main operations |
|---|---|---|
| `/health`, `/ready` | Health | Status and database connection |
| `/auth` | Accounts | Sign-up with OTP, login, refresh, logout, password reset, Google sign-in, dev-only demo login (`/demo-login`) |
| `/users` (alias `/user`) | Users | Profile, avatar, follow/unfollow, active mode |
| `/photographers` | Photographers | Feed/search, profile, portfolio, packages, equipment, availability, verification, completeness |
| `/bookings` | Bookings | Create, status changes, reschedule (`POST /:id/reschedule`, `PATCH /:id/reschedule/respond`), freelancer invites/assignment, album |
| `/freelancers` | Freelancer invitations | Search freelancers, invite, respond to invitations |
| `/chat` | Chat | Conversations, messages, attachments, read receipts |
| `/payments` | Payments | Create (full or instalment), demo-confirm, history and balance, release/refund escrow, proofs, Stripe webhook |
| `/reviews` | Booking reviews | Verified review after a completed booking; per-booking and per-photographer lists |
| `/testimonials` | Profile reviews | Anyone signed in reviews a photographer (one each, editable); admin hides/approves |
| `/notifications` | Notifications | List, unread count, mark read |
| `/complaints` | Disputes | File and track complaints; admin resolution |
| `/categories` | Taxonomy | Photography categories (admin writes) |
| `/albums` | Albums | Upload, AI sorting, delivery, watermarked gallery |
| `/moodboards` | Mood boards | Per-booking boards and images |
| `/posts` | Social feed | Posts, likes, comments |
| `/print-store` | Print store | Products and order inquiries |
| `/locations` | Locations | Countries, states, cities |
| `/ai` | AI | Recommendations and image analysis (via ai-service) |
| `/admin` | Admin | Users, verification, analytics, moderation |

---

## Real-Time Events

Socket.IO, authenticated with the access token. Each user is in room `user:<userId>`.

| Event | Sent to | When |
|---|---|---|
| `message_received`, `inbox:update` | conversation members | new chat message |
| `conversation:delivered`, `conversation:read`, `conversation:typing`, `presence:update` | conversation members | receipts, typing, online status |
| `booking:update` | client and photographer | any booking event (created, accepted, cancelled, rescheduled, ...) |
| `payment_update` | payer and payee | payment created or changed |
| `notification:new` | recipient | any new in-app notification |
| `feed:update` | everyone (profile ids only) | a photographer's public profile, rating or verification changed |

The mobile app reloads affected screens quietly on these events, on reconnect and when it returns to the foreground.

---

## Mobile App Structure

| Screen (`mobile/lib/screens/`) | What it does |
|---|---|
| `splash_onboarding_screen` | First launch and intro |
| `auth_screen` | Login, sign-up with OTP, Google sign-in, quick demo login (dev) |
| `forgot_password_screen` | Password reset by OTP |
| `main_navigation_screen` | Bottom navigation shell |
| `home_screen` | Live photographer feed with categories and filters |
| `search_screen`, `search_filter_dialog` | Search and filters |
| `photographer_profile_screen` | Profile: portfolio, gear, calendar, reviews; booking sheet; own-profile editing |
| `bookings_screen` | Bookings list (Pending / Active / Completed / Cancelled), accept/decline/cancel |
| `booking_details_screen` | Status, allowed actions, reschedule requests, mood board, album, payments, review |
| `reschedule_booking_screen` | Propose a new date, time and duration |
| `booking_payments_screen` | Per-booking ledger: pay (instalments), release, refund, proofs |
| `payment_history_screen` | All payments with totals (coming to you, you still owe) |
| `album_delivery_screen`, `album_gallery_screen` | Photographer uploads/delivers; client views the album |
| `mood_board_screen` | Mood board for a booking |
| `chat_inbox_screen`, `chat_screen` | Conversations and real-time chat |
| `notifications_screen` | Notifications (live) |
| `complaint_screen` | File a complaint about a booking |
| `connections_screen` | Followers and following |
| `create_post_screen`, `post_detail_screen` | Social posts |
| `print_store_screen` | Print store |
| `user_profile_screen` | Account settings, mode switch |

---

## Admin Dashboard Data Flow

```
Page / component  →  hook (state, React Query, sockets)  →  api/ or services/ module (Axios)  →  backend
```

Components render only; hooks hold state and side effects; service modules make one API call each; Zustand holds the signed-in session. Details: [frontend/ARCHITECTURE.md](./frontend/ARCHITECTURE.md).

---

## Security Model

| Mechanism | Implementation |
|---|---|
| Authentication | Short-lived JWT access token plus a refresh token returned in the JSON body; the active refresh token is stored on the user and rotated, so it can be revoked. The access token is also set as an httpOnly `token` cookie. The admin web app keeps tokens in localStorage |
| Authorization | Role middleware (`authenticate`, `isPhotographer`, `isAdmin`, ...) on protected routes; ownership checks in controllers |
| Input handling | zod request validation, express-mongo-sanitize plus a NoSQL sanitizer, helmet headers, upload type/size checks (file-type, Sharp) |
| Brute force | express-rate-limit on auth routes; 15-minute lockout after 5 failed logins |
| Production guard | `config/validate-production-config.js` refuses to boot in production with weak or missing secrets; demo payments and demo login are refused in production |
| Secrets | Only in `.env` files (git-ignored). Never commit `backend/.env` |

---

## Deployment

- Guide: [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) (MongoDB Atlas, Render for backend + AI service via `render.yaml`, Vercel for the admin dashboard via `vercel.json`, Cloudinary, Stripe).
- Operations: [docs/RUNBOOK.md](./docs/RUNBOOK.md). Index check: `node backend/scripts/verify-atlas-indexes.js`. Smoke test: `node backend/scripts/smoke-test.js`.

---

## Troubleshooting

Run `cd backend && npm run doctor` first: it checks Node, `.env`, the database connection, ports and tools, and prints the fix for each problem.

| Symptom | Cause and fix |
|---|---|
| App shows "Failed to fetch" / "connection refused" everywhere | Backend not running or crashed (a syntax error stops nodemon). Check the backend terminal; `curl http://localhost:5000/api/v1/health` |
| Health returns 503 "Database not connected" | MongoDB unreachable. Atlas: add your IP under Network Access, check internet/VPN, then restart the backend (type `rs` in the nodemon terminal) |
| Changed `backend/.env` but nothing changed | nodemon does not watch `.env`. Type `rs` in the nodemon terminal or restart it |
| `EADDRINUSE :5000` | A backend is already running. Use it, or stop it first |
| Android phone can't log in | Run `adb reverse tcp:5000 tcp:5000` (each time the phone reconnects), or use `run_mobile.bat` |
| Payment fails with a Stripe error | `PAYMENTS_MODE` is `test`/`live` (or unset) without Stripe keys. Use `PAYMENTS_MODE=demo` locally |
| "This account does not have a password set" after signing up with email | Accounts created before commit `0daf488` lost their password at sign-up (bug, fixed). Use **Forgot password** once to set it again |
| Forgot password: "Verification code has expired or does not exist" for a code you just received, or "No account with this email exists in the database this development server uses" | The backend you are testing against has no account with that email, so it never created a code. Usual cause: your backend uses its **own** database (`docker compose up` starts an empty MongoDB) while the account lives in the shared one; the code you typed came from somewhere else (an older email, a sign-up code). Sign up on this backend, use a demo login, or point `MONGODB_URI` at the database that has the account. Also pull and rebuild: builds from before this fix say "code sent" either way |
| Sign-up or password-reset code never arrives | The backend can't send email: `SMTP_USER`/`SMTP_PASS` are empty or wrong (`npm run doctor` logs in to the mail server and tells you which). In development the code is printed in the **backend terminal** (`[AUTH OTP GENERATED]` / `[AUTH RESET CODE]`) and the app says so. Gmail needs a 16-character App Password. Seeded accounts never get email (made-up addresses) |
| Album photo sorting is slow or says it is waiting | Groq's free tier allows about 7,000 input tokens a minute, roughly 3 photos a minute. Sorting waits and continues by itself (a 50-photo album takes about 15 minutes); photos are not marked failed. For more speed use a paid Groq tier or add fallback providers (`PHOTO_CLASSIFIER_FALLBACK_1_API_KEY`, `..._MODEL`, `..._BASE_URL`) |
| Uploads or emails fail | A Cloudinary/SMTP key is set but wrong. Fix it or leave it empty to use local uploads / console OTP codes |
| No "Quick demo login" buttons | `DEMO_*` values missing, or `NODE_ENV` is not `development`. Ask the team for the values |
| Admin can't log in to the mobile app | Expected: admins use the web dashboard at http://localhost:3000 |
| `npm install` warns about the engine | Use Node 22 (`nvm use`) |
| Flutter web build shows a blank page for a long time | Use the release build + `python -m http.server` (see Running Each Part) |

---

## License

Copyright (c) 2026 PixelMatch. All rights reserved.
