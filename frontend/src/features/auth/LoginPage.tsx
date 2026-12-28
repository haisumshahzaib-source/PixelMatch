/**
 * LoginPage — Authentication screen
 *
 * Layout:
 * - Mobile (< md): Full-screen dark form, PixelMatch logo top, form below.
 * - Desktop (≥ md): Split 50/50. Left panel = animated brand/quotes,
 *   Right panel = login form card.
 *
 * Features:
 * - Email/username + password with eye toggle
 * - "Forgot password" link
 * - Social login row (Google, Apple, Facebook)
 * - Admin accounts only (create one with backend/scripts/bootstrap-production-admin.js)
 * - React Query mutation wired to real /auth/login endpoint
 * - Loading state, API error display
 */

import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { STORAGE_KEYS } from '@/api/axiosClient';
import { login, getGoogleAuthUrl } from '@/api/auth.api';
import { useAuthContext } from '@/context/AuthContext';
import type { LoginPayload } from '@/types/auth.types';
import Button from '@/components/ui/Button';
import Input  from '@/components/ui/Input';

// ─── Rotating Quotes (left panel — desktop only) ──────────────────────────────

const QUOTES = [
  { text: 'Every frame tells a story. Find the one who tells yours.', author: 'PixelMatch' },
  { text: 'Great photography deserves the right partnership.', author: 'PixelMatch' },
  { text: 'Connecting vision with talent, one booking at a time.', author: 'PixelMatch' },
  { text: 'Your moment. Their expertise. Perfect together.', author: 'PixelMatch' },
];

const RotatingQuote: React.FC = () => {
  const [index, setIndex] = useState(0);

  React.useEffect(() => {
    const id = setInterval(() => setIndex((i) => (i + 1) % QUOTES.length), 4000);
    return () => clearInterval(id);
  }, []);

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={index}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.5 } }}
        exit={{   opacity: 0, y: -12, transition: { duration: 0.3 } }}
        className="text-center max-w-xs"
      >
        <p className="text-h2 font-semibold text-text-primary leading-snug">
          &ldquo;{QUOTES[index].text}&rdquo;
        </p>
        <p className="mt-3 text-caption text-text-muted uppercase tracking-widest">
          — {QUOTES[index].author}
        </p>
      </motion.div>
    </AnimatePresence>
  );
};

// ─── Quick admin login (local development only) ──────────────────────────────
// Default account made by backend/scripts/bootstrap-production-admin.js.
// Only present in `npm run dev` (or with VITE_QUICK_ADMIN_LOGIN=true), so a
// deployed build never ships these credentials.
const QUICK_ADMIN_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_QUICK_ADMIN_LOGIN === 'true';
const QUICK_ADMIN: LoginPayload | null = QUICK_ADMIN_ENABLED
  ? { emailOrUsername: 'admin@pixelmatch.com', password: 'Admin@12345' }
  : null;


// ─── Main Component ───────────────────────────────────────────────────────────

const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const authContext = useAuthContext();

  const [form, setForm] = useState<LoginPayload>({
    emailOrUsername: '',
    password:        '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  // If user already authenticated, redirect away from login
  useEffect(() => {
    const storedToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    const hasError = searchParams.get('error');
    if (storedToken && !hasError && !searchParams.get('token')) {
      const role = localStorage.getItem(STORAGE_KEYS.USER_ROLE);
      if (role === 'admin') {
        navigate('/admin/dashboard', { replace: true });
      } else {
        localStorage.clear();
        setFormError('Access restricted: The web dashboard is for administrators only. Please use the PixelMatch mobile app.');
      }
    }
  }, [navigate, searchParams]);
  useEffect(() => {
    const error = searchParams.get('error');
    if (error) {
      setFormError(decodeURIComponent(error));
      return;
    }

    const token = searchParams.get('token');
    const refreshToken = searchParams.get('refreshToken');
    const userParam = searchParams.get('user');

    if (token) {
      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, token);
      if (refreshToken) localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);

      let userObj: any = null;
      if (userParam) {
        try {
          userObj = JSON.parse(decodeURIComponent(userParam));
        } catch (e) {
          console.error('Failed to parse user param:', e);
        }
      }

      if (!userObj) {
        try {
          const base64Url = token.split('.')[1];
          const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
          const jsonPayload = decodeURIComponent(
            atob(base64)
              .split('')
              .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
              .join('')
          );
          userObj = JSON.parse(jsonPayload);
        } catch (e) {
          console.error('Failed to parse token payload:', e);
        }
      }

      if (userObj) {
        localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(userObj));
        if (userObj.role) {
          localStorage.setItem(STORAGE_KEYS.USER_ROLE, userObj.role);
        }
      }

      authContext.refreshSession();

      const role = userObj?.role;
      if (role === 'admin') {
        authContext.refreshSession();
        navigate('/admin/dashboard', { replace: true });
      } else {
        localStorage.clear();
        setFormError('Access restricted: The web dashboard is for administrators only. Please use the PixelMatch mobile app.');
      }
    }
  }, [searchParams, navigate, authContext]);

  // React Query mutation — wired to real backend
  const { mutate, isPending } = useMutation({
    mutationFn: login,
    onSuccess: (data) => {
      // Admin Web Gate (Owner Decision: Web dashboard is for Admin ONLY)
      const role = data.user?.role;
      if (role !== 'admin') {
        localStorage.clear();
        setFormError('Access restricted: The web dashboard is for administrators only. Please use the PixelMatch mobile app.');
        return;
      }
      authContext.refreshSession();
      navigate('/admin/dashboard', { replace: true });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })
          .response?.data?.message ?? 'Login failed. Please check your credentials.';
      setFormError(msg);
    },
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.emailOrUsername.trim() || !form.password) {
      setFormError('Please fill in all fields.');
      return;
    }
    mutate(form);
  };

  // One-click admin login: fill the form and submit immediately
  const handleQuickAdminLogin = () => {
    if (!QUICK_ADMIN || isPending) return;
    setFormError(null);
    setForm(QUICK_ADMIN);
    mutate(QUICK_ADMIN);
  };

  const handleGoogleLogin = () => {
    window.location.href = getGoogleAuthUrl();
  };

  // ─── Form Panel (shared mobile + desktop right) ───────────────────────────

  const FormPanel = (
    <div className="flex flex-col gap-6 w-full max-w-sm mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-h1 font-bold text-text-primary">Admin Portal</h1>
        <p className="mt-1 text-body-sm text-text-secondary">Sign in with authorized administrator credentials</p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input
          name="emailOrUsername"
          placeholder="Email or Username"
          type="text"
          autoComplete="username"
          value={form.emailOrUsername}
          onChange={handleChange}
          aria-label="Email or Username"
        />

        <Input
          name="password"
          placeholder="Password"
          isPassword
          autoComplete="current-password"
          value={form.password}
          onChange={handleChange}
          aria-label="Password"
        />

        {/* API / validation error */}
        {formError && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
            className="text-caption text-danger"
          >
            {formError}
          </motion.p>
        )}

        {/* Forgot password */}
        <div className="flex justify-end -mt-1">
          <Link
            to="/forgot-password"
            className="text-body-sm text-accent-blue hover:underline transition-colors"
          >
            Forgot Password?
          </Link>
        </div>

        <Button
          type="submit"
          variant="primary-blue"
          isLoading={isPending}
          id="login-submit-btn"
        >
          Log In
        </Button>

        {QUICK_ADMIN && (
          <button
            type="button"
            onClick={handleQuickAdminLogin}
            disabled={isPending}
            id="quick-admin-login-btn"
            className="w-full min-h-[44px] py-3 px-4 rounded-xl border border-dashed border-accent-blue/60 bg-accent-blue/10 hover:bg-accent-blue/20 transition-all text-body-sm font-semibold text-accent-blue disabled:opacity-60 active:scale-[0.98]"
          >
            Quick admin login
          </button>
        )}
      </form>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-border-subtle" />
        <span className="text-caption text-text-muted">or continue with</span>
        <div className="flex-1 h-px bg-border-subtle" />
      </div>

      {/* Social login (Google) */}
      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={handleGoogleLogin}
          className="w-full py-3.5 px-4 rounded-xl border border-border-subtle bg-bg-surface hover:bg-bg-surface-2 transition-all flex items-center justify-center gap-3 text-body-sm font-semibold text-text-primary shadow-sm active:scale-[0.98]"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          <span>Continue with Google</span>
        </button>
      </div>

      {/* Client/Freelancer notice */}
      <div className="p-3.5 rounded-xl border border-border-subtle bg-bg-surface-2/40 text-center">
        <p className="text-caption text-text-muted">
          Looking for Client or Freelancer services?
        </p>
        <p className="text-body-sm text-accent-blue font-medium mt-0.5">
          Please download and use the PixelMatch Mobile App.
        </p>
      </div>
    </div>
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen w-full bg-bg-base flex">
      {/* ── LEFT PANEL — Desktop brand/quotes (hidden on mobile) ── */}
      <div className="hidden md:flex md:w-1/2 relative overflow-hidden flex-col items-center justify-center px-12"
           style={{ background: 'linear-gradient(135deg, #0A0A0F 0%, #161620 50%, #0E0E1A 100%)' }}>
        {/* Ambient blob */}
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full opacity-30 animate-blob-drift pointer-events-none"
             style={{ background: 'radial-gradient(circle, rgba(59,126,246,0.4) 0%, transparent 70%)' }}
             aria-hidden="true" />
        <div className="absolute bottom-1/4 right-1/4 w-60 h-60 rounded-full opacity-20 animate-blob-drift pointer-events-none"
             style={{ background: 'radial-gradient(circle, rgba(124,58,237,0.4) 0%, transparent 70%)', animationDelay: '-3s' }}
             aria-hidden="true" />

        {/* Logo */}
        <div className="relative z-10 flex flex-col items-center gap-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center"
                 style={{ background: 'linear-gradient(135deg, #3B7EF6 0%, #7C3AED 100%)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                <circle cx="12" cy="12" r="3" strokeWidth={2} />
                <path strokeLinecap="round" d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2" />
              </svg>
            </div>
            <span className="text-h2 font-bold text-text-primary">PixelMatch</span>
          </div>

          {/* Animated quotes */}
          <div className="min-h-[120px] flex items-center">
            <RotatingQuote />
          </div>

          {/* Stats row */}
          <div className="flex items-center gap-8">
            {[
              { value: '2,400+', label: 'Photographers' },
              { value: '12k+',   label: 'Bookings' },
              { value: '4.9',    label: 'Avg. Rating' },
            ].map((stat) => (
              <div key={stat.label} className="text-center">
                <p className="text-h2 font-bold text-accent-blue">{stat.value}</p>
                <p className="text-label text-text-muted mt-0.5">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL — Login form ── */}
      <div className="w-full md:w-1/2 flex items-center justify-center px-screen-x py-12 min-h-screen">
        {/* Mobile: show logo above form */}
        <div className="w-full max-w-sm">
          <div className="md:hidden flex items-center gap-2.5 mb-8">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center"
                 style={{ background: 'linear-gradient(135deg, #3B7EF6 0%, #7C3AED 100%)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <circle cx="12" cy="12" r="3" strokeWidth={2.5} />
                <path strokeLinecap="round" d="M12 2v1.5M12 20.5V22M4.22 4.22l1.06 1.06M18.72 18.72l1.06 1.06M2 12h1.5M20.5 12H22" />
              </svg>
            </div>
            <span className="text-h3 font-bold text-text-primary">PixelMatch</span>
          </div>

          {FormPanel}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
