# Architectural Decisions Needed

## DEC-01: Dual Route Mounting (`/api/v1` and `/api`) in Backend
- **Location:** `backend/server.js:82-83`
- **Context:** Both `app.use("/api/v1", routes);` and `app.use("/api", routes);` are currently mounted. The primary mobile API client and frontend Vite config use `/api/v1`.
- **Options:**
  1. **Option A (Recommended):** Keep dual mount indefinitely as a backwards-compatible alias so existing scripts or clients using `/api/*` continue to function without disruption.
  2. **Option B:** Deprecate and remove `/api` alias, standardizing strictly on `/api/v1/*`.
- **Current Status:** Dual mount is preserved per rule "do not remove without explicit decision".

---

## DEC-02: Stray Non-Admin Web UI in `frontend/src`
- **Location:** `frontend/src/` (`pages/client`, `pages/photographer`, `features/booking`, `features/chat`, `features/reviews`, `features/printStore`, `features/profile`)
- **Context:** Platform architecture decision dictates that **Web is Admin-only**, while **Flutter Mobile is for End User / Contractor / Freelancer**. However, `frontend/src` retains full client/photographer page implementations and layouts.
- **Reachability Catalog:**
  - `/` (Home landing page) -> Reachable publicly
  - `/login` & `/signup` -> Reachable publicly (currently permits non-admin login if not restricted)
  - `/client/*` -> Client dashboard, bookings, search, favorites (Reachable via URL routing)
  - `/photographer/*` -> Photographer dashboard, portfolio, availability, equipment (Reachable via URL routing)
  - `/chat` -> Real-time chat UI (Reachable via URL routing)
  - `/print-store` -> Print store UI (Reachable via URL routing)
  - `/admin/*` -> Protected admin dashboard, users, photographers, bookings, complaints, analytics (Only accessible to `admin` role)
- **Options:**
  1. **Option A (Recommended):** Keep existing non-admin web pages as unlinked/unsupported artifacts or internal previews, and add a router guard on `/login` that rejects non-admin users with a clear alert: *"Web portal is reserved for Platform Administrators. Clients and Photographers, please use the PixelMatch Mobile App."*
  2. **Option B:** Redirect all non-admin routes (`/client/*`, `/photographer/*`, `/chat`, `/print-store`) to a dedicated landing page: `"Download the PixelMatch Mobile App"`.
  3. **Option C:** Strip out non-admin web code completely after confirmation.
- **Current Status:** Preserved without deletion per prompt mandate.
