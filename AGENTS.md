# AGENTS.md: working on PixelMatch

Read this before changing code. [README.md](./README.md) explains the product, setup and every environment variable; this file covers how to work in the repo without breaking things.

## Map

| Part | Folder | Start | Port |
|---|---|---|---|
| API + sockets | `backend/` | `npm run dev` (nodemon) | 5000 |
| Mobile app (clients + photographers) | `mobile/` | `flutter run -d chrome` | 8081 for a served web build |
| Admin dashboard (admins only) | `frontend/` | `npm run dev` | 3000 |
| AI service (optional) | `ai-service/` | `uvicorn main:app --port 8000` | 8000 |

Health: `curl http://localhost:5000/api/v1/health` (503 means the database is not connected).

Setup check: `cd backend && npm run doctor` (Node version, `.env`, database, ports, tools; read-only, never prints secrets). Run it first when anything about the environment looks wrong. Use Node 22 (`.nvmrc`).

## Golden rules

- **Never commit secrets.** `backend/.env` is git-ignored and holds the real database URI and the shared demo password; never print, copy or commit it. Also never commit `backend/public/uploads/**` (user uploads) or `mobile/pubspec.lock` changes that only come from a local Flutter SDK upgrade.
- **Never run tests against a shared database.** Always set `MONGODB_URI`/`MONGO_URI` to a throwaway local MongoDB (see Tests).
- **The server is the source of truth for rules.** Booking transitions live in `backend/utils/constants.js` (`BOOKING_TRANSITIONS`); the app only shows actions the server allows. When you add a rule, enforce it on the server and give a plain-English error message: the app shows `message` to people as-is.
- **Every write that the other person should see must reach them live.** Use the existing paths, don't invent new socket events unless needed:
  - booking changes: publish a `booking.*` event on `utils/eventBus.js`; `services/bookingRealtimeBridge.js` emits `booking:update` to both people;
  - notifications: just create a `Notification`; its post-save hook emits `notification:new`;
  - payments: emit `payment_update` to payer and payee rooms (`user:<id>`);
  - public photographer data: `PhotographerProfile`/`User` model hooks call `utils/feedBroadcast.js` (`feed:update`, ids only).
- **Mobile screens refresh quietly.** Pattern used across screens: listen on `ChatSocketService.instance.on...` streams, debounce ~400 ms, refetch with `silent: true` (no spinner), also refetch on app resume (`WidgetsBindingObserver`). Never show an empty state when a load failed: use `LoadErrorView` with Retry.

## Commands

### Backend tests (plain Node, not Jest)

```bash
# 1. throwaway MongoDB (any mongod; the cached one from mongodb-memory-server works):
#    backend/node_modules/.cache/mongodb-memory-server/mongod-*  --dbpath <empty temp dir> --port 27017 --bind_ip 127.0.0.1
# 2. run
cd backend
export MONGODB_URI=mongodb://127.0.0.1:27017/pixelmatch_test MONGO_URI=mongodb://127.0.0.1:27017/pixelmatch_test NODE_ENV=test PAYMENTS_MODE=mock
node tests/<file>.test.js          # one file (fast)
npm test                           # whole suite via scripts/run-test-suite.js (~10+ minutes)
```

- Register every new test file in `backend/scripts/run-test-suite.js`.
- Tests use `supertest` against `require("../server")` and sign JWTs with `JWT_ACCESS_SECRET`/`JWT_SECRET`. Clean up what you create in `after()`.
- A file can time out in the full suite when the machine is busy; rerun it alone before concluding it is broken.

### Mobile

```bash
cd mobile
flutter analyze lib                                   # must report no errors/warnings
flutter build web --release --dart-define=API_BASE_URL=http://localhost:5000/api/v1
python -m http.server 8081 --bind 127.0.0.1 --directory build/web   # then reload the browser
```

Release web builds take 3–6 minutes. Debug web builds can show a blank page for a long time; prefer the release build for manual testing with two browser windows (normal + incognito).

### Admin dashboard

```bash
cd frontend && npm run dev     # :3000, proxies /api to :5000
cd frontend && npm run build   # tsc --noEmit, then vite build into frontend/dist (what Vercel publishes)
```

## Pitfalls we have hit

- **nodemon restarts on `.js` changes but not on `.env` changes.** After editing `.env`, touch `backend/server.js` or restart. A syntax error in any backend file crashes nodemon, and the app then shows "Failed to fetch" everywhere.
- **Port 5000 already in use** usually means a backend is already running (often the developer's own nodemon). Use it instead of starting another.
- **Phones need `adb reverse tcp:5000 tcp:5000`** for debug builds (the app calls `127.0.0.1:5000`). "Connection refused" on login = backend down or no reverse.
- **Atlas DNS:** the backend forces DNS 8.8.8.8 and IPv4-first for `mongodb+srv` lookups; scripts in `backend/scripts/` do the same. A network blip can leave the backend running with the database disconnected (health 503): restart it.
- **Zod strips unknown fields.** A new request field does nothing until it is added to the schema in `backend/middleware/validate.middleware.js`.
- **Mongoose hooks don't run for raw `collection.insertOne`.** Seed scripts use raw inserts on purpose (to set past dates); call the matching recompute helpers yourself (e.g. `utils/photographerRating.js`).
- **Ratings:** never write `averageRating`/`totalReviews` directly; call `recomputePhotographerRating(userId)` so booking reviews and testimonials stay in one average.
- **Payments:** `PAYMENTS_MODE` unset means real Stripe *test* mode. Use `demo` locally (test cards, no Stripe account) and `mock` in tests. Instalments are opt-in (`installment: true`, minimum 10%).
- **Admins can't use the mobile app**, and the web app is admin-only. Clients/photographers test in the mobile app.
- **Deployment config must agree.** Node 22 everywhere (`.nvmrc`, `engines`, `backend/Dockerfile`, CI, `NODE_VERSION` in `render.yaml`). The admin build goes to `frontend/dist` (both `vercel.json` files publish it). `backend/.dockerignore` keeps `.env`, `node_modules` and uploads out of the image; keep it that way.
- **`.env.example` must boot as-is** (apart from `MONGODB_URI`): keep third-party keys empty, never `your_...` values, and `PAYMENTS_MODE=demo`. `config/dev-env-guard.js` ignores leftover placeholders in development.
- **Email codes:** `services/emailService.js` throws `EMAIL_NOT_CONFIGURED` when SMTP is empty. In `NODE_ENV=development` sign-up and reset codes are printed in the backend terminal. Never return a *reset* code in an API response (dev servers share the database, so that would allow taking over any account). "Verification code has expired or does not exist" for a fresh code means no reset code was stored for that email on *that* backend: almost always the account is in another database (e.g. docker compose's own empty MongoDB vs the shared one). In development Forgot password answers 404 "No account with this email…" for that case; production keeps the identical anti-enumeration reply, so don't extend the 404 beyond `NODE_ENV=development`.
- **Demo login** (`/auth/demo-login`) only exists outside production and only for the `DEMO_*` accounts. Don't widen it (no admin, no arbitrary emails).

## Conventions

- Backend: CommonJS, one controller per domain, `{ success, message, data }` responses, plain-English `message` on every error. Prefer existing helpers in `utils/` (booking time, balances, completeness, ratings) over re-deriving.
- Mobile: Provider for app state, `ApiClient` for HTTP, `ChatSocketService.instance` (singleton) for sockets, shared booking status labels/colours in `lib/shared/booking_status.dart`. Ask before destructive actions (confirm dialog), disable buttons while saving, show the server's message on failure, keep touch targets ≥ 44 px, label icons.
- Seed/demo data: `node seed.js` (users), `node scripts/seed-reviews.js` (reviews, `--remove` to undo), `node scripts/seed-avatars.js` (realistic AI-generated faces for seeded accounts only; keeps uploaded photos), `scripts/ensure-accounts.js` (demo accounts, runs on every start). All are idempotent and dry-run by default where they write.
- Commits: small, focused, message explains the user-visible change; end with the attribution line your tool requires.
