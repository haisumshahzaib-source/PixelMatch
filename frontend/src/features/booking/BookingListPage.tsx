import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/AppToastContext';
import { getClientBookings, getPhotographerBookings, BookingData } from '../../api/booking.api';
import { describeBookingWhen } from '../../components/booking/BookingTimePicker';

export const BookingListPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isPhotographer = user?.role === 'PHOTOGRAPHER' || user?.role === 'photographer';

  const [bookings, setBookings] = useState<BookingData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<string>('all');

  useEffect(() => {
    const fetchBookings = async () => {
      setLoading(true);
      try {
        const data = isPhotographer ? await getPhotographerBookings() : await getClientBookings();
        setBookings(data);
      } catch (err: any) {
        showToast(err.response?.data?.message || 'Failed to load bookings', 'error');
      } finally {
        setLoading(false);
      }
    };

    fetchBookings();
  }, [isPhotographer]);

  const filteredBookings = bookings.filter((b) => {
    if (activeTab === 'all') return true;
    return b.status === activeTab;
  });

  const getStatusBadge = (status: BookingData['status']) => {
    switch (status) {
      case 'pending':
        return <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-950/60 border border-amber-800/60 text-amber-300">Pending Review</span>;
      case 'accepted':
      case 'active':
        return <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-950/60 border border-emerald-800/60 text-emerald-300">Confirmed / Active</span>;
      case 'completed':
        return <span className="px-3 py-1 rounded-full text-xs font-semibold bg-indigo-950/60 border border-indigo-800/60 text-indigo-300">Completed</span>;
      case 'rejected':
      case 'cancelled':
        return <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-950/60 border border-rose-800/60 text-rose-300">Cancelled</span>;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">
              {isPhotographer ? 'Shoots & Booking Management' : 'My Bookings'}
            </h1>
            <p className="text-slate-400 mt-1">
              Track photography bookings, status updates, mood boards, and escrow payments.
            </p>
          </div>

          {!isPhotographer && (
            <button
              onClick={() => navigate('/photographers')}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/20 transition-all"
            >
              + Book New Shoot
            </button>
          )}
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          {['all', 'pending', 'accepted', 'completed', 'cancelled'].map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold capitalize transition-all border ${
                activeTab === tab
                  ? 'bg-indigo-600/30 border-indigo-500 text-indigo-200'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              {tab === 'all' ? 'All Bookings' : tab}
            </button>
          ))}
        </div>

        {/* Content Grid */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="mt-4 text-slate-400">Loading bookings...</p>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-12 text-center backdrop-blur-md">
            <svg className="w-12 h-12 text-slate-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <h3 className="text-lg font-bold text-slate-300">No Bookings Found</h3>
            <p className="text-slate-500 text-sm mt-1 max-w-sm mx-auto">
              There are no {activeTab !== 'all' ? activeTab : ''} bookings listed for your account at the moment.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredBookings.map((b) => {
              const counterParty = typeof b.contractor === 'object' && b.contractor ? b.contractor : b.client;
              const partyName = typeof counterParty === 'object' ? counterParty.fullName : 'User';
              const partyAvatar = typeof counterParty === 'object' ? counterParty.avatar : undefined;

              return (
                <div
                  key={b._id}
                  onClick={() => navigate(`/bookings/${b._id}`)}
                  className="bg-slate-900/80 border border-slate-800/80 hover:border-indigo-500/50 rounded-2xl p-6 backdrop-blur-md transition-all cursor-pointer space-y-4 shadow-xl group"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={partyAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80'}
                        alt={partyName}
                        className="w-12 h-12 rounded-full object-cover border border-slate-700"
                      />
                      <div>
                        <h3 className="font-bold text-slate-100 group-hover:text-indigo-300 transition-colors">
                          {b.eventType || 'Photography Shoot'}
                        </h3>
                        <p className="text-xs text-slate-400">With {partyName}</p>
                      </div>
                    </div>

                    {getStatusBadge(b.status)}
                  </div>

                  <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-800/60 text-xs">
                    <div>
                      <span className="text-slate-500 block">Event Date</span>
                      <span className="font-semibold text-slate-200">
                        {describeBookingWhen(b)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Agreed Price</span>
                      <span className="font-bold text-emerald-400">
                        Rs. {b.agreedPrice?.toLocaleString() || '15,000'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="truncate max-w-[200px]">📍 {b.location || 'Lahore'}</span>
                    <span className="text-indigo-400 font-semibold group-hover:underline flex items-center gap-1">
                      View Details & Mood Board →
                    </span>
                  </div>

                </div>
              );
            })}
          </div>
        )}

      </div>
    </div>
  );
};

export default BookingListPage;
