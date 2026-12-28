/**
 * AppShell — Role-Aware Responsive Application Container
 *
 * Fiverr-style dual-mode navbar:
 * - Photographers can toggle between "Buyer" mode (browsing/booking)
 *   and "Seller" mode (dashboard, portfolio, availability management)
 * - Clients always see buyer-mode navigation
 * - Profile avatar routes to the correct real-data page based on role
 *
 * Mode is persisted in localStorage under "pixelmatch_mode".
 */

import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
// @ts-ignore
import {
  getStoredUser,
  getDisplayName,
  getAvatarUrl,
  clearUserSession,
} from '@/utils/user.utils';

// ─── Admin Nav Links ──────────────────────────────────────────────────────────

const ADMIN_LINKS = [
  { label: 'Dashboard',     path: '/admin/dashboard' },
  { label: 'Users',         path: '/admin/users' },
  { label: 'Categories',    path: '/admin/categories' },
  { label: 'Bookings',      path: '/admin/bookings' },
  { label: 'Verification',  path: '/admin/photographer-verification' },
  { label: 'Complaints',    path: '/admin/complaints' },
  { label: 'Analytics',     path: '/admin/analytics' },
];

// ─── Component ────────────────────────────────────────────────────────────────

interface AppShellProps {
  children:   React.ReactNode;
  className?: string;
}

const AppShell: React.FC<AppShellProps> = ({
  children,
  className = '',
}) => {
  const location = useLocation();
  const navigate  = useNavigate();

  const user        = getStoredUser();
  const displayName = getDisplayName(user) || 'Administrator';
  const avatarUrl   = getAvatarUrl(user);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleLogout = () => {
    clearUserSession();
    navigate('/login');
  };

  const navLinks = ADMIN_LINKS;

  // Initials fallback
  const initials = displayName
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen w-full bg-bg-base text-text-primary flex flex-col antialiased">

      {/* ── Top Navigation Bar (Admin Only) ── */}
      <header className="sticky top-0 z-40 bg-bg-base/80 backdrop-blur-md border-b border-border-subtle">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-6">

          {/* Logo */}
          <Link to="/admin/dashboard" className="flex items-center gap-3 group shrink-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105"
              style={{ background: 'linear-gradient(135deg, #3B7EF6 0%, #7C3AED 100%)' }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <circle cx="12" cy="12" r="3" strokeWidth={2.5} />
                <path strokeLinecap="round" d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2" />
              </svg>
            </div>
            <div className="flex flex-col">
              <span className="text-h3 font-bold text-text-primary tracking-tight leading-tight">PixelMatch</span>
              <span className="text-[10px] uppercase font-bold tracking-wider text-accent-blue leading-tight">Admin Portal</span>
            </div>
          </Link>

          {/* Nav Links */}
          <nav className="hidden lg:flex items-center justify-center gap-1 xl:gap-1.5 flex-1 overflow-hidden py-1">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.path;
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`text-xs xl:text-body-sm font-medium transition-colors whitespace-nowrap px-2.5 xl:px-3 py-1.5 rounded-lg ${
                    isActive ? 'text-accent-blue font-semibold bg-accent-blue/10' : 'text-text-secondary hover:text-text-primary hover:bg-bg-surface-2/60'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Right side: Admin Profile Dropdown */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setDropdownOpen((o) => !o)}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-bg-surface-2 border border-border-subtle hover:border-border-medium transition-all"
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={displayName} className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-accent-blue/20 text-accent-blue font-bold flex items-center justify-center text-caption">
                    {initials}
                  </div>
                )}
                <span className="text-body-sm font-medium text-text-primary max-w-[120px] truncate">
                  {displayName}
                </span>
                <svg className={`w-3.5 h-3.5 text-text-muted transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* Dropdown Menu */}
              {dropdownOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-bg-surface border border-border-subtle rounded-2xl shadow-2xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  {/* User info header */}
                  <div className="px-4 py-3.5 border-b border-border-subtle bg-bg-surface-2/40 flex items-center gap-3">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={displayName} className="w-10 h-10 rounded-full object-cover border border-border-subtle" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-accent-blue/20 text-accent-blue font-bold flex items-center justify-center text-body-sm border border-accent-blue/30">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-bold text-text-primary truncate">{displayName}</p>
                      <p className="text-caption text-accent-blue font-semibold uppercase tracking-wider text-[10px]">Administrator</p>
                    </div>
                  </div>

                  <div className="py-2">
                    <p className="px-4 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">Admin Panel</p>
                    {ADMIN_LINKS.map((link) => (
                      <Link
                        key={link.path}
                        to={link.path}
                        onClick={() => setDropdownOpen(false)}
                        className={`flex items-center gap-3 px-4 py-2 text-body-sm transition-colors ${
                          location.pathname === link.path ? 'text-accent-blue font-semibold bg-accent-blue/10' : 'text-text-secondary hover:text-text-primary hover:bg-bg-surface-2'
                        }`}
                      >
                        {link.label}
                      </Link>
                    ))}

                    <div className="border-t border-border-subtle my-1.5" />
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-body-sm text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors font-medium"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ── Main Content ── */}
      <main
        className={`flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 py-6 ${className}`}
        id="main-content"
      >
        {children}
      </main>
    </div>
  );
};

export default AppShell;
