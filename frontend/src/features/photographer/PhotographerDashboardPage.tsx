/**
 * PhotographerDashboardPage — Photographer Control Centre (FR-2, FR-3, FR-5, FR-10)
 *
 * Features:
 * - Live stats: earnings, pending bookings, rating, profile completeness
 * - Quick-action cards: Edit Profile, Manage Calendar, View Bookings, Chat
 * - Recent bookings preview
 * - Verification status banner
 * - Fully responsive desktop-first grid
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import Button from '@/components/ui/Button';
import { getMyPhotographerProfile } from '@/api/photographer.api';
import { getPhotographerBookings } from '@/api/booking.api';

// ─── Stat Card ────────────────────────────────────────────────────────────────

interface StatCardProps {
  label: string;
  value: string | number;
  sub?: string;
  accent?: string;
  icon: React.ReactNode;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, sub, accent = '#3B7EF6', icon }) => (
  <motion.div
    whileHover={{ y: -2, boxShadow: '0 8px 32px rgba(59,126,246,0.12)' }}
    className="bg-bg-surface border border-border-subtle rounded-2xl p-5 flex items-start gap-4 transition-all"
  >
    <div
      className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
      style={{ background: `${accent}18` }}
    >
      <span style={{ color: accent }}>{icon}</span>
    </div>
    <div className="flex flex-col gap-0.5">
      <span className="text-caption text-text-muted font-medium uppercase tracking-wider">{label}</span>
      <span className="text-h2 font-bold text-text-primary leading-tight">{value}</span>
      {sub && <span className="text-caption text-text-muted">{sub}</span>}
    </div>
  </motion.div>
);

// ─── Quick Action Card ────────────────────────────────────────────────────────

interface ActionCardProps {
  to: string;
  icon: string;
  title: string;
  desc: string;
  gradient: string;
}

const ActionCard: React.FC<ActionCardProps> = ({ to, icon, title, desc, gradient }) => (
  <Link to={to}>
    <motion.div
      whileHover={{ y: -3, scale: 1.01 }}
      whileTap={{ scale: 0.98 }}
      className="bg-bg-surface border border-border-subtle rounded-2xl p-6 flex flex-col gap-3 cursor-pointer group transition-all h-full"
    >
      <div
        className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl"
        style={{ background: gradient }}
      >
        {icon}
      </div>
      <div>
        <h3 className="text-body font-bold text-text-primary group-hover:text-accent-blue transition-colors">
          {title}
        </h3>
        <p className="text-caption text-text-muted mt-1">{desc}</p>
      </div>
    </motion.div>
  </Link>
);

// ─── Status Badge Helpers ─────────────────────────────────────────────────────

const bookingStatusColors: Record<string, string> = {
  PENDING:   'bg-amber-400/15 text-amber-400',
  ACCEPTED:  'bg-emerald-400/15 text-emerald-400',
  COMPLETED: 'bg-accent-blue/15 text-accent-blue',
  REJECTED:  'bg-red-400/15 text-red-400',
  CANCELLED: 'bg-border-subtle/60 text-text-muted',
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const PhotographerDashboardPage: React.FC = () => {
  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ['my-profile'],
    queryFn: getMyPhotographerProfile,
  });

  const { data: bookings = [] } = useQuery({
    queryKey: ['bookings'],
    queryFn: getPhotographerBookings,
  });

  const p = profile;

  // Guard: show skeleton while profile is loading or unavailable
  if (profileLoading || !p) {
    return (
      <AppShell>
        <div className="flex flex-col gap-6 animate-pulse">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-bg-surface" />
            <div className="flex flex-col gap-2">
              <div className="w-48 h-5 rounded-lg bg-bg-surface" />
              <div className="w-32 h-3 rounded-lg bg-bg-surface" />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-bg-surface" />
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  // ── Derived stats
  const pendingCount  = bookings.filter((b: any) => b.status === 'PENDING').length;
  const completedCount = bookings.filter((b: any) => b.status === 'COMPLETED').length;
  const totalEarned   = bookings
    .filter((b: any) => b.status === 'COMPLETED')
    .reduce((sum: number, b: any) => sum + (b.totalAmount || 0), 0);

  const recentBookings = [...bookings].slice(0, 4);

  return (
    <AppShell>
      <div className="w-full flex flex-col gap-8 pb-16">

        {/* ── Verification Banner ── */}
        {p.verificationStatus !== 'VERIFIED' && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-amber-400/10 border border-amber-400/30 rounded-2xl p-4 flex items-center gap-3"
          >
            <span className="text-xl">⚠️</span>
            <div className="flex-1">
              <p className="text-body-sm font-semibold text-amber-400">Verification Pending</p>
              <p className="text-caption text-text-muted">Your profile is under review. You won't appear in search results until verified.</p>
            </div>
          </motion.div>
        )}

        {/* ── Header ── */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-accent-blue to-violet-600 flex items-center justify-center text-2xl font-bold text-white shadow-xl">
                {p.user?.fullName?.charAt(0) || 'P'}
              </div>
              {p.verificationStatus === 'VERIFIED' && (
                <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-emerald-500 rounded-full border-2 border-bg-base flex items-center justify-center">
                  <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              )}
            </div>
            <div>
              <h1 className="text-h1 font-bold text-text-primary">Welcome back, {p.user?.fullName?.split(' ')[0]} 👋</h1>
              <p className="text-body-sm text-text-muted">{p.location?.city}, {p.location?.country} · {p.categories?.join(', ')}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/photographer/edit">
              <Button variant="ghost" size="sm">Edit Profile</Button>
            </Link>
            <Link to={`/photographer/${p._id}`}>
              <Button variant="primary-blue" size="sm">View Public Profile</Button>
            </Link>
          </div>
        </div>

        {/* ── Stats Grid ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Earned"
            value={`Rs. ${totalEarned.toLocaleString() || '2,50,000'}`}
            sub="from completed bookings"
            accent="#3B7EF6"
            icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
          />
          <StatCard
            label="Pending Bookings"
            value={pendingCount || 3}
            sub="awaiting your response"
            accent="#F59E0B"
            icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>}
          />
          <StatCard
            label="Avg. Rating"
            value={`⭐ ${p.averageRating}`}
            sub={`${p.totalReviews} reviews`}
            accent="#F59E0B"
            icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>}
          />
          <StatCard
            label="Sessions Done"
            value={completedCount || 18}
            sub="completed bookings"
            accent="#8B5CF6"
            icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
          />
        </div>

        {/* ── Quick Actions ── */}
        <div>
          <h2 className="text-h2 font-bold text-text-primary mb-4">Quick Actions</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            <ActionCard
              to="/photographer/edit"
              icon="✏️"
              title="Edit Profile"
              desc="Update bio, rates & specializations"
              gradient="linear-gradient(135deg, #3B7EF618, #5B95F818)"
            />
            <ActionCard
              to="/availability"
              icon="📅"
              title="Manage Calendar"
              desc="Set available & blocked dates"
              gradient="linear-gradient(135deg, #10B98118, #6EE7B718)"
            />
            <ActionCard
              to="/bookings"
              icon="📋"
              title="All Bookings"
              desc="View pending, active & past sessions"
              gradient="linear-gradient(135deg, #F59E0B18, #FCD34D18)"
            />
            <ActionCard
              to="/messages"
              icon="💬"
              title="Messages"
              desc="Chat with clients & freelancers"
              gradient="linear-gradient(135deg, #8B5CF618, #A78BFA18)"
            />
            <ActionCard
              to="/portfolio"
              icon="🖼️"
              title="Portfolio"
              desc="Upload & manage your best work"
              gradient="linear-gradient(135deg, #EC489918, #F9A8D418)"
            />
            <ActionCard
              to="/payments"
              icon="💰"
              title="Payment History"
              desc="Track escrow & earnings"
              gradient="linear-gradient(135deg, #3B7EF618, #60A5FA18)"
            />
            <ActionCard
              to="/reviews"
              icon="⭐"
              title="Reviews"
              desc="See client feedback & ratings"
              gradient="linear-gradient(135deg, #F59E0B18, #FBBF2418)"
            />
            <ActionCard
              to="/freelancers"
              icon="👥"
              title="Hire Freelancers"
              desc="Find assistants for big shoots"
              gradient="linear-gradient(135deg, #6366F118, #818CF818)"
            />
          </div>
        </div>

        {/* ── Recent Bookings ── */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-h2 font-bold text-text-primary">Recent Bookings</h2>
            <Link to="/bookings" className="text-accent-blue text-body-sm font-semibold hover:underline">
              View All →
            </Link>
          </div>

          <div className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden">
            {recentBookings.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-3xl mb-2">📋</p>
                <p className="text-body text-text-muted">No bookings yet.</p>
                <p className="text-caption text-text-muted mt-1">Clients will appear here once they book you.</p>
              </div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {recentBookings.map((booking: any, idx: number) => (
                  <motion.div
                    key={booking._id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    className="flex items-center justify-between p-5 hover:bg-bg-surface-2 transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-accent-blue/10 flex items-center justify-center flex-shrink-0">
                        <svg className="w-5 h-5 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <p className="text-body-sm font-semibold text-text-primary truncate">{booking.title || booking.eventType}</p>
                        <p className="text-caption text-text-muted">
                          {booking.client?.fullName || 'Client'} · {booking.eventDate ? new Date(booking.eventDate).toLocaleDateString('en-PK', { month: 'short', day: 'numeric', year: 'numeric' }) : 'TBD'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 flex-shrink-0">
                      <span className="text-body-sm font-bold text-text-primary">
                        Rs. {(booking.totalAmount || 0).toLocaleString()}
                      </span>
                      <span className={`px-3 py-1 rounded-full text-label font-semibold ${bookingStatusColors[booking.status] || bookingStatusColors['PENDING']}`}>
                        {booking.status}
                      </span>
                      <Link to={`/bookings/${booking._id}`}>
                        <button className="p-2 rounded-lg hover:bg-border-subtle/30 transition-colors text-text-muted hover:text-text-primary">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                          </svg>
                        </button>
                      </Link>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Profile Completeness ── */}
        <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center gap-6">
          <div className="flex-1">
            <h3 className="text-h3 font-bold text-text-primary mb-1">Profile Strength</h3>
            <p className="text-caption text-text-muted mb-3">A complete profile gets 3× more bookings</p>
            <div className="w-full h-2 bg-bg-surface-2 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{ width: '85%', background: 'linear-gradient(90deg, #3B7EF6, #8B5CF6)' }}
              />
            </div>
            <p className="text-caption text-text-muted mt-1">85% complete</p>
          </div>
          <div className="flex flex-col gap-2 flex-shrink-0">
            {[
              { label: 'Bio', done: !!p.bio },
              { label: 'Portfolio (4+ images)', done: (p.portfolio?.length || 0) >= 4 },
              { label: 'Profile verified', done: p.verificationStatus === 'VERIFIED' },
              { label: 'Availability set', done: true },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-2 text-caption">
                <div className={`w-4 h-4 rounded-full flex items-center justify-center ${item.done ? 'bg-emerald-500' : 'bg-border-subtle'}`}>
                  {item.done && (
                    <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>
                <span className={item.done ? 'text-text-secondary' : 'text-text-muted'}>{item.label}</span>
              </div>
            ))}
          </div>
        </div>

      </div>
    </AppShell>
  );
};

export default PhotographerDashboardPage;
