/**
 * PixelMatch — AdminComplaintsPage (FR-15)
 * Admin panel for reviewing complaints, performing account moderation,
 * and resolving user disputes.
 */

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { useToast } from '@/context/AppToastContext';
import {
  getAdminComplaints,
  resolveAdminComplaint,
  Complaint,
  ResolveComplaintPayload,
} from '@/api/complaint.api';
import { toggleUserBlock, ADMIN_LIVE_QUERY } from '@/api/admin.api';

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All Tickets' },
  { id: 'open', label: 'Open' },
  { id: 'under_review', label: 'Under Review' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'dismissed', label: 'Dismissed' },
];

const AdminComplaintsPage: React.FC = () => {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [activeComplaint, setActiveComplaint] = useState<Complaint | null>(null);

  // Review Form Modal state
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [newStatus, setNewStatus] = useState<string>('resolved');
  const [adminActionTaken, setAdminActionTaken] = useState<string>('NONE');

  // Fetch all complaints
  const { data: complaints = [], isLoading } = useQuery({
    queryKey: ['adminComplaints', selectedStatus],
    ...ADMIN_LIVE_QUERY,
    queryFn: () => getAdminComplaints(selectedStatus),
  });

  // Resolve Complaint Mutation
  const resolveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ResolveComplaintPayload }) =>
      resolveAdminComplaint(id, payload),
    onSuccess: () => {
      showToast('Complaint ticket reviewed and updated successfully.', 'success');
      queryClient.invalidateQueries({ queryKey: ['adminComplaints'] });
      setActiveComplaint(null);
    },
    onError: (err: Error) => {
      showToast(err.message || 'Failed to resolve complaint.', 'error');
    },
  });

  // Toggle User Block Mutation
  const blockUserMutation = useMutation({
    mutationFn: (userId: string) => toggleUserBlock(userId),
    onSuccess: (data) => {
      showToast(data.message || 'User status updated.', 'success');
      queryClient.invalidateQueries({ queryKey: ['adminComplaints'] });
    },
    onError: (err: Error) => {
      showToast(err.message || 'Failed to toggle user block status.', 'error');
    },
  });

  const handleOpenReview = (item: Complaint) => {
    setActiveComplaint(item);
    setResolutionNotes(item.resolutionNotes || item.resolution || '');
    setAdminNotes(item.adminNotes || '');
    setNewStatus(item.status === 'open' ? 'under_review' : item.status);
    setAdminActionTaken(item.adminActionTaken || 'NONE');
  };

  const handleSaveResolution = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeComplaint) return;

    resolveMutation.mutate({
      id: activeComplaint._id,
      payload: {
        status: newStatus,
        resolutionNotes: resolutionNotes.trim(),
        adminNotes: adminNotes.trim(),
        adminActionTaken,
      },
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'resolved':
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
            ✓ Resolved
          </span>
        );
      case 'under_review':
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1">
            ⏳ Under Review
          </span>
        );
      case 'dismissed':
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center gap-1">
            ✕ Dismissed
          </span>
        );
      default:
        return (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center gap-1">
            ⚠ Open
          </span>
        );
    }
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold text-lg">
                🛡
              </span>
              Admin Complaint Review & Moderation
            </h1>
            <p className="text-text-secondary mt-1 text-sm">
              FR-15 Business Rule: Every complaint must be thoroughly reviewed by Admin before taking any action against a user account.
            </p>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scrollbar-none flex-shrink-0 bg-bg-surface-2 p-1.5 rounded-xl border border-border-subtle max-w-full">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setSelectedStatus(f.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  selectedStatus === f.id
                    ? 'bg-accent-blue text-white shadow-md'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Complaints Table / List */}
        {isLoading ? (
          <div className="py-16 text-center text-text-secondary">Loading complaints for review...</div>
        ) : complaints.length === 0 ? (
          <div className="p-12 text-center rounded-2xl bg-bg-surface-1 border border-border-subtle">
            <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto mb-3 text-xl font-bold">
              ✓
            </div>
            <h3 className="text-lg font-bold text-text-primary mb-1">No Complaints Found</h3>
            <p className="text-sm text-text-secondary">
              There are no complaint tickets matching the selected filter ({selectedStatus}).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {complaints.map((item: Complaint) => (
              <div
                key={item._id}
                className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle hover:border-border-medium transition-all flex flex-col md:flex-row md:items-center justify-between gap-6"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-bg-surface-2 text-text-primary border border-border-subtle">
                      {item.ticketId || `TKT-${item._id.slice(-6).toUpperCase()}`}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-accent-blue">
                      {item.category.replace('_', ' ')}
                    </span>
                    {getStatusBadge(item.status)}
                  </div>

                  <h3 className="text-lg font-bold text-text-primary">{item.subject || item.reason}</h3>

                  <p className="text-sm text-text-secondary line-clamp-2">
                    {item.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-text-muted pt-2">
                    <span>
                      Reporter:{' '}
                      <strong className="text-text-primary">
                        {item.reporter ? `${item.reporter.firstName} ${item.reporter.lastName}` : 'Anonymous'}
                      </strong>
                    </span>

                    {item.targetUser && (
                      <span>
                        Reported User:{' '}
                        <strong className="text-text-primary">
                          {item.targetUser.firstName} {item.targetUser.lastName}
                        </strong>{' '}
                        {item.targetUser.isBlocked && (
                          <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-400 border border-rose-500/30 font-bold">
                            BLOCKED
                          </span>
                        )}
                      </span>
                    )}

                    <span>Date: {new Date(item.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-3 border-t md:border-t-0 pt-4 md:pt-0 border-border-subtle">
                  <button
                    onClick={() => handleOpenReview(item)}
                    className="px-4 py-2 rounded-xl bg-accent-blue hover:bg-accent-blue/90 text-white font-semibold text-xs transition-all shadow-md flex items-center gap-2 whitespace-nowrap"
                  >
                    <span>🔍</span> Review Complaint
                  </button>

                  {item.targetUser && (
                    <button
                      onClick={() => blockUserMutation.mutate(item.targetUser!._id)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap border ${
                        item.targetUser.isBlocked
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20'
                          : 'bg-rose-500/10 text-rose-400 border-rose-500/20 hover:bg-rose-500/20'
                      }`}
                      title={item.targetUser.isBlocked ? 'Unblock user account' : 'Block user account'}
                    >
                      {item.targetUser.isBlocked ? '✓ Unblock' : '🚫 Block User'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Review & Moderation Modal */}
        <AnimatePresence>
          {activeComplaint && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-3xl rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-2xl p-6 md:p-8 max-h-[90vh] overflow-y-auto"
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between pb-4 border-b border-border-subtle mb-6">
                  <div>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-accent-blue/10 text-accent-blue border border-accent-blue/20">
                      {activeComplaint.ticketId || `TKT-${activeComplaint._id.slice(-6).toUpperCase()}`}
                    </span>
                    <h2 className="text-xl font-bold text-text-primary mt-1">
                      Review & Resolve Complaint Ticket
                    </h2>
                  </div>
                  <button
                    onClick={() => setActiveComplaint(null)}
                    className="p-2 rounded-xl text-text-muted hover:text-text-primary hover:bg-bg-surface-2 transition-all font-bold"
                  >
                    ✕
                  </button>
                </div>

                {/* Complaint Information Summary */}
                <div className="space-y-4 mb-6 p-4 rounded-xl bg-bg-surface-2 border border-border-subtle">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-accent-blue">
                      Category: {activeComplaint.category.replace('_', ' ')}
                    </span>
                    {getStatusBadge(activeComplaint.status)}
                  </div>

                  <h3 className="text-md font-bold text-text-primary">{activeComplaint.subject || activeComplaint.reason}</h3>

                  <p className="text-xs text-text-secondary whitespace-pre-wrap leading-relaxed">
                    {activeComplaint.description}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-3 border-t border-border-subtle text-text-muted">
                    {activeComplaint.reporter && (
                      <div>
                        Reporter: <strong className="text-text-primary">{activeComplaint.reporter.firstName} {activeComplaint.reporter.lastName}</strong> ({activeComplaint.reporter.email})
                      </div>
                    )}
                    {activeComplaint.targetUser && (
                      <div>
                        Reported Account: <strong className="text-text-primary">{activeComplaint.targetUser.firstName} {activeComplaint.targetUser.lastName}</strong> ({activeComplaint.targetUser.role})
                      </div>
                    )}
                  </div>
                </div>

                {/* Form to Update & Resolve */}
                <form onSubmit={handleSaveResolution} className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Select Status */}
                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1.5">
                        Set Complaint Status
                      </label>
                      <select
                        value={newStatus}
                        onChange={(e) => setNewStatus(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-xs focus:outline-none focus:border-accent-blue transition-all"
                      >
                        <option value="under_review">Under Admin Review</option>
                        <option value="resolved">Resolved</option>
                        <option value="dismissed">Dismissed</option>
                      </select>
                    </div>

                    {/* Account Action (FR-15 Rule) */}
                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1.5">
                        Administrative Action on Account
                      </label>
                      <select
                        value={adminActionTaken}
                        onChange={(e) => setAdminActionTaken(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-xs focus:outline-none focus:border-accent-blue transition-all"
                      >
                        <option value="NONE">No Action Necessary</option>
                        <option value="ACCOUNT_WARNED">Issue Account Warning</option>
                        <option value="ACCOUNT_BLOCKED">Block User Account</option>
                      </select>
                    </div>
                  </div>

                  {/* Resolution Notes for User */}
                  <div>
                    <label className="block text-xs font-semibold text-text-primary mb-1.5">
                      Resolution Notes (Visible to Reporter)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Explain the outcome and action taken to the reporter..."
                      value={resolutionNotes}
                      onChange={(e) => setResolutionNotes(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-xs placeholder:text-text-muted focus:outline-none focus:border-accent-blue transition-all resize-none"
                    />
                  </div>

                  {/* Internal Admin Notes */}
                  <div>
                    <label className="block text-xs font-semibold text-text-primary mb-1.5">
                      Internal Admin Notes (Private)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Internal audit trail or moderation evidence notes..."
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-xs placeholder:text-text-muted focus:outline-none focus:border-accent-blue transition-all resize-none"
                    />
                  </div>

                  {/* Footer Actions */}
                  <div className="flex justify-end gap-3 pt-4 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={() => setActiveComplaint(null)}
                      className="px-4 py-2 rounded-xl bg-bg-surface-2 text-text-secondary hover:text-text-primary text-xs font-medium transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={resolveMutation.isPending}
                      className="px-5 py-2 rounded-xl bg-accent-blue hover:bg-accent-blue/90 text-white font-semibold text-xs transition-all shadow-md flex items-center gap-2 disabled:opacity-50"
                    >
                      <span>➔</span>
                      {resolveMutation.isPending ? 'Saving...' : 'Save & Complete Review'}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </AppShell>
  );
};

export default AdminComplaintsPage;
