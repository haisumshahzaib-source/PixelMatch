/**
 * AppRouter — Central Route Configuration
 *
 * Organises all routes with lazy loading for code splitting.
 * Auth routes: public (no token required)
 * App routes: protected (require valid token)
 *
 * Add new routes in their respective section below.
 */

import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
import apiClient, { STORAGE_KEYS } from '@/api/axiosClient';

// ─── Lazy-loaded screens ──────────────────────────────────────────────────────

// Auth Flow
const SplashScreen       = lazy(() => import('@/features/auth/SplashScreen'));
const OnboardingCarousel = lazy(() => import('@/features/auth/OnboardingCarousel'));
const LoginPage          = lazy(() => import('@/features/auth/LoginPage'));
const SignupPage         = lazy(() => import('@/features/auth/SignupPage'));
const PublicLandingPage  = lazy(() => import('@/features/landing/PublicLandingPage'));

// Admin Flow
const AdminComplaintsPage   = lazy(() => import('@/features/admin/AdminComplaintsPage'));
const AdminAnalyticsPage    = lazy(() => import('@/features/admin/AdminAnalyticsPage'));
const AdminDashboardPage    = lazy(() => import('@/features/admin/AdminDashboardPage'));
const AdminUsersPage        = lazy(() => import('@/features/admin/AdminUsersPage'));
const AdminCategoriesPage   = lazy(() => import('@/features/admin/AdminCategoriesPage'));
const AdminBookingsPage     = lazy(() => import('@/features/admin/AdminBookingsPage'));
const AdminPaymentsPage     = lazy(() => import('@/features/admin/AdminPaymentsPage'));
const PhotographerVerificationPage       = lazy(() => import('@/features/admin/PhotographerVerificationPage'));
const PhotographerVerificationDetailPage = lazy(() => import('@/features/admin/PhotographerVerificationDetailPage'));

// Placeholder / 404
const NotFound = lazy(() =>
  Promise.resolve({
    default: () => (
      <div className="min-h-screen bg-bg-base flex items-center justify-center">
        <div className="text-center">
          <p className="text-h1 font-bold text-text-primary">404</p>
          <p className="text-body text-text-muted mt-2">Page not found.</p>
        </div>
      </div>
    ),
  }),
);

// ─── Guards ───────────────────────────────────────────────────────────────────

/** End-user web routes are restricted to the mobile app */
const EndUserWebRedirect: React.FC = () => (
  <Navigate to="/login?error=Access%20restricted%3A%20Client%20and%20freelancer%20features%20are%20hosted%20exclusively%20on%20the%20PixelMatch%20mobile%20app." replace />
);

/** Server-verified admin route guard (Web is for Admin ONLY) */
const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
  const [isVerifying, setIsVerifying] = React.useState(true);
  const [isAuthorized, setIsAuthorized] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    if (!token) {
      setIsVerifying(false);
      return;
    }
    apiClient.get('/auth/me')
      .then((res) => {
        if (!active) return;
        const user = res.data?.data || res.data?.user;
        if (user && user.role === 'admin') {
          setIsAuthorized(true);
          localStorage.setItem(STORAGE_KEYS.USER_ROLE, 'admin');
          localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
        } else {
          setIsAuthorized(false);
          localStorage.clear();
        }
      })
      .catch(() => {
        if (!active) return;
        setIsAuthorized(false);
        localStorage.clear();
      })
      .finally(() => {
        if (active) setIsVerifying(false);
      });

    return () => { active = false; };
  }, [token]);

  if (!token) return <Navigate to="/login" replace />;
  if (isVerifying) return <PageLoader />;
  if (!isAuthorized) {
    return <Navigate to="/login?error=Access%20restricted%3A%20The%20web%20dashboard%20is%20for%20administrators%20only.%20Please%20use%20the%20PixelMatch%20mobile%20app." replace />;
  }
  return <>{children}</>;
};

/** Handles root route /: consumes OAuth query params and forwards directly to app */
const RootRedirect: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [oauthState, setOauthState] = useState<'idle' | 'loading' | 'error'>('idle');
  const oauthCode = searchParams.get('code');
  const error = searchParams.get('error');

  useEffect(() => {
    if (!oauthCode || oauthState !== 'idle') return;
    setOauthState('loading');
    apiClient.post('/auth/oauth/exchange', { code: oauthCode })
      .then(({ data }) => {
        const accessToken = data?.tokens?.accessToken;
        const refreshToken = data?.tokens?.refreshToken;
        const user = data?.data?.user;
        if (!accessToken || !user) throw new Error('Invalid OAuth exchange response');
        localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
        if (refreshToken) localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);
        localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
        if (user.role) localStorage.setItem(STORAGE_KEYS.USER_ROLE, user.role);
        setOauthState('idle');
      })
      .catch(() => setOauthState('error'));
  }, [oauthCode, oauthState]);

  if (oauthCode && oauthState === 'loading') return <PageLoader />;
  if (oauthCode && oauthState === 'error') {
    return <Navigate to="/login?error=OAuth%20sign-in%20failed%20or%20the%20code%20expired" replace />;
  }

  if (oauthCode && oauthState === 'idle' && localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN)) {
    const role = localStorage.getItem(STORAGE_KEYS.USER_ROLE);
    if (role === 'admin') return <Navigate to="/admin/dashboard" replace />;
    localStorage.clear();
    return <Navigate to="/login?error=Access%20restricted" replace />;
  }

  if (error) {
    return <Navigate to={`/login?error=${encodeURIComponent(error)}`} replace />;
  }

  const storedToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
  if (storedToken) {
    const role = localStorage.getItem(STORAGE_KEYS.USER_ROLE);
    if (role === 'admin') return <Navigate to="/admin/dashboard" replace />;
    localStorage.clear();
    return <Navigate to="/login?error=Access%20restricted%3A%20The%20web%20dashboard%20is%20for%20administrators%20only.%20Please%20use%20the%20PixelMatch%20mobile%20app." replace />;
  }

  // DEC-14: Public marketing web landing page for non-admin visitors
  return <PublicLandingPage />;
};

// ─── Full-page loading fallback ───────────────────────────────────────────────

const PageLoader: React.FC = () => (
  <div className="min-h-screen bg-bg-base flex items-center justify-center" aria-label="Loading page">
    <div className="w-10 h-10 rounded-xl flex items-center justify-center animate-pulse"
         style={{ background: 'linear-gradient(135deg, #3B7EF6 0%, #7C3AED 100%)' }}
         aria-hidden="true" />
  </div>
);

// ─── Router ───────────────────────────────────────────────────────────────────

const AppRouter: React.FC = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* ── Splash ──────────────────────────────────────────────── */}
        <Route path="/splash"      element={<SplashScreen />} />

        {/* ── Onboarding ──────────────────────────────────────────── */}
        <Route path="/onboarding"  element={<OnboardingCarousel />} />

        {/* ── Auth ────────────────────────────────────────────────── */}
        <Route path="/login"    element={<LoginPage />} />
        <Route path="/register" element={<SignupPage />} />

        {/* ── Root redirect ───────────────────────────────────────── */}
        {/* Preserves OAuth parameters or routes to splash / home */}
        <Route path="/" element={<RootRedirect />} />

        {/* ── Protected placeholders (batches 2–N) ─────────────────  */}
        {/*
          TODO: Replace each Navigate below with the real lazy-loaded page
          once each batch is built.

          <Route path="/home"    element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
          <Route path="/photographers" element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
          <Route path="/messages" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
          <Route path="/profile"  element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        */}
        {/* ── End-User Routes: Restricted to Mobile App ──────────── */}
        <Route path="/home"                          element={<EndUserWebRedirect />} />
        <Route path="/photographers"                 element={<EndUserWebRedirect />} />
        <Route path="/photographer/dashboard"        element={<EndUserWebRedirect />} />
        <Route path="/photographer/edit"             element={<EndUserWebRedirect />} />
        <Route path="/photographer/:id"              element={<EndUserWebRedirect />} />
        <Route path="/profile"                       element={<EndUserWebRedirect />} />
        <Route path="/availability"                  element={<EndUserWebRedirect />} />
        <Route path="/availability/:photographerId"  element={<EndUserWebRedirect />} />
        <Route path="/bookings"                      element={<EndUserWebRedirect />} />
        <Route path="/bookings/new"                  element={<EndUserWebRedirect />} />
        <Route path="/booking/new"                   element={<EndUserWebRedirect />} />
        <Route path="/bookings/:id"                  element={<EndUserWebRedirect />} />
        <Route path="/messages"                      element={<EndUserWebRedirect />} />
        <Route path="/freelancers"                   element={<EndUserWebRedirect />} />
        <Route path="/reviews"                       element={<EndUserWebRedirect />} />
        <Route path="/notifications"                 element={<EndUserWebRedirect />} />
        <Route path="/payments"                      element={<EndUserWebRedirect />} />
        <Route path="/mood-board/:bookingId"         element={<EndUserWebRedirect />} />
        <Route path="/print-store"                   element={<EndUserWebRedirect />} />
        <Route path="/complaints"                    element={<EndUserWebRedirect />} />
        <Route path="/admin/dashboard"               element={<AdminRoute><AdminDashboardPage /></AdminRoute>} />
        <Route path="/admin/users"                  element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
        <Route path="/admin/categories"             element={<AdminRoute><AdminCategoriesPage /></AdminRoute>} />
        <Route path="/admin/bookings"               element={<AdminRoute><AdminBookingsPage /></AdminRoute>} />
        <Route path="/admin/payments"               element={<AdminRoute><AdminPaymentsPage /></AdminRoute>} />
        <Route path="/admin/complaints"            element={<AdminRoute><AdminComplaintsPage /></AdminRoute>} />
        <Route path="/admin/analytics"              element={<AdminRoute><AdminAnalyticsPage /></AdminRoute>} />
        <Route path="/admin/photographer-verification"     element={<AdminRoute><PhotographerVerificationPage /></AdminRoute>} />
        <Route path="/admin/photographer-verification/:id" element={<AdminRoute><PhotographerVerificationDetailPage /></AdminRoute>} />

        {/* ── 404 ────────────────────────────────────────────────── */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

export default AppRouter;
