/**
 * PixelMatch — AdminPaymentsPage (Order Item 6 / FR-10)
 * Allows platform administrators to review uploaded payment proofs,
 * inspect manual transfer receipts, and confirm (transition to held_in_escrow)
 * or reject proofs (with reason, reverting to unpaid).
 */

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import AppShell from '@/components/layout/AppShell';
import {
  getAdminPayments,
  confirmAdminPaymentProof,
  rejectAdminPaymentProof,
  AdminPaymentItem,
  ADMIN_LIVE_QUERY,
} from '@/api/admin.api';

const AdminPaymentsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('processing');
  const [selectedProofUrl, setSelectedProofUrl] = useState<string | null>(null);
  const [rejectingPayment, setRejectingPayment] = useState<AdminPaymentItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: payments = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['adminPayments', statusFilter],
    queryFn: () => getAdminPayments(statusFilter === 'all' ? undefined : { status: statusFilter }),
    ...ADMIN_LIVE_QUERY,
  });

  const confirmMutation = useMutation({
    mutationFn: (paymentId: string) => confirmAdminPaymentProof(paymentId),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['adminPayments'] });
      queryClient.invalidateQueries({ queryKey: ['adminDashboardStats'] });
    },
    onError: (err: any) => {
      setActionError(err.response?.data?.message || err.message || 'Failed to confirm payment proof');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      rejectAdminPaymentProof(paymentId, reason),
    onSuccess: () => {
      setActionError(null);
      setRejectingPayment(null);
      setRejectionReason('');
      queryClient.invalidateQueries({ queryKey: ['adminPayments'] });
      queryClient.invalidateQueries({ queryKey: ['adminDashboardStats'] });
    },
    onError: (err: any) => {
      setActionError(err.response?.data?.message || err.message || 'Failed to reject payment proof');
    },
  });

  const handleOpenRejectModal = (payment: AdminPaymentItem) => {
    setRejectingPayment(payment);
    setRejectionReason('Transaction reference unverified or receipt screenshot unclear.');
  };

  const handleConfirmReject = () => {
    if (!rejectingPayment) return;
    rejectMutation.mutate({
      paymentId: rejectingPayment._id,
      reason: rejectionReason.trim() || 'Payment proof rejected by administrator.',
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'processing':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">Pending Review</span>;
      case 'held_in_escrow':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Held in Escrow</span>;
      case 'released':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">Released</span>;
      case 'unpaid':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20">Unpaid</span>;
      default:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-800 text-slate-300">{status}</span>;
    }
  };

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-white flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-indigo-600/10 text-indigo-400 flex items-center justify-center font-bold text-xl border border-indigo-500/20">
                💳
              </span>
              Escrow Payment Verifications
            </h1>
            <p className="text-slate-400 mt-1 text-sm">
              Review client payment proofs, verify bank transfers, and transition funds securely into escrow.
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {[
              { id: 'processing', label: 'Under Review' },
              { id: 'held_in_escrow', label: 'Escrow Secured' },
              { id: 'unpaid', label: 'Unpaid' },
              { id: 'all', label: 'All Payments' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
                  statusFilter === tab.id
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Global Error Banner */}
        {actionError && (
          <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center justify-between">
            <span>{actionError}</span>
            <button onClick={() => setActionError(null)} className="text-xs text-rose-300 hover:text-white underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Content Table / Cards */}
        {isLoading ? (
          <div className="p-12 text-center text-slate-400 bg-slate-900/40 rounded-2xl border border-slate-800">
            <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            Loading payment records...
          </div>
        ) : isError ? (
          <div className="p-8 text-center text-rose-400 bg-rose-950/20 rounded-2xl border border-rose-900/30">
            Failed to load payment records. <button onClick={() => refetch()} className="underline ml-2">Retry</button>
          </div>
        ) : payments.length === 0 ? (
          <div className="p-16 text-center text-slate-400 bg-slate-900/20 rounded-2xl border border-slate-800/80">
            <span className="text-4xl block mb-3">🧾</span>
            <p className="font-semibold text-slate-200 text-base">No payment records found</p>
            <p className="text-xs text-slate-500 mt-1">There are no payments matching status '{statusFilter}'.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/40 backdrop-blur-sm">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-900/80 border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-6 py-4">Payer & Booking</th>
                  <th className="px-6 py-4">Payee (Photographer)</th>
                  <th className="px-6 py-4">Amount</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Proof Receipt</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {payments.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-800/30 transition-colors">
                    {/* Payer & Booking */}
                    <td className="px-6 py-4">
                      <div className="font-semibold text-white">{p.payer?.fullName || 'Client'}</div>
                      <div className="text-xs text-slate-500">{p.payer?.email}</div>
                      {p.booking && (
                        <div className="mt-1 text-xs text-indigo-400">
                          {p.booking.eventType} • {new Date(p.booking.eventDate).toLocaleDateString()}
                        </div>
                      )}
                    </td>

                    {/* Payee */}
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-200">{p.payee?.fullName || 'Photographer'}</div>
                      <div className="text-xs text-slate-500">{p.payee?.email}</div>
                    </td>

                    {/* Amount */}
                    <td className="px-6 py-4">
                      <div className="text-base font-bold text-white">Rs. {p.amount?.toLocaleString()}</div>
                      {p.notes && <div className="text-xs text-slate-400 max-w-xs truncate" title={p.notes}>{p.notes}</div>}
                    </td>

                    {/* Status */}
                    <td className="px-6 py-4">
                      {getStatusBadge(p.status)}
                      {p.rejectionReason && (
                        <div className="text-xs text-rose-400 mt-1 max-w-xs" title={p.rejectionReason}>
                          Reason: {p.rejectionReason}
                        </div>
                      )}
                    </td>

                    {/* Proof Receipt */}
                    <td className="px-6 py-4">
                      {p.proofUrl ? (
                        <button
                          onClick={() => setSelectedProofUrl(p.proofUrl || null)}
                          className="group relative block w-14 h-14 rounded-lg overflow-hidden border border-slate-700 hover:border-indigo-500 transition-all shadow-sm"
                        >
                          <img
                            src={p.proofUrl}
                            alt="Payment Proof"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <span className="text-xs text-white">View</span>
                          </div>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-600">No proof</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="px-6 py-4 text-right">
                      {p.status === 'processing' || (p.status === 'unpaid' && p.proofUrl) ? (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => confirmMutation.mutate(p._id)}
                            disabled={confirmMutation.isPending}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-sm disabled:opacity-50"
                          >
                            {confirmMutation.isPending ? 'Confirming…' : 'Confirm Proof'}
                          </button>
                          <button
                            onClick={() => handleOpenRejectModal(p)}
                            disabled={rejectMutation.isPending}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 transition-all disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      ) : p.status === 'held_in_escrow' ? (
                        <span className="text-xs text-emerald-400 font-medium">Secured in Escrow</span>
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Proof Fullscreen Modal */}
        {selectedProofUrl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="relative max-w-3xl w-full bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950/60">
                <h3 className="font-semibold text-white text-sm">Payment Proof Receipt Preview</h3>
                <button
                  onClick={() => setSelectedProofUrl(null)}
                  className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
                >
                  ✕
                </button>
              </div>
              <div className="p-4 max-h-[80vh] overflow-auto flex items-center justify-center bg-slate-950">
                <img
                  src={selectedProofUrl}
                  alt="Receipt Preview"
                  className="max-h-[70vh] w-auto object-contain rounded-lg shadow-lg"
                />
              </div>
            </div>
          </div>
        )}

        {/* Rejection Modal */}
        {rejectingPayment && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="relative max-w-md w-full bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl">
              <h3 className="text-lg font-bold text-white mb-2">Reject Payment Proof</h3>
              <p className="text-xs text-slate-400 mb-4">
                The payment status will revert to <span className="text-rose-400 font-semibold">unpaid</span> and the client will be notified to re-upload a valid proof.
              </p>

              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Rejection Reason (visible to client)
              </label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500 mb-6"
                placeholder="Explain why the proof was rejected..."
              />

              <div className="flex items-center justify-end gap-3">
                <button
                  onClick={() => setRejectingPayment(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmReject}
                  disabled={rejectMutation.isPending}
                  className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-xl transition-all shadow-md shadow-rose-600/20 disabled:opacity-50"
                >
                  {rejectMutation.isPending ? 'Rejecting…' : 'Confirm Rejection'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
};

export default AdminPaymentsPage;
