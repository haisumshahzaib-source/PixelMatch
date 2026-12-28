/**
 * PixelMatch — PhotographerVerificationPage (FR-13)
 * Admin review queue for photographer profiles. Business rule: only
 * Admin-approved photographers appear in search results and can receive
 * booking requests.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import AppShell from '@/components/layout/AppShell';
import { getPhotographerProfiles, ADMIN_LIVE_QUERY } from '@/api/admin.api';

type TabId = 'PENDING' | 'VERIFIED' | 'REJECTED' | 'ALL';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'PENDING', label: 'Pending Review' },
  { id: 'VERIFIED', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'ALL', label: 'All' },
];

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  VERIFIED: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  REJECTED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
};

const PhotographerVerificationPage: React.FC = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<TabId>('PENDING');

  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ['adminPhotographerProfiles', status],
    ...ADMIN_LIVE_QUERY,
    queryFn: () => getPhotographerProfiles(status === 'ALL' ? undefined : status),
  });

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-accent-blue/10 text-accent-blue flex items-center justify-center font-bold text-lg">
              🛡️
            </span>
            Photographer Verification
          </h1>
          <p className="text-text-secondary mt-1 text-sm">
            FR-13 Business Rule: Only approved photographers appear in search results and can
            receive booking requests.
          </p>
        </div>

        <div className="flex gap-2 mb-5">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatus(tab.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                status === tab.id
                  ? 'bg-accent-blue text-white'
                  : 'bg-bg-surface-2 text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden">
          {isLoading ? (
            <div className="p-10 text-center text-text-secondary text-sm">Loading…</div>
          ) : profiles.length === 0 ? (
            <div className="p-10 text-center text-text-secondary text-sm">
              No profiles in this category.
            </div>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border-subtle text-xs text-text-muted uppercase">
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-5 py-3 font-medium">Email</th>
                  <th className="px-5 py-3 font-medium">Categories</th>
                  <th className="px-5 py-3 font-medium">Submitted</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => {
                  const name =
                    p.user.fullName ||
                    `${p.user.firstName || ''} ${p.user.lastName || ''}`.trim() ||
                    'Unknown';
                  return (
                    <tr
                      key={p._id}
                      onClick={() => navigate(`/admin/photographer-verification/${p._id}`)}
                      className="border-b border-border-subtle last:border-0 cursor-pointer hover:bg-bg-surface-2 transition-colors"
                    >
                      <td className="px-5 py-3 text-sm text-text-primary font-medium">{name}</td>
                      <td className="px-5 py-3 text-sm text-text-secondary">{p.user.email}</td>
                      <td className="px-5 py-3 text-sm text-text-secondary">
                        {(p.categories || []).join(', ') || '—'}
                      </td>
                      <td className="px-5 py-3 text-sm text-text-secondary">
                        {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${STATUS_BADGE[p.verificationStatus]}`}
                        >
                          {p.verificationStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AppShell>
  );
};

export default PhotographerVerificationPage;
