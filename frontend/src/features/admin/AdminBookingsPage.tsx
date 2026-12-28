/**
 * PixelMatch — AdminBookingsPage (FR-17 / TASK-017)
 * Comprehensive booking management and lifecycle moderation panel for administrators.
 */

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { useToast } from '@/context/AppToastContext';
import {
  getAdminBookings,
  updateAdminBookingStatus,
  AdminBookingItem,
  ADMIN_LIVE_QUERY,
} from '@/api/admin.api';

const STATUS_TABS = [
  { id: 'ALL', label: 'All Bookings' },
  { id: 'pending', label: 'Pending' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'disputed', label: 'Disputed' },
  { id: 'cancelled', label: 'Cancelled' },
];

const STATUS_BADGES: Record<string, { bg: string; text: string; label: string }> = {
  pending: { bg: 'bg-amber-500/10', text: 'text-amber-400', label: 'Pending' },
  accepted: { bg: 'bg-blue-500/10', text: 'text-blue-400', label: 'Accepted' },
  confirmed: { bg: 'bg-indigo-500/10', text: 'text-indigo-400', label: 'Confirmed' },
  in_progress: { bg: 'bg-cyan-500/10', text: 'text-cyan-400', label: 'In Progress' },
  completed: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', label: 'Completed' },
  cancelled: { bg: 'bg-zinc-500/10', text: 'text-zinc-400', label: 'Cancelled' },
  rejected: { bg: 'bg-rose-500/10', text: 'text-rose-400', label: 'Rejected' },
  disputed: { bg: 'bg-purple-500/10', text: 'text-purple-400', label: 'Disputed' },
};

const AdminBookingsPage: React.FC = () => {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<AdminBookingItem | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<string>('');
  const [overrideNote, setOverrideNote] = useState<string>('');

  const { data: bookings = [], isLoading, isError } = useQuery({
    queryKey: ['adminBookings', selectedStatus],
    ...ADMIN_LIVE_QUERY,
    queryFn: () => getAdminBookings({ status: selectedStatus !== 'ALL' ? selectedStatus : undefined }),
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ bookingId, status, note }: { bookingId: string; status: string; note?: string }) =>
      updateAdminBookingStatus(bookingId, status, note),
    onSuccess: (data) => {
      showToast(`Booking status updated to ${data.status.toUpperCase()}.`, 'success');
      queryClient.invalidateQueries({ queryKey: ['adminBookings'] });
      setSelectedBooking(null);
      setOverrideStatus('');
      setOverrideNote('');
    },
    onError: (err: any) => {
      showToast(err.response?.data?.message || err.message || 'Failed to update booking status.', 'error');
    },
  });

  const filteredBookings = bookings.filter((b) => {
    const clientName = `${b.client?.firstName || ''} ${b.client?.lastName || ''} ${b.client?.fullName || ''} ${b.client?.email || ''}`.toLowerCase();
    const contractorName = `${b.contractor?.firstName || ''} ${b.contractor?.lastName || ''} ${b.contractor?.fullName || ''} ${b.contractor?.email || ''}`.toLowerCase();
    const eventType = (b.eventType || '').toLowerCase();
    const location = (b.location || '').toLowerCase();
    const id = (b._id || '').toLowerCase();
    const query = search.toLowerCase();

    return (
      clientName.includes(query) ||
      contractorName.includes(query) ||
      eventType.includes(query) ||
      location.includes(query) ||
      id.includes(query)
    );
  });

  const totalCount = bookings.length;
  const pendingCount = bookings.filter((b) => b.status === 'pending').length;
  const confirmedCount = bookings.filter((b) => ['confirmed', 'accepted', 'in_progress'].includes(b.status)).length;
  const completedCount = bookings.filter((b) => b.status === 'completed').length;
  const disputedCount = bookings.filter((b) => b.status === 'disputed').length;

  const handleOpenDetail = (booking: AdminBookingItem) => {
    setSelectedBooking(booking);
    setOverrideStatus(booking.status);
    setOverrideNote(booking.cancellationReason || '');
  };

  const handleOverrideSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    if (!overrideStatus) {
      showToast('Select a valid status.', 'error');
      return;
    }
    updateStatusMutation.mutate({
      bookingId: selectedBooking._id,
      status: overrideStatus,
      note: overrideNote,
    });
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center font-bold text-lg">
              📅
            </span>
            Booking Management
          </h1>
          <p className="text-text-secondary mt-1 text-sm">
            Monitor, inspect, and moderate all platform booking requests, team assignments, and escrow transactions.
          </p>
        </div>

        {/* Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Total Bookings</p>
            <p className="text-2xl font-bold text-text-primary mt-1">{totalCount}</p>
          </div>
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Pending Approval</p>
            <p className="text-2xl font-bold text-amber-400 mt-1">{pendingCount}</p>
          </div>
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Active / Confirmed</p>
            <p className="text-2xl font-bold text-indigo-400 mt-1">{confirmedCount}</p>
          </div>
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Completed</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1">{completedCount}</p>
          </div>
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4">
            <p className="text-xs text-text-secondary">Disputed</p>
            <p className="text-2xl font-bold text-purple-400 mt-1">{disputedCount}</p>
          </div>
        </div>

        {/* Filters and Search */}
        <div className="flex flex-col gap-4 mb-6">
          <div className="flex flex-wrap gap-2">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSelectedStatus(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  selectedStatus === tab.id
                    ? 'bg-accent-blue text-white shadow-md shadow-accent-blue/20'
                    : 'bg-bg-surface border border-border-subtle text-text-secondary hover:text-text-primary hover:border-border-muted'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <input
              type="text"
              placeholder="Search by client, photographer, shoot type, location, or booking ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-bg-surface border border-border-subtle rounded-xl px-4 py-2.5 text-sm text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:border-accent-blue transition-colors"
            />
          </div>
        </div>

        {/* Bookings Table */}
        <div className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden">
          {isLoading ? (
            <div className="py-20 text-center text-text-secondary text-sm">Loading bookings...</div>
          ) : isError ? (
            <div className="py-20 text-center text-rose-400 text-sm">Failed to load bookings.</div>
          ) : filteredBookings.length === 0 ? (
            <div className="py-20 text-center">
              <p className="text-3xl mb-2">📋</p>
              <p className="font-semibold text-text-primary">No bookings found</p>
              <p className="text-text-secondary text-sm mt-1">Try switching status filters or clearing your search query.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-subtle bg-bg-base/40 text-[11px] font-bold text-text-secondary uppercase tracking-wider">
                    <th className="py-3 px-4">Event & Date</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Contractor / Lead</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle text-sm">
                  {filteredBookings.map((b) => {
                    const badge = STATUS_BADGES[b.status] || {
                      bg: 'bg-zinc-500/10',
                      text: 'text-zinc-400',
                      label: b.status,
                    };

                    const eventDate = b.eventDate ? new Date(b.eventDate).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    }) : 'TBD';

                    const clientName = b.client?.fullName || `${b.client?.firstName || ''} ${b.client?.lastName || ''}`.trim() || 'Client';
                    const contractorName = b.contractor?.fullName || `${b.contractor?.firstName || ''} ${b.contractor?.lastName || ''}`.trim() || 'Photographer';

                    return (
                      <tr key={b._id} className="hover:bg-bg-base/30 transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-text-primary">{b.eventType || 'Photo Shoot'}</p>
                          <p className="text-xs text-text-secondary flex items-center gap-1.5 mt-0.5">
                            <span>📅 {eventDate}{(b.eventDays ?? 1) > 1 && ` · ${b.eventDays} days`}</span>
                            {b.location && <span>• 📍 {b.location}</span>}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={b.client?.avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${clientName}`}
                              alt={clientName}
                              className="w-8 h-8 rounded-full bg-bg-base object-cover border border-border-subtle"
                            />
                            <div>
                              <p className="font-medium text-text-primary">{clientName}</p>
                              <p className="text-xs text-text-secondary">{b.client?.email || 'No email'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={b.contractor?.avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${contractorName}`}
                              alt={contractorName}
                              className="w-8 h-8 rounded-full bg-bg-base object-cover border border-border-subtle"
                            />
                            <div>
                              <p className="font-medium text-text-primary">{contractorName}</p>
                              <p className="text-xs text-text-secondary">{b.contractor?.email || 'No email'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-text-primary">
                          PKR {(b.agreedPrice || b.totalPrice || 0).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wide ${badge.bg} ${badge.text}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => handleOpenDetail(b)}
                            className="px-3 py-1.5 text-xs rounded-xl bg-accent-blue/10 text-accent-blue hover:bg-accent-blue/20 font-medium transition-colors"
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Manage Booking Detail Modal */}
        <AnimatePresence>
          {selectedBooking && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-bg-surface border border-border-subtle rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl"
              >
                <div className="flex items-center justify-between pb-4 border-b border-border-subtle mb-5">
                  <div>
                    <h2 className="text-lg font-bold text-text-primary">Booking Lifecycle Inspection</h2>
                    <p className="text-xs text-text-secondary mt-0.5">Booking ID: {selectedBooking._id}</p>
                  </div>
                  <button
                    onClick={() => setSelectedBooking(null)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-bg-base transition-colors"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                  {/* Client Info */}
                  <div className="bg-bg-base/50 border border-border-subtle rounded-xl p-4">
                    <p className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">Client Details</p>
                    <p className="font-semibold text-text-primary">
                      {selectedBooking.client?.fullName || `${selectedBooking.client?.firstName || ''} ${selectedBooking.client?.lastName || ''}`.trim() || 'Client'}
                    </p>
                    <p className="text-xs text-text-secondary mt-1">📧 {selectedBooking.client?.email || 'N/A'}</p>
                    {selectedBooking.client?.phone && (
                      <p className="text-xs text-text-secondary mt-0.5">📞 {selectedBooking.client.phone}</p>
                    )}
                  </div>

                  {/* Contractor Info */}
                  <div className="bg-bg-base/50 border border-border-subtle rounded-xl p-4">
                    <p className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">Contractor / Lead</p>
                    <p className="font-semibold text-text-primary">
                      {selectedBooking.contractor?.fullName || `${selectedBooking.contractor?.firstName || ''} ${selectedBooking.contractor?.lastName || ''}`.trim() || 'Photographer'}
                    </p>
                    <p className="text-xs text-text-secondary mt-1">📧 {selectedBooking.contractor?.email || 'N/A'}</p>
                    {selectedBooking.contractor?.phone && (
                      <p className="text-xs text-text-secondary mt-0.5">📞 {selectedBooking.contractor.phone}</p>
                    )}
                  </div>
                </div>

                {/* Event & Escrow Info */}
                <div className="bg-bg-base/50 border border-border-subtle rounded-xl p-4 mb-6 space-y-2">
                  <p className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">Shoot & Financial Specifications</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                    <div>
                      <span className="text-xs text-text-secondary block">Shoot Category</span>
                      <span className="font-semibold text-text-primary">{selectedBooking.eventType}</span>
                    </div>
                    <div>
                      <span className="text-xs text-text-secondary block">Event Date</span>
                      <span className="font-semibold text-text-primary">
                        {selectedBooking.eventDate ? new Date(selectedBooking.eventDate).toLocaleDateString() : 'TBD'}
                        {(selectedBooking.eventDays ?? 1) > 1 && selectedBooking.eventEndDate &&
                          ` – ${new Date(selectedBooking.eventEndDate).toLocaleDateString()} (${selectedBooking.eventDays} days)`}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-text-secondary block">Agreed Escrow</span>
                      <span className="font-bold text-emerald-400">
                        PKR {(selectedBooking.agreedPrice || selectedBooking.totalPrice || 0).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-text-secondary block">Location</span>
                      <span className="font-medium text-text-primary">{selectedBooking.location || 'Not provided'}</span>
                    </div>
                    <div>
                      <span className="text-xs text-text-secondary block">Duration</span>
                      <span className="font-medium text-text-primary">{selectedBooking.duration ? `${selectedBooking.duration} hours` : 'Standard'}</span>
                    </div>
                    <div>
                      <span className="text-xs text-text-secondary block">Current Status</span>
                      <span className="font-semibold text-accent-blue uppercase text-xs">{selectedBooking.status}</span>
                    </div>
                  </div>

                  {selectedBooking.notes && (
                    <div className="pt-2 border-t border-border-subtle mt-3">
                      <span className="text-xs text-text-secondary block font-semibold">Client Notes:</span>
                      <p className="text-xs text-text-primary mt-1">{selectedBooking.notes}</p>
                    </div>
                  )}

                  {/* Assigned Freelancers (Multi-Crew / FR-5) */}
                  {selectedBooking.assignedFreelancers && selectedBooking.assignedFreelancers.length > 0 && (
                    <div className="pt-2 border-t border-border-subtle mt-3">
                      <span className="text-xs text-text-secondary block font-semibold mb-2">Sub-Contractor Crew (FR-5):</span>
                      <div className="space-y-1.5">
                        {selectedBooking.assignedFreelancers.map((f, i) => (
                          <div key={i} className="flex items-center justify-between text-xs bg-bg-surface p-2 rounded-lg">
                            <span className="font-medium text-text-primary">
                              {f.freelancer?.fullName || f.freelancer?.email || 'Freelancer'} ({f.role})
                            </span>
                            <span className="text-text-secondary">
                              PKR {f.agreedRate} • <span className="uppercase text-[10px] text-emerald-400">{f.status}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Admin Status Override Form */}
                <form onSubmit={handleOverrideSubmit} className="space-y-4 pt-2">
                  <div className="border-t border-border-subtle pt-4">
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Admin Status Override (FR-17)
                    </label>
                    <select
                      value={overrideStatus}
                      onChange={(e) => setOverrideStatus(e.target.value)}
                      className="w-full bg-bg-base border border-border-subtle rounded-xl px-4 py-2.5 text-sm text-text-primary focus:outline-none focus:border-accent-blue"
                    >
                      <option value="pending">Pending</option>
                      <option value="accepted">Accepted</option>
                      <option value="confirmed">Confirmed (Escrow Funded)</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed (Release Escrow)</option>
                      <option value="disputed">Disputed (Hold Escrow)</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                      Moderation / Cancellation Note
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Optional reason for status adjustment or dispute resolution..."
                      value={overrideNote}
                      onChange={(e) => setOverrideNote(e.target.value)}
                      className="w-full bg-bg-base border border-border-subtle rounded-xl px-4 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-blue resize-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={() => setSelectedBooking(null)}
                      className="px-4 py-2 text-sm text-text-secondary hover:text-text-primary transition-colors"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={updateStatusMutation.isPending}
                      className="px-5 py-2 rounded-xl bg-accent-blue text-white text-sm font-medium hover:bg-accent-blue/90 transition-colors disabled:opacity-50"
                    >
                      {updateStatusMutation.isPending ? 'Updating...' : 'Apply Status Update'}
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

export default AdminBookingsPage;
