# Phase 3 Implementation Report — Release Blockers

Date: 2026-10-18

## Completed

### Authentication / OAuth

- Replaced Google callback URL access and refresh tokens with a 64-character, two-minute, single-use server-side authorization code.
- Added `POST /auth/oauth/exchange` to atomically consume the code and issue rotated application tokens.
- Added redirect allowlisting for configured web origins and the mobile `pixelmatch://` scheme.
- Updated the React root OAuth flow to exchange the code instead of reading tokens from the URL.

### Payments

- Added explicit `PAYMENTS_MODE` values: `live`, `test`, and `mock`.
- Production rejects `test` and `mock` modes.
- Test child processes are explicitly isolated to `NODE_ENV=test` and `PAYMENTS_MODE=test`, preventing accidental real Stripe calls during tests.

### AI and deployment

- AI service host-only values are normalized to HTTPS in production, fixing Render host values without a scheme.
- Removed hard-coded JWT secrets from Docker Compose.
- Docker Compose now uses `MONGODB_URI`, internal MongoDB networking, health checks, and secret-backed JWT variables.
- Render configuration now declares live payment mode and secret-managed Stripe/Firebase variables.
- Added fail-closed production startup validation for database, JWT, OAuth, Stripe, Firebase, SMTP, Cloudinary, AI, HTTPS, and CORS configuration.

### Mobile notifications

- Added `firebase_core` and `firebase_messaging`.
- Replaced fake FCM tokens with real Firebase token acquisition, permission handling, token refresh registration, foreground/background delivery, and tap routing.
- Fake tokens are available only with the explicit compile-time flag `--dart-define=ALLOW_FAKE_FCM=true`.

### Mobile release and OAuth

- Release builds now require `--dart-define=API_BASE_URL=https://...` and reject loopback/non-HTTPS API URLs.
- Flutter web and native deep links now consume the one-time OAuth code through the backend exchange endpoint.
- Added Android `pixelmatch://auth` intent handling and iOS URL-scheme registration.
- Render now declares `MONGODB_URI` and all required OAuth/SMTP/Firebase production variables, matching startup validation.

## Verification

- Backend fast gate: **11/11 passed**.
- Full backend suite: **14/14 test files passed**.
- Frontend TypeScript type-check: **passed**.
- Flutter dependency resolution: **passed**.
- Flutter analyze: **no issues found**.
- Frontend production build: **passed**.
- Production configuration fail-closed check: **passed**.

Flutter widget tests remain inconclusive in this workspace: the full suite and an individual Chrome test both exceeded three minutes without producing test output. The local environment exposes Windows/Chrome/Edge but no Android or iOS device/emulator. This requires a follow-up test-runner/device investigation before release approval.

## External actions still required

These cannot be safely fabricated in source code:

- Add real Firebase Android/iOS project configuration (`google-services.json`, iOS `GoogleService-Info.plist`, APNs setup).
- Set production Google OAuth credentials and HTTPS callback/allowlist values.
- Set live Stripe keys and webhook secret in the deployment secret store, then run Stripe test-mode/staging smoke tests.
- Set Firebase Admin, SMTP, Cloudinary, MongoDB, AI API key, and frontend/CORS production secrets in Render.
- Build and install Android/iOS release artifacts on real devices to verify push delivery and deep-link routing.
