/**
 * PixelMatch — ComplaintsPage (FR-15)
 * Allows End Users and Photographers to submit complaints/reports
 * and track their resolution status.
 */

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { useToast } from '@/context/AppToastContext';
import {
  getUserComplaints,
  submitComplaint,
  SubmitComplaintPayload,
  Complaint,
} from '@/api/complaint.api';
import { getClientBookings } from '@/api/booking.api';

const COMPLAINT_CATEGORIES = [
  { id: 'SERVICE_QUALITY', label: 'Service Quality Issue' },
  { id: 'INAPPROPRIATE_BEHAVIOR', label: 'Inappropriate Account / Behavior' },
  { id: 'PAYMENT_ISSUE', label: 'Payment / Refund Dispute' },
  { id: 'NO_SHOW', label: 'No Show / Cancellation' },
  { id: 'COMMUNICATION', label: 'Unresponsive / Poor Communication' },
  { id: 'OTHER', label: 'Other Concern' },
];

const ComplaintsPage: React.FC = () => {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'my_tickets' | 'new_ticket'>('my_tickets');

  // Form state
  const [category, setCategory] = useState('SERVICE_QUALITY');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [targetUser, setTargetUser] = useState('');
  const [selectedBooking, setSelectedBooking] = useState('');

  // Fetch user complaints
  const { data: complaints = [], isLoading } = useQuery({
    queryKey: ['userComplaints'],
    queryFn: getUserComplaints,
  });

  // Fetch user bookings for booking selector
  const { data: bookings = [] } = useQuery({
    queryKey: ['myBookingsForComplaints'],
    queryFn: getClientBookings,
  });

  // Submit mutation
  const submitMutation = useMutation({
    mutationFn: (payload: SubmitComplaintPayload) => submitComplaint(payload),
    onSuccess: () => {
      showToast('Complaint ticket submitted successfully. An Admin will review it shortly.', 'success');
      queryClient.invalidateQueries({ queryKey: ['userComplaints'] });
      // Reset form
      setSubject('');
      setDescription('');
      setTargetUser('');
      setSelectedBooking('');
      setActiveTab('my_tickets');
    },
    onError: (err: Error) => {
      showToast(err.message || 'Failed to submit complaint.', 'error');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) {
      showToast('Please provide a subject or reason for your complaint.', 'error');
      return;
    }
    if (!description.trim()) {
      showToast('Please provide a detailed description of your issue.', 'error');
      return;
    }

    submitMutation.mutate({
      category,
      subject: subject.trim(),
      description: description.trim(),
      targetUser: targetUser.trim() || undefined,
      booking: selectedBooking || undefined,
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'resolved':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            ✓ Resolved
          </span>
        );
      case 'under_review':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
            ⏳ Under Admin Review
          </span>
        );
      case 'dismissed':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
            ✕ Dismissed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
            ⚠ Open
          </span>
        );
    }
  };

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center font-bold text-lg">
                🛡
              </span>
              Complaint & Dispute Resolution
            </h1>
            <p className="text-text-secondary mt-1 text-sm">
              Report inappropriate accounts, service issues, or disputes. All reports are carefully reviewed by our Admin team.
            </p>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center bg-bg-surface-2 p-1.5 rounded-xl border border-border-subtle self-start md:self-auto">
            <button
              onClick={() => setActiveTab('my_tickets')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeTab === 'my_tickets'
                  ? 'bg-accent-blue text-white shadow-md'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              My Complaints ({complaints.length})
            </button>
            <button
              onClick={() => setActiveTab('new_ticket')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === 'new_ticket'
                  ? 'bg-accent-blue text-white shadow-md'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span>+</span> Submit Complaint
            </button>
          </div>
        </div>

        {/* Content Tabs */}
        <AnimatePresence mode="wait">
          {activeTab === 'my_tickets' ? (
            <motion.div
              key="my_tickets"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              {isLoading ? (
                <div className="py-12 text-center text-text-secondary">Loading your complaint tickets...</div>
              ) : complaints.length === 0 ? (
                <div className="p-12 text-center rounded-2xl bg-bg-surface-1 border border-border-subtle">
                  <div className="w-12 h-12 rounded-2xl bg-bg-surface-2 text-text-muted flex items-center justify-center mx-auto mb-3 text-2xl">
                    📄
                  </div>
                  <h3 className="text-lg font-bold text-text-primary mb-1">No Complaints Submitted</h3>
                  <p className="text-sm text-text-secondary mb-6">
                    You have not filed any complaints or reported any issues yet.
                  </p>
                  <button
                    onClick={() => setActiveTab('new_ticket')}
                    className="px-5 py-2.5 rounded-xl bg-accent-blue text-white font-medium hover:bg-accent-blue/90 transition-all inline-flex items-center gap-2"
                  >
                    <span>+</span> Submit New Complaint
                  </button>
                </div>
              ) : (
                complaints.map((item: Complaint) => (
                  <div
                    key={item._id}
                    className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle hover:border-border-medium transition-all"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-bg-surface-2 text-text-muted border border-border-subtle">
                            {item.ticketId || `TKT-${item._id.slice(-6).toUpperCase()}`}
                          </span>
                          <span className="text-xs font-semibold uppercase tracking-wider text-accent-blue">
                            {item.category.replace('_', ' ')}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-text-primary">{item.subject || item.reason}</h3>
                      </div>
                      <div className="flex items-center gap-3">
                        {getStatusBadge(item.status)}
                      </div>
                    </div>

                    <p className="text-sm text-text-secondary mb-4 leading-relaxed bg-bg-surface-2 p-4 rounded-xl border border-border-subtle">
                      {item.description}
                    </p>

                    {/* Additional Details */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-text-muted pt-2 border-t border-border-subtle">
                      {item.targetUser && (
                        <div className="flex items-center gap-2">
                          <span>👤</span>
                          <span>
                            Reported User: <strong className="text-text-primary">{item.targetUser.firstName} {item.targetUser.lastName}</strong> ({item.targetUser.email})
                          </span>
                        </div>
                      )}

                      {item.booking && (
                        <div className="flex items-center gap-2">
                          <span>📅</span>
                          <span>
                            Associated Booking: <strong className="text-text-primary">{item.booking.title}</strong>
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <span>🕒</span>
                        <span>Submitted on {new Date(item.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    {/* Admin Resolution Feedback */}
                    {(item.resolutionNotes || item.resolution) && (
                      <div className="mt-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-sm">
                        <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1">
                          <span>✓</span> Admin Resolution Notes
                        </div>
                        <p className="text-text-secondary text-xs">
                          {item.resolutionNotes || item.resolution}
                        </p>
                      </div>
                    )}
                  </div>
                ))
              )}
            </motion.div>
          ) : (
            <motion.div
              key="new_ticket"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="p-6 md:p-8 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-xl"
            >
              <h2 className="text-xl font-bold text-text-primary mb-2">Submit a Complaint / Report</h2>
              <p className="text-sm text-text-secondary mb-6">
                Please fill out the form below with as much detail as possible. Our Admin team will evaluate every report carefully before taking administrative action.
              </p>

              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Category */}
                <div>
                  <label className="block text-sm font-semibold text-text-primary mb-2">
                    Complaint Category <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {COMPLAINT_CATEGORIES.map((cat) => (
                      <button
                        type="button"
                        key={cat.id}
                        onClick={() => setCategory(cat.id)}
                        className={`p-3 rounded-xl border text-left text-xs font-semibold transition-all ${
                          category === cat.id
                            ? 'border-accent-blue bg-accent-blue/10 text-accent-blue shadow-sm'
                            : 'border-border-subtle bg-bg-surface-2 text-text-secondary hover:border-border-medium'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Subject */}
                <div>
                  <label className="block text-sm font-semibold text-text-primary mb-2">
                    Subject / Reason <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Unprofessional behavior during photo session"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-blue transition-all"
                  />
                </div>

                {/* Optional Booking Selection */}
                {bookings.length > 0 && (
                  <div>
                    <label className="block text-sm font-semibold text-text-primary mb-2">
                      Associated Booking (Optional)
                    </label>
                    <select
                      value={selectedBooking}
                      onChange={(e) => setSelectedBooking(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary focus:outline-none focus:border-accent-blue transition-all"
                    >
                      <option value="">-- Select Booking --</option>
                      {bookings.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.eventType || 'Booking'} ({new Date(b.eventDate).toLocaleDateString()}) - ${b.agreedPrice || 0}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Detailed Description */}
                <div>
                  <label className="block text-sm font-semibold text-text-primary mb-2">
                    Detailed Description <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={5}
                    required
                    placeholder="Provide detailed facts, timestamps, and context regarding this issue..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-blue transition-all resize-none"
                  />
                </div>

                {/* Submit Action */}
                <div className="flex justify-end gap-3 pt-4 border-t border-border-subtle">
                  <button
                    type="button"
                    onClick={() => setActiveTab('my_tickets')}
                    className="px-5 py-2.5 rounded-xl bg-bg-surface-2 text-text-secondary hover:text-text-primary text-sm font-medium transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitMutation.isPending}
                    className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm transition-all shadow-lg flex items-center gap-2 disabled:opacity-50"
                  >
                    <span>➔</span>
                    {submitMutation.isPending ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </AppShell>
  );
};

export default ComplaintsPage;
