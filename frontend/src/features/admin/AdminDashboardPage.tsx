/**
 * PixelMatch — AdminDashboardPage
 * Platform overview landing page for the Admin role. Surfaces the headline
 * numbers from FR-16 (Analytics) and quick links into the other admin tools.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import AppShell from '@/components/layout/AppShell';
import { getDashboardStats, ADMIN_LIVE_QUERY } from '@/api/admin.api';

const StatCard: React.FC<{ label: string; value: number | string; accent?: string }> = ({
  label,
  value,
  accent = 'text-accent-blue',
}) => (
  <div className="bg-bg-surface border border-border-subtle rounded-2xl p-5">
    <p className="text-sm text-text-secondary">{label}</p>
    <p className={`text-3xl font-extrabold mt-1 ${accent}`}>{value}</p>
  </div>
);

const QUICK_LINKS = [
  { label: 'Booking Manager', to: '/admin/bookings', icon: '📅', desc: 'Monitor, filter, and moderate platform bookings and statuses.' },
  { label: 'Payment Verifications', to: '/admin/payments', icon: '💳', desc: 'Review, confirm or reject manual escrow payment proofs.' },
  { label: 'Category Manager', to: '/admin/categories', icon: '🏷️', desc: 'Create, edit, toggle, and curate photography categories.' },
  { label: 'User Manager', to: '/admin/users', icon: '👥', desc: 'View, edit, block, re-role or delete any user.' },
  { label: 'Photographer Verification', to: '/admin/photographer-verification', icon: '🛡️', desc: 'Approve or reject pending photographer profiles.' },
  { label: 'Complaints Review', to: '/admin/complaints', icon: '🛡', desc: 'Investigate and resolve user complaints.' },
  { label: 'Platform Analytics', to: '/admin/analytics', icon: '📊', desc: 'Users, bookings, revenue, and performance.' },
];

const AdminDashboardPage: React.FC = () => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['adminDashboardStats'],
    ...ADMIN_LIVE_QUERY,
    queryFn: getDashboardStats,
  });

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-accent-blue/10 text-accent-blue flex items-center justify-center font-bold text-lg">
              ⌘
            </span>
            Admin Control Center
          </h1>
          <p className="text-text-secondary mt-1 text-sm">
            Platform-wide overview. Manage photographer verification, complaints, and analytics.
          </p>
        </div>

        {isLoading ? (
          <p className="text-text-secondary text-sm">Loading…</p>
        ) : isError ? (
          <p className="text-rose-400 text-sm">Failed to load dashboard stats.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
            <StatCard label="Total Users" value={data?.totalUsers ?? 0} />
            <StatCard label="Clients" value={data?.totalClients ?? 0} accent="text-emerald-400" />
            <StatCard label="Photographers" value={data?.totalPhotographers ?? 0} accent="text-violet-400" />
            <StatCard label="Total Bookings" value={data?.totalBookings ?? 0} accent="text-amber-400" />
            <StatCard
              label="Pending Verification"
              value={data?.unverifiedPhotographers ?? 0}
              accent="text-rose-400"
            />
            <StatCard label="Open Complaints" value={data?.pendingComplaints ?? 0} accent="text-rose-400" />
            <StatCard
              label="Total Revenue"
              value={`Rs. ${(data?.totalRevenue ?? 0).toLocaleString()}`}
              accent="text-emerald-400"
            />
          </div>
        )}

        <h2 className="text-lg font-bold text-text-primary mb-4">Quick Actions</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {QUICK_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="bg-bg-surface border border-border-subtle rounded-2xl p-5 hover:border-accent-blue transition-colors"
            >
              <span className="text-2xl">{item.icon}</span>
              <p className="font-bold text-text-primary mt-2">{item.label}</p>
              <p className="text-sm text-text-secondary mt-1">{item.desc}</p>
            </Link>
          ))}
        </div>
      </div>
    </AppShell>
  );
};

export default AdminDashboardPage;
