# PixelMatch Admin Dashboard

React 18 + Vite 5 web app for **administrators only**: photographer verification, users, categories, testimonials, complaints and analytics. Clients and photographers use the Flutter app in `../mobile`; their web routes redirect there.

Requires Node.js 22+ (see the root `.nvmrc`) and the backend running on port 5000.

```bash
npm install
npm run dev          # http://localhost:3000, proxies /api to http://localhost:5000
npm run type-check   # tsc --noEmit
npm run lint
npm run build        # type-check + production build into dist/
npm run preview      # serve dist/ locally
```

Sign in at http://localhost:3000/login with an admin account. Create one once with:

```bash
cd ../backend && node scripts/bootstrap-production-admin.js   # uses ADMIN_EMAIL / ADMIN_PASSWORD
```

Environment: see `.env.example` (only `VITE_API_BASE_URL` and `VITE_SOCKET_URL`). Structure and data flow: [ARCHITECTURE.md](./ARCHITECTURE.md). Whole-project setup: [../README.md](../README.md).
