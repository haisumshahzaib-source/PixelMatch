/**
 * PixelMatch — AdminAnalyticsPage (FR-16)
 * Admin Analytics and Reports dashboard covering users, bookings,
 * photographer performance, complaints, and overall platform revenue.
 */

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import AppShell from '@/components/layout/AppShell';
import { useToast } from '@/context/AppToastContext';
import { getAnalyticsReport, AnalyticsReport, ADMIN_LIVE_QUERY } from '@/api/admin.api';

const AdminAnalyticsPage: React.FC = () => {
  const { showToast } = useToast();
  const [activeSection, setActiveSection] = useState<'overview' | 'users' | 'bookings' | 'photographers' | 'complaints'>('overview');

  const { data: analytics, isLoading, isError, refetch } = useQuery<AnalyticsReport>({
    queryKey: ['adminAnalyticsReport'],
    ...ADMIN_LIVE_QUERY,
    queryFn: getAnalyticsReport,
  });

  const handleExportCSV = () => {
    if (!analytics) return;
    const csvContent = [
      ['Metric', 'Value'],
      ['Total Users', analytics.users.totalUsers],
      ['Clients Count', analytics.users.clientsCount],
      ['Photographers Count', analytics.users.photographersCount],
      ['Blocked Accounts', analytics.users.blockedUsersCount],
      ['New Users (30 Days)', analytics.users.newUsersLast30Days],
      ['Total Bookings', analytics.bookings.totalBookings],
      ['Completed Bookings', analytics.bookings.completedBookings],
      ['Booking Completion Rate (%)', analytics.bookings.completionRate],
      ['Total Revenue (PKR)', analytics.financials.totalRevenue],
      ['Escrow Funds (PKR)', analytics.financials.escrowRevenue],
      ['Average Platform Rating', analytics.photographers.averageRating],
      ['Total Complaints', analytics.complaints.totalComplaints],
      ['Open Complaints', analytics.complaints.openComplaints],
      ['Resolved Complaints', analytics.complaints.resolvedComplaints],
    ]
      .map((row) => row.join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `PixelMatch_Analytics_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Analytics summary report downloaded successfully.', 'success');
  };

  if (isLoading) {
    return (
      <AppShell>
        <div className="max-w-7xl mx-auto px-4 py-16 text-center text-text-secondary">
          <div className="w-10 h-10 rounded-full border-2 border-accent-blue border-t-transparent animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium">Generating comprehensive platform analytics...</p>
        </div>
      </AppShell>
    );
  }

  if (isError || !analytics) {
    return (
      <AppShell>
        <div className="max-w-7xl mx-auto px-4 py-16 text-center text-rose-400">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto mb-3 text-xl font-bold">
            🛡
          </div>
          <h2 className="text-lg font-bold text-text-primary">Failed to Load Analytics</h2>
          <p className="text-xs text-text-muted mt-1 mb-4">You must be logged in as an authorized Admin to view platform analytics.</p>
          <button
            onClick={() => refetch()}
            className="px-4 py-2 rounded-xl bg-accent-blue text-white text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-accent-blue/10 text-accent-blue flex items-center justify-center font-bold text-lg">
                📊
              </span>
              Platform Analytics & Reports (FR-16)
            </h1>
            <p className="text-text-secondary mt-1 text-sm">
              Comprehensive operational metrics covering users, bookings, photographer performance, complaints, and revenue.
            </p>
          </div>

          <button
            onClick={handleExportCSV}
            className="px-4 py-2.5 rounded-xl bg-accent-blue hover:bg-accent-blue/90 text-white text-xs font-semibold transition-all shadow-md flex items-center gap-2 self-start md:self-auto"
          >
            <span>📥</span> Export Report (CSV)
          </button>
        </div>

        {/* Top Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
          {/* Total Revenue */}
          <div className="p-5 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Total Revenue</span>
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold">
                Rs
              </div>
            </div>
            <p className="text-2xl font-extrabold text-text-primary">Rs. {analytics.financials.totalRevenue.toLocaleString()}</p>
            <p className="text-xs text-text-muted mt-1">
              Escrow Held: Rs. {analytics.financials.escrowRevenue.toLocaleString()}
            </p>
          </div>

          {/* Total Users */}
          <div className="p-5 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Platform Users</span>
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center font-bold">
                👥
              </div>
            </div>
            <p className="text-2xl font-extrabold text-text-primary">{analytics.users.totalUsers.toLocaleString()}</p>
            <p className="text-xs text-text-muted mt-1">
              {analytics.users.clientsCount} Clients | {analytics.users.photographersCount} Photographers
            </p>
          </div>

          {/* Booking Completion Rate */}
          <div className="p-5 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Booking Success Rate</span>
              <div className="w-9 h-9 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center font-bold">
                📈
              </div>
            </div>
            <p className="text-2xl font-extrabold text-text-primary">{analytics.bookings.completionRate}%</p>
            <p className="text-xs text-text-muted mt-1">
              {analytics.bookings.completedBookings} Completed of {analytics.bookings.totalBookings} Total
            </p>
          </div>

          {/* Complaints Overview */}
          <div className="p-5 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Open Complaints</span>
              <div className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-400 flex items-center justify-center font-bold">
                🛡
              </div>
            </div>
            <p className="text-2xl font-extrabold text-text-primary">{analytics.complaints.openComplaints}</p>
            <p className="text-xs text-text-muted mt-1">
              {analytics.complaints.resolvedComplaints} Resolved | {analytics.complaints.totalComplaints} Total
            </p>
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scrollbar-none flex-shrink-0 bg-bg-surface-2 p-1.5 rounded-xl border border-border-subtle mb-8 max-w-full">
          <button
            onClick={() => setActiveSection('overview')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeSection === 'overview'
                ? 'bg-accent-blue text-white shadow'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Overview & Financials
          </button>
          <button
            onClick={() => setActiveSection('users')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeSection === 'users'
                ? 'bg-accent-blue text-white shadow'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            User Demographics
          </button>
          <button
            onClick={() => setActiveSection('bookings')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeSection === 'bookings'
                ? 'bg-accent-blue text-white shadow'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Bookings Performance
          </button>
          <button
            onClick={() => setActiveSection('photographers')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeSection === 'photographers'
                ? 'bg-accent-blue text-white shadow'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Photographer Ratings
          </button>
          <button
            onClick={() => setActiveSection('complaints')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeSection === 'complaints'
                ? 'bg-accent-blue text-white shadow'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Complaints Summary
          </button>
        </div>

        {/* Section Details */}
        <div className="space-y-8">
          {(activeSection === 'overview' || activeSection === 'bookings') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Booking Status Breakdown */}
              <div className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-lg">
                <h3 className="text-lg font-bold text-text-primary mb-4 flex items-center gap-2">
                  <span>📅</span> Booking Status Breakdown
                </h3>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-text-secondary">Completed ({analytics.bookings.completedBookings})</span>
                      <span className="text-emerald-400">
                        {analytics.bookings.totalBookings > 0
                          ? Math.round((analytics.bookings.completedBookings / analytics.bookings.totalBookings) * 100)
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-bg-surface-2 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{
                          width: `${
                            analytics.bookings.totalBookings > 0
                              ? (analytics.bookings.completedBookings / analytics.bookings.totalBookings) * 100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-text-secondary">Pending ({analytics.bookings.pendingBookings})</span>
                      <span className="text-amber-400">
                        {analytics.bookings.totalBookings > 0
                          ? Math.round((analytics.bookings.pendingBookings / analytics.bookings.totalBookings) * 100)
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-bg-surface-2 overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{
                          width: `${
                            analytics.bookings.totalBookings > 0
                              ? (analytics.bookings.pendingBookings / analytics.bookings.totalBookings) * 100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-text-secondary">Accepted / Active ({analytics.bookings.acceptedBookings})</span>
                      <span className="text-blue-400">
                        {analytics.bookings.totalBookings > 0
                          ? Math.round((analytics.bookings.acceptedBookings / analytics.bookings.totalBookings) * 100)
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-bg-surface-2 overflow-hidden">
                      <div
                        className="h-full bg-accent-blue rounded-full"
                        style={{
                          width: `${
                            analytics.bookings.totalBookings > 0
                              ? (analytics.bookings.acceptedBookings / analytics.bookings.totalBookings) * 100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-text-secondary">Cancelled ({analytics.bookings.cancelledBookings})</span>
                      <span className="text-rose-400">
                        {analytics.bookings.totalBookings > 0
                          ? Math.round((analytics.bookings.cancelledBookings / analytics.bookings.totalBookings) * 100)
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-bg-surface-2 overflow-hidden">
                      <div
                        className="h-full bg-rose-500 rounded-full"
                        style={{
                          width: `${
                            analytics.bookings.totalBookings > 0
                              ? (analytics.bookings.cancelledBookings / analytics.bookings.totalBookings) * 100
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Revenue Trend Visual */}
              <div className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-lg">
                <h3 className="text-lg font-bold text-text-primary mb-4 flex items-center gap-2">
                  <span>💰</span> Monthly Financial Summary
                </h3>
                {analytics.monthlyPayments.length === 0 ? (
                  <p className="text-xs text-text-muted py-8 text-center">No monthly payment data recorded yet.</p>
                ) : (
                  <div className="space-y-3">
                    {analytics.monthlyPayments.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-bg-surface-2 border border-border-subtle">
                        <span className="text-xs font-semibold text-text-primary">
                          Month {item._id.month}/{item._id.year}
                        </span>
                        <div className="text-right">
                          <span className="text-sm font-bold text-emerald-400">Rs. {item.revenue.toLocaleString()}</span>
                          <span className="text-[10px] text-text-muted block">{item.count} released transactions</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {(activeSection === 'overview' || activeSection === 'photographers') && (
            <div className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-lg">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                  <h3 className="text-lg font-bold text-text-primary flex items-center gap-2">
                    <span>🏆</span> Photographer Performance & Platform Ratings
                  </h3>
                  <p className="text-xs text-text-muted mt-0.5">
                    Average platform rating: <strong className="text-amber-400">{analytics.photographers.averageRating} ★</strong> across {analytics.photographers.totalReviews} total reviews.
                  </p>
                </div>
                <div className="text-xs font-medium text-text-secondary bg-bg-surface-2 px-3 py-1.5 rounded-xl border border-border-subtle">
                  Verified Photographers: <strong className="text-accent-blue">{analytics.photographers.verifiedPhotographers}</strong> / {analytics.photographers.totalPhotographers}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-text-muted">
                      <th className="pb-3 font-semibold">Photographer Name</th>
                      <th className="pb-3 font-semibold">Email</th>
                      <th className="pb-3 font-semibold">Completed Jobs</th>
                      <th className="pb-3 font-semibold">Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {analytics.photographers.topPhotographers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-text-muted">
                          No verified top photographers logged yet.
                        </td>
                      </tr>
                    ) : (
                      analytics.photographers.topPhotographers.map((p) => (
                        <tr key={p._id} className="hover:bg-bg-surface-2/50 transition-colors">
                          <td className="py-3 font-bold text-text-primary">
                            {p.user?.firstName ? `${p.user.firstName} ${p.user.lastName}` : 'Photographer'}
                          </td>
                          <td className="py-3 text-text-secondary">{p.user?.email || 'N/A'}</td>
                          <td className="py-3 font-semibold text-accent-blue">{p.completedJobs || 0} jobs</td>
                          <td className="py-3 font-bold text-amber-400">{p.user?.rating || 5.0} ★</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(activeSection === 'overview' || activeSection === 'complaints') && (
            <div className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-lg">
              <h3 className="text-lg font-bold text-text-primary mb-4 flex items-center gap-2">
                <span>🛡</span> Complaints & Safety Breakdown (FR-15 & FR-16)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex justify-between items-center p-3 rounded-xl bg-bg-surface-2 border border-border-subtle">
                    <span className="text-xs font-semibold text-text-secondary">Open Complaints</span>
                    <span className="text-xs font-bold text-rose-400 px-2.5 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/20">
                      {analytics.complaints.openComplaints}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 rounded-xl bg-bg-surface-2 border border-border-subtle">
                    <span className="text-xs font-semibold text-text-secondary">Under Review</span>
                    <span className="text-xs font-bold text-amber-400 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20">
                      {analytics.complaints.underReviewComplaints}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 rounded-xl bg-bg-surface-2 border border-border-subtle">
                    <span className="text-xs font-semibold text-text-secondary">Resolved</span>
                    <span className="text-xs font-bold text-emerald-400 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                      {analytics.complaints.resolvedComplaints}
                    </span>
                  </div>
                </div>

                {/* Categories */}
                <div className="p-4 rounded-xl bg-bg-surface-2 border border-border-subtle">
                  <span className="text-xs font-bold text-text-primary block mb-3">Complaints by Category</span>
                  {analytics.complaints.byCategory.length === 0 ? (
                    <p className="text-xs text-text-muted py-4 text-center">No categories recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {analytics.complaints.byCategory.map((c, i) => (
                        <div key={i} className="flex justify-between text-xs">
                          <span className="text-text-secondary">{c._id ? c._id.replace('_', ' ') : 'General'}</span>
                          <span className="font-bold text-text-primary">{c.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
};

export default AdminAnalyticsPage;
