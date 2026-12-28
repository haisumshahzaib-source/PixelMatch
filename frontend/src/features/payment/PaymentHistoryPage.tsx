/**
 * PaymentHistoryPage — Escrow & Earnings Tracker (FR-10)
 *
 * Features:
 * - Full payment history with status badges
 * - Summary cards: total earned, held in escrow, pending
 * - Release escrow action for released payments
 * - Responsive table/card layout
 */

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { getPaymentHistory, releaseEscrow } from '@/api/payment.api';

// ─── Status Badge ─────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  unpaid:          { label: 'Unpaid',         cls: 'bg-red-400/15 text-red-400' },
  partial:         { label: 'Partial',         cls: 'bg-amber-400/15 text-amber-400' },
  paid:            { label: 'Paid',            cls: 'bg-emerald-400/15 text-emerald-400' },
  refunded:        { label: 'Refunded',        cls: 'bg-border-subtle/60 text-text-muted' },
  held_in_escrow:  { label: 'In Escrow',       cls: 'bg-violet-400/15 text-violet-400' },
  released:        { label: 'Released',        cls: 'bg-accent-blue/15 text-accent-blue' },
};

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const cfg = STATUS_CONFIG[status] || { label: status, cls: 'bg-border-subtle/60 text-text-muted' };
  return (
    <span className={`px-3 py-1 rounded-full text-label font-semibold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
};

// ─── Summary Stat ─────────────────────────────────────────────────────────────

const SummaryCard: React.FC<{ label: string; value: string; color: string; icon: string }> = ({ label, value, color, icon }) => (
  <div
    className="bg-bg-surface border border-border-subtle rounded-2xl p-5 flex items-center gap-4"
    style={{ borderLeftColor: color, borderLeftWidth: 3 }}
  >
    <div className="text-2xl">{icon}</div>
    <div>
      <p className="text-caption text-text-muted uppercase tracking-wider font-medium">{label}</p>
      <p className="text-h2 font-bold text-text-primary">{value}</p>
    </div>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

/*
  { _id: 'pay1', booking: { _id: 'b1', eventType: 'Wedding Photography' }, payer: { _id: 'c1', fullName: 'Ahmed Raza', email: 'ahmed@email.com' }, payee: { _id: 'p1', fullName: 'Ali Hassan', email: 'ali@email.com' }, paymentType: 'client_to_contractor', amount: 120000, status: 'released', paidAt: '2025-02-20T09:00:00Z', createdAt: '2025-02-18T10:00:00Z' },
  { _id: 'pay2', booking: { _id: 'b2', eventType: 'Brand Fashion Shoot' }, payer: { _id: 'c2', fullName: 'Sara Khan', email: 'sara@email.com' }, payee: { _id: 'p1', fullName: 'Ali Hassan', email: 'ali@email.com' }, paymentType: 'client_to_contractor', amount: 85000, status: 'held_in_escrow', createdAt: '2025-03-01T10:00:00Z' },
  { _id: 'pay3', booking: { _id: 'b3', eventType: 'Corporate Event' }, payer: { _id: 'c3', fullName: 'Mehwish Corp', email: 'info@mehwish.com' }, payee: { _id: 'p1', fullName: 'Ali Hassan', email: 'ali@email.com' }, paymentType: 'client_to_contractor', amount: 60000, status: 'paid', paidAt: '2025-01-15T09:00:00Z', createdAt: '2025-01-13T10:00:00Z' },
  { _id: 'pay4', booking: { _id: 'b4', eventType: 'Portrait Session' }, payer: { _id: 'c4', fullName: 'Bilal Chaudhry', email: 'bilal@email.com' }, payee: { _id: 'p1', fullName: 'Ali Hassan', email: 'ali@email.com' }, paymentType: 'client_to_contractor', amount: 25000, status: 'unpaid', createdAt: '2025-03-10T10:00:00Z' },
*/

export const PaymentHistoryPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'held_in_escrow' | 'released' | 'paid' | 'unpaid'>('all');

  const { data: payments = [], isLoading } = useQuery({
    queryKey: ['payment-history'],
    queryFn: getPaymentHistory,
  });

  const releaseMutation = useMutation({
    mutationFn: releaseEscrow,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['payment-history'] }),
  });

  const filtered = filter === 'all' ? payments : payments.filter((p) => p.status === filter);

  // ── Summary aggregates
  const totalEarned   = payments.filter((p) => ['paid', 'released'].includes(p.status)).reduce((s, p) => s + p.amount, 0);
  const inEscrow      = payments.filter((p) => p.status === 'held_in_escrow').reduce((s, p) => s + p.amount, 0);
  const pendingAmount = payments.filter((p) => p.status === 'unpaid').reduce((s, p) => s + p.amount, 0);

  return (
    <AppShell>
      <div className="w-full flex flex-col gap-8 pb-16">

        {/* ── Header ── */}
        <div>
          <h1 className="text-h1 font-bold text-text-primary">Payment History</h1>
          <p className="text-body-sm text-text-muted mt-1">Track your earnings, escrow holds, and payouts</p>
        </div>

        {/* ── Summary Cards ── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SummaryCard label="Total Earned" value={`Rs. ${totalEarned.toLocaleString()}`} color="#3B7EF6" icon="💰" />
          <SummaryCard label="Held in Escrow" value={`Rs. ${inEscrow.toLocaleString()}`} color="#8B5CF6" icon="🔒" />
          <SummaryCard label="Awaiting Payment" value={`Rs. ${pendingAmount.toLocaleString()}`} color="#F59E0B" icon="⏳" />
        </div>

        {/* ── Filter Tabs ── */}
        <div className="flex items-center gap-2 flex-wrap">
          {(['all', 'held_in_escrow', 'released', 'paid', 'unpaid'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-xl text-body-sm font-semibold transition-all ${
                filter === f
                  ? 'bg-accent-blue text-white shadow-md shadow-accent-blue/30'
                  : 'bg-bg-surface border border-border-subtle text-text-muted hover:text-text-primary'
              }`}
            >
              {f === 'all' ? 'All' : STATUS_CONFIG[f]?.label || f}
            </button>
          ))}
        </div>

        {/* ── Payment List ── */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 rounded-full border-2 border-accent-blue border-t-transparent animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-16 text-center">
            <p className="text-3xl mb-3">💳</p>
            <p className="text-body font-semibold text-text-primary">No payments found</p>
            <p className="text-caption text-text-muted mt-1">Payments will appear here after clients book you.</p>
          </div>
        ) : (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden">
            {/* Table header — desktop */}
            <div className="hidden md:grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-4 px-6 py-3 border-b border-border-subtle bg-bg-surface-2">
              {['Session', 'Client', 'Amount', 'Status', 'Action'].map((h) => (
                <span key={h} className="text-caption text-text-muted uppercase tracking-wider font-semibold">{h}</span>
              ))}
            </div>

            <AnimatePresence>
              {filtered.map((pay, idx) => {
                const booking = typeof pay.booking === 'object' ? pay.booking : { eventType: 'Session', _id: pay.booking };
                const payer   = typeof pay.payer  === 'object' ? pay.payer  : { fullName: 'Client', email: '', _id: pay.payer };
                return (
                  <motion.div
                    key={pay._id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    className="grid grid-cols-1 md:grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-2 md:gap-4 px-6 py-4 border-b border-border-subtle last:border-0 items-center hover:bg-bg-surface-2 transition-colors"
                  >
                    <div>
                      <p className="text-body-sm font-semibold text-text-primary">{(booking as any).eventType || 'Photography Session'}</p>
                      <p className="text-caption text-text-muted">{pay.createdAt ? new Date(pay.createdAt).toLocaleDateString('en-PK', { month: 'short', day: 'numeric', year: 'numeric' }) : '-'}</p>
                    </div>
                    <div>
                      <p className="text-body-sm text-text-secondary">{(payer as any).fullName}</p>
                      <p className="text-caption text-text-muted">{(payer as any).email}</p>
                    </div>
                    <div>
                      <p className="text-body-sm font-bold text-text-primary">Rs. {pay.amount.toLocaleString()}</p>
                    </div>
                    <div>
                      <StatusBadge status={pay.status} />
                    </div>
                    <div>
                      {pay.status === 'held_in_escrow' && (
                        <button
                          onClick={() => releaseMutation.mutate(pay._id)}
                          disabled={releaseMutation.isPending}
                          className="px-3 py-1.5 rounded-lg bg-accent-blue text-white text-label font-semibold hover:bg-blue-500 transition-colors disabled:opacity-60"
                        >
                          {releaseMutation.isPending ? '...' : 'Release'}
                        </button>
                      )}
                      {pay.status === 'released' && (
                        <span className="text-caption text-emerald-400 font-medium">
                          ✓ Paid {pay.paidAt ? new Date(pay.paidAt).toLocaleDateString('en-PK', { month: 'short', day: 'numeric' }) : ''}
                        </span>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

      </div>
    </AppShell>
  );
};

export default PaymentHistoryPage;
