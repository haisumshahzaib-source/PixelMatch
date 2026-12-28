# PixelMatch — Production Deployment Guide (T13.1, T13.5)

This guide provides an end-to-end walkthrough for deploying the complete PixelMatch platform to production in under 15 minutes across **MongoDB Atlas**, **Render**, **Vercel**, **Cloudinary**, and **Stripe**.

---

## 1. System Architecture & Topology

```
                       ┌──────────────────────────────────────────────┐
                       │               CLIENT BROWSERS                │
                       │     (Landing Page & Admin Web Dashboard)     │
                       └──────────────────────┬───────────────────────┘
                                              │ HTTPS
                                              ▼
                                   ┌──────────────────────┐
                                   │    Vercel Edge CDN   │
                                   │   (React / Vite SPA) │
                                   └──────────────────────┘
                                              │
                      ┌───────────────────────┴───────────────────────┐
                      │ API & WebSocket Calls                         │
                      ▼                                               ▼
┌──────────────────────────────────────┐             ┌────────────────────────────────┐
│      Render Web Service (PaaS)       │             │   Render Docker Service (PaaS) │
│      pixelmatch-backend (Node 22)    │◄───HTTP────►│  pixelmatch-ai-service (FastAPI)│
│  - REST API & Socket.IO Engine       │             │  - YOLOv8 Tagging & OpenCV     │
│  - JWT RBAC, Security & Rate Limiting│             └────────────────────────────────┘
└──────────────────┬───────────────────┘
                   │
      ┌────────────┼───────────────────────────┬──────────────────────┐
      │            │                           │                      │
      ▼            ▼                           ▼                      ▼
┌───────────┐┌──────────────┐          ┌──────────────┐       ┌───────────────┐
│  MongoDB  ││  Cloudinary  │          │ Stripe Engine│       │ Firebase / FCM│
│   Atlas   ││ Secure Media │          │ Escrow/Ledger│       │ Mobile Push   │
└───────────┘└──────────────┘          └──────────────┘       └───────────────┘
```

---

## 2. Infrastructure Prerequisites

| Component | Target Platform | Recommended Tier | Health Check Path |
| :--- | :--- | :--- | :--- |
| **Backend API Engine** | Render Web Service | Standard (Node 22) | `/health`, `/ready` |
| **AI Computer Vision Service**| Render Docker Service | Standard (Python 3.11)| `/health` |
| **Admin Web Dashboard** | Vercel Edge Hosting | Pro / Hobby (Vite SPA)| `/` |
| **Primary Database** | MongoDB Atlas | M10+ Replica Set | Direct MongoDB Wire Protocol |
| **Asset Storage & CDN** | Cloudinary | Media / Plus | HTTPS Signed API |
| **Payment Gateway** | Stripe | Live / Sandbox | Webhook HMAC Signatures |
| **Push Notifications** | Firebase Cloud Messaging (FCM)| Blaze Plan | Service Account Key |

---

## 3. Step-by-Step Deployment Instructions

### Step 1: MongoDB Atlas Configuration

1. **Create Database User**:
   - In MongoDB Atlas Console, navigate to **Security** -> **Database Access**.
   - Create a dedicated user (e.g. `pixelmatch_app_user`) with `readWriteAnyDatabase` or scoped to the `pixelmatch` database.
2. **Network Access**:
   - Navigate to **Security** -> **Network Access**.
   - Add IP Access: For PaaS environments like Render with dynamic IP egress, allow `0.0.0.0/0` (secured via strong 32+ character database credentials).
3. **Run Index Verification & Migration**:
   - Run the automated schema index verification script to ensure all compound, 2dsphere geospatial, and unique indices exist:
     ```bash
     cd backend
     node scripts/verify-atlas-indexes.js
     ```
   - This verifies 24 collections including `PhotographerProfile` (`location.geo` 2dsphere), `Booking` (`confirmedSlotKeys` unique sparse), `SlotHold`, `Payment`, and `LedgerEntry`.

---

### Step 2: Cloudinary Media Storage Setup

1. Log in to [Cloudinary Console](https://cloudinary.com/console).
2. Note your **Cloud Name**, **API Key**, and **API Secret**.
3. Under **Settings** -> **Upload**:
   - Ensure unsigned uploads are disabled for sensitive delivery folders.
   - Set up the four standard storage namespaces:
     - `pixelmatch/albums/`: Watermarked client previews & full-resolution ZIP deliverables.
     - `pixelmatch/moodboards/`: Client reference images analyzed by the AI service.
     - `pixelmatch/portfolios/`: Photographer work showcases.
     - `pixelmatch/verification/`: ID proofs and CNIC documents (strictly restricted).

---

### Step 3: Stripe Payment Gateway Setup

1. In [Stripe Dashboard](https://dashboard.stripe.com/):
   - Retrieve `STRIPE_PUBLISHABLE_KEY` and `STRIPE_SECRET_KEY`.
2. Configure Webhook:
   - Go to **Developers** -> **Webhooks** -> **Add destination**.
   - URL: `https://<YOUR_RENDER_BACKEND_URL>/api/v1/payments/webhook`
   - Events to listen:
     - `payment_intent.succeeded`
     - `payment_intent.payment_failed`
     - `charge.refunded`
   - Retrieve `STRIPE_WEBHOOK_SECRET` (`whsec_...`).

---

### Step 4: Backend & AI Microservice Deployment (Render)

PixelMatch includes a declarative Infrastructure-as-Code blueprint in [`render.yaml`](../render.yaml).

1. Connect your GitHub repository to [Render Dashboard](https://dashboard.render.com/).
2. Select **Blueprints** -> **New Blueprint Instance**.
3. Select the PixelMatch repository. Render reads [`render.yaml`](../render.yaml) and provisions:
   - `pixelmatch-backend`: Web service running `node server.js` from `/backend`.
   - `pixelmatch-ai-service`: Docker web service running FastAPI from `/ai-service`.
4. Fill in the synchronized environment variables in the Render dashboard:
   - `MONGODB_URI`: Atlas connection string (`mongodb+srv://...`).
   - `FRONTEND_URL`: `https://admin.pixelmatch.com` (or Vercel URL).
   - `CORS_ORIGINS`: Comma-separated allowed origins (e.g., `https://admin.pixelmatch.com,https://pixelmatch.vercel.app`).
   - `AI_SERVICE_API_KEY`: High-entropy shared secret.
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PUBLISHABLE_KEY`.
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: Full serialized JSON string of the Firebase service account.
   - `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`.
5. Click **Apply**. Services will build and pass health checks at `/health`.

---

### Step 5: Web Frontend Deployment (Vercel)

The web frontend is the admin dashboard (React + Vite), pre-configured with [`frontend/vercel.json`](../frontend/vercel.json). It builds into `frontend/dist`, which Vercel's Vite preset publishes (the root `vercel.json` does the same if you deploy from the repository root instead).

1. In [Vercel Dashboard](https://vercel.com/):
   - Click **Add New** -> **Project**.
   - Import the PixelMatch GitHub repository.
   - Set **Root Directory** to `frontend`.
   - Framework Preset: `Vite` (Node.js version 22.x under Settings -> General).
2. Configure Environment Variables:
   - `VITE_API_BASE_URL`: `https://<YOUR_RENDER_BACKEND_URL>/api/v1`
   - `VITE_SOCKET_URL`: `https://<YOUR_RENDER_BACKEND_URL>`
3. Click **Deploy**. Vercel will build the production bundle and route all SPA paths through `index.html`.

---

### Step 6: Database Bootstrap (Admin & Catalogs)

Once the backend is live, run the non-destructive production bootstrap:
```bash
cd backend
# Sets up admin@pixelmatch.com and default photography categories
node scripts/bootstrap-production-admin.js
```

---

### Step 7: Post-Deployment Smoke Test Validation

Verify that all production systems are healthy, authenticated, and executing correctly:
```bash
cd backend
API_URL=https://<YOUR_RENDER_BACKEND_URL> node scripts/smoke-test.js
```
The test suite verifies:
- `/health` and `/ready` endpoints (HTTP 200).
- OWASP security response headers (`X-Content-Type-Options`, `X-Frame-Options`).
- Public category catalog.
- Photographer discovery and availability search.
- Administrator authentication and dashboard KPI analytics.

---

## 4. Mobile App Build & Distribution

For the Flutter mobile application (`mobile/lib`):
1. Update `mobile/lib/core/constants/api_constants.dart` with your production backend URL:
   ```dart
   static const String baseUrl = 'https://<YOUR_RENDER_BACKEND_URL>/api/v1';
   static const String socketUrl = 'https://<YOUR_RENDER_BACKEND_URL>';
   ```
2. Build release artifacts:
   ```bash
   cd mobile
   flutter build apk --release
   flutter build appbundle --release
   ```
