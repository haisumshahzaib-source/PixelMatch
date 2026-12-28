/**
 * PixelMatch — PhotographerVerificationDetailPage (FR-13)
 * Admin review screen for a single photographer profile: approve or reject,
 * with an optional note that is sent to the photographer as a notification.
 */

import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import AppShell from '@/components/layout/AppShell';
import { useToast } from '@/context/AppToastContext';
import { getPhotographerProfileDetail, verifyPhotographer, ADMIN_LIVE_QUERY } from '@/api/admin.api';

const PhotographerVerificationDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');

  const { data: profile, isLoading } = useQuery({
    queryKey: ['adminPhotographerProfile', id],
    ...ADMIN_LIVE_QUERY,
    queryFn: () => getPhotographerProfileDetail(id as string),
    enabled: !!id,
  });

  const decisionMutation = useMutation({
    mutationFn: (status: 'VERIFIED' | 'REJECTED') =>
      verifyPhotographer(id as string, { status, note: note.trim() }),
    onSuccess: (_data, status) => {
      showToast(status === 'VERIFIED' ? 'Photographer approved.' : 'Photographer rejected.', 'success');
      queryClient.invalidateQueries({ queryKey: ['adminPhotographerProfiles'] });
      queryClient.invalidateQueries({ queryKey: ['adminDashboardStats'] });
      navigate('/admin/photographer-verification');
    },
    onError: (err: any) => {
      showToast(err?.response?.data?.message || 'Action failed.', 'error');
    },
  });

  if (isLoading) {
    return (
      <AppShell>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 text-text-secondary text-sm">Loading…</div>
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 text-text-secondary text-sm">Profile not found.</div>
      </AppShell>
    );
  }

  const name =
    profile.user.fullName ||
    `${profile.user.firstName || ''} ${profile.user.lastName || ''}`.trim() ||
    'Unknown';

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <button
          onClick={() => navigate('/admin/photographer-verification')}
          className="text-sm text-accent-blue hover:underline"
        >
          ← Back to list
        </button>

        <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-4">
            <img
              src={
                profile.user.avatar ||
                `https://api.dicebear.com/7.x/initials/png?seed=${encodeURIComponent(name)}`
              }
              alt={name}
              className="w-16 h-16 rounded-full object-cover border border-border-subtle"
            />
            <div>
              <h2 className="text-xl font-bold text-text-primary">{name}</h2>
              <p className="text-sm text-text-secondary">{profile.user.email}</p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 pt-2">
            <div>
              <dt className="text-xs text-text-muted uppercase">Phone</dt>
              <dd className="text-sm text-text-primary">{profile.user.phone || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted uppercase">Location</dt>
              <dd className="text-sm text-text-primary">
                {profile.location?.city
                  ? `${profile.location.city}, ${profile.location.country || ''}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted uppercase">Categories</dt>
              <dd className="text-sm text-text-primary">{(profile.categories || []).join(', ') || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted uppercase">Base Price</dt>
              <dd className="text-sm text-text-primary">
                {profile.basePrice ? `Rs. ${profile.basePrice.toLocaleString()}` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted uppercase">Portfolio Items</dt>
              <dd className="text-sm text-text-primary">{(profile.portfolio || []).length}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted uppercase">Packages</dt>
              <dd className="text-sm text-text-primary">{(profile.packages || []).length}</dd>
            </div>
          </dl>

          <div>
            <dt className="text-xs text-text-muted uppercase mb-1">Bio</dt>
            <dd className="text-sm text-text-primary">{profile.bio || 'No bio provided.'}</dd>
          </div>

          {profile.portfolio?.length > 0 && (
            <div>
              <dt className="text-xs text-text-muted uppercase mb-2">Portfolio</dt>
              <div className="grid grid-cols-4 gap-2">
                {profile.portfolio.slice(0, 8).map((item) => (
                  <img
                    key={item._id || item.url}
                    src={item.url}
                    alt={item.caption || 'Portfolio'}
                    className="aspect-square object-cover rounded-lg border border-border-subtle"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {profile.verificationStatus === 'PENDING' ? (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 space-y-4">
            <h3 className="font-bold text-text-primary">Verification Decision</h3>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (shown to the photographer, e.g. reason for rejection)"
              rows={3}
              className="w-full rounded-lg bg-bg-input border border-border-subtle p-3 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-accent-blue"
            />
            <div className="flex gap-3">
              <button
                disabled={decisionMutation.isPending}
                onClick={() => decisionMutation.mutate('REJECTED')}
                className="flex-1 py-2.5 rounded-lg bg-rose-500/10 text-rose-400 font-semibold text-sm hover:bg-rose-500/20 transition-colors disabled:opacity-50"
              >
                Reject
              </button>
              <button
                disabled={decisionMutation.isPending}
                onClick={() => decisionMutation.mutate('VERIFIED')}
                className="flex-1 py-2.5 rounded-lg bg-emerald-500 text-white font-semibold text-sm hover:opacity-90 transition-colors disabled:opacity-50"
              >
                Approve
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6">
            <p className="text-sm text-text-secondary">
              This profile was already{' '}
              <span className="font-semibold text-text-primary">{profile.verificationStatus}</span>
              {profile.verificationNote ? ` — "${profile.verificationNote}"` : ''}.
            </p>
          </div>
        )}
      </div>
    </AppShell>
  );
};

export default PhotographerVerificationDetailPage;
