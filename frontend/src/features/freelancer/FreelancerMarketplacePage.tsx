import React, { useState, useEffect } from 'react';
import { useToast } from '../../context/AppToastContext';
import {
  searchFreelancers,
  inviteFreelancer,
  getFreelancerInvitations,
  respondToInvitation,
  FreelancerUser,
  FreelancerInvitationData
} from '../../api/freelancer.api';
import { getPhotographerBookings, BookingData } from '../../api/booking.api';

export const FreelancerMarketplacePage: React.FC = () => {
  const { showToast } = useToast();

  const [freelancers, setFreelancers] = useState<FreelancerUser[]>([]);
  const [invitations, setInvitations] = useState<FreelancerInvitationData[]>([]);
  const [myBookings, setMyBookings] = useState<BookingData[]>([]);
  
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'marketplace' | 'invitations'>('marketplace');

  // Modal State
  const [selectedFreelancer, setSelectedFreelancer] = useState<FreelancerUser | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string>('');
  const [inviteMessage, setInviteMessage] = useState<string>('');
  const [sendingInvite, setSendingInvite] = useState<boolean>(false);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [fList, invList, bList] = await Promise.all([
          searchFreelancers().catch(() => []),
          getFreelancerInvitations().catch(() => []),
          getPhotographerBookings().catch(() => []),
        ]);
        setFreelancers(fList);
        setInvitations(invList);
        setMyBookings(bList);
        if (bList.length > 0) setSelectedBookingId(bList[0]._id);
      } catch (err: any) {
        showToast('Failed to load freelancer marketplace data', 'error');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFreelancer || !selectedBookingId) {
      showToast('Please select a valid booking project', 'warning');
      return;
    }

    setSendingInvite(true);
    try {
      await inviteFreelancer({
        freelancerId: selectedFreelancer._id,
        bookingId: selectedBookingId,
        message: inviteMessage,
      });

      showToast(`Invitation sent to ${selectedFreelancer.fullName}!`, 'success');
      setSelectedFreelancer(null);
      setInviteMessage('');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Invitation failed', 'error');
    } finally {
      setSendingInvite(false);
    }
  };

  const handleRespondInv = async (invId: string, status: 'accepted' | 'rejected') => {
    try {
      await respondToInvitation(invId, status);
      showToast(`Invitation ${status} successfully!`, 'success');
      setInvitations((prev) =>
        prev.map((inv) => (inv._id === invId ? { ...inv, status } : inv))
      );
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Response failed', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">
              Contractor Team & Freelancer Marketplace
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              Hire second shooters, assistant photographers, and drone pilots for your shoots.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('marketplace')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                activeTab === 'marketplace'
                  ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              Freelancer Pool ({freelancers.length})
            </button>
            <button
              onClick={() => setActiveTab('invitations')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                activeTab === 'invitations'
                  ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              My Received Invites ({invitations.length})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="mt-4 text-slate-400">Loading marketplace data...</p>
          </div>
        ) : activeTab === 'marketplace' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {freelancers.map((f) => (
              <div
                key={f._id}
                className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md flex flex-col justify-between space-y-4 shadow-xl hover:border-indigo-500/40 transition-all"
              >
                <div className="flex items-center gap-4">
                  <img
                    src={f.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&q=80'}
                    alt={f.fullName}
                    className="w-14 h-14 rounded-full object-cover border-2 border-indigo-500/30"
                  />
                  <div>
                    <h3 className="font-bold text-slate-100">{f.fullName}</h3>
                    <p className="text-xs text-slate-400">{f.photographerProfile?.location?.city || 'Lahore'}, Pakistan</p>
                    <span className="text-[11px] font-semibold text-emerald-400">
                      Rs. {f.photographerProfile?.basePrice?.toLocaleString() || '15,000'}/hr
                    </span>
                  </div>
                </div>

                {f.photographerProfile?.bio && (
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {f.photographerProfile.bio}
                  </p>
                )}

                <div className="pt-2">
                  <button
                    onClick={() => setSelectedFreelancer(f)}
                    className="w-full py-2.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600 border border-indigo-500/50 hover:border-indigo-500 text-indigo-200 hover:text-white text-xs font-semibold transition-all shadow-md"
                  >
                    + Invite to Project Team
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {invitations.length === 0 ? (
              <div className="p-12 text-center bg-slate-900/60 border border-slate-800 rounded-2xl text-slate-400 text-sm">
                No project invitations received yet.
              </div>
            ) : (
              invitations.map((inv) => (
                <div
                  key={inv._id}
                  className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl"
                >
                  <div className="space-y-1">
                    <span className="text-xs text-slate-400 block">
                      Contractor: <strong className="text-slate-200">{inv.contractor?.fullName || 'Contractor'}</strong>
                    </span>
                    <h3 className="font-bold text-slate-100">
                      Project Team Invitation
                    </h3>
                    {inv.message && <p className="text-xs text-slate-400">"{inv.message}"</p>}
                  </div>

                  <div className="flex items-center gap-3">
                    {inv.status === 'pending' ? (
                      <>
                        <button
                          onClick={() => handleRespondInv(inv._id, 'accepted')}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all"
                        >
                          Accept Invitation
                        </button>
                        <button
                          onClick={() => handleRespondInv(inv._id, 'rejected')}
                          className="px-4 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold transition-all"
                        >
                          Decline
                        </button>
                      </>
                    ) : (
                      <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-300 capitalize">
                        {inv.status}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Invitation Modal */}
        {selectedFreelancer && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full space-y-6 shadow-2xl">
              <h3 className="text-lg font-bold text-slate-100">
                Invite {selectedFreelancer.fullName} to Team
              </h3>

              <form onSubmit={handleSendInvite} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                    Select Shoot Project *
                  </label>
                  <select
                    value={selectedBookingId}
                    onChange={(e) => setSelectedBookingId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    {myBookings.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.eventType} ({new Date(b.eventDate).toLocaleDateString()})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                    Invitation Note / Role Details
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Describe role responsibilities (e.g., Second shooter for evening reception)..."
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedFreelancer(null)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sendingInvite}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-500/20 transition-all disabled:opacity-50"
                  >
                    {sendingInvite ? 'Sending...' : 'Send Team Invitation'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default FreelancerMarketplacePage;
