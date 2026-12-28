import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/AppToastContext';
import { getBookingById, updateBookingStatus, BookingData } from '../../api/booking.api';
import { createPaymentIntent, releaseEscrow, getPaymentHistory, PaymentData } from '../../api/payment.api';
import { createMoodBoard, getMoodBoards, MoodBoardData } from '../../api/moodboard.api';
import { createReview, getBookingReview, ReviewData } from '../../api/review.api';
import { describeBookingWhen } from '../../components/booking/BookingTimePicker';

// ─── Booking Review Widget (FR-9) ──────────────────────────────────────────────

const BookingReviewWidget: React.FC<{
  bookingId: string;
  targetName: string;
  targetRole: string;
}> = ({ bookingId, targetName, targetRole }) => {
  const { showToast } = useToast();
  const [existingReview, setExistingReview] = useState<ReviewData | null>(null);
  const [loading, setLoading]                 = useState(true);
  const [rating, setRating]                   = useState(5);
  const [hoverRating, setHoverRating]         = useState(0);
  const [comment, setComment]                 = useState('');
  const [submitting, setSubmitting]           = useState(false);

  useEffect(() => {
    getBookingReview(bookingId)
      .then((data) => setExistingReview(data))
      .catch(() => setExistingReview(null))
      .finally(() => setLoading(false));
  }, [bookingId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) {
      showToast('Please enter a review comment.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createReview({
        bookingId,
        rating,
        comment: comment.trim(),
      });
      setExistingReview(created);
      showToast('Thank you! Your review has been submitted.', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to submit review.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return null;

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md space-y-4 shadow-xl">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            ⭐ Rating & Review (FR-9)
          </h2>
          <p className="text-xs text-slate-400">
            Share your feedback for {targetName} ({targetRole})
          </p>
        </div>
        {existingReview && (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
            ✓ Review Submitted
          </span>
        )}
      </div>

      {existingReview ? (
        <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <svg
                  key={star}
                  className="w-4 h-4"
                  fill={star <= existingReview.rating ? '#F59E0B' : 'none'}
                  stroke="#F59E0B"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
              ))}
            </div>
            <span className="text-[10px] text-slate-500">
              {new Date(existingReview.createdAt).toLocaleDateString()}
            </span>
          </div>
          <p className="text-xs text-slate-300 italic">"{existingReview.comment}"</p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">Your Rating *</label>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="p-1 text-2xl transition-transform hover:scale-125 focus:outline-none"
                >
                  <svg
                    className="w-7 h-7"
                    fill={(hoverRating || rating) >= star ? '#F59E0B' : 'none'}
                    stroke="#F59E0B"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                  </svg>
                </button>
              ))}
              <span className="text-xs font-bold text-amber-400 ml-2">
                {hoverRating || rating} / 5 Stars
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Review Comment *</label>
            <textarea
              required
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Describe your experience, quality of work, and professionalism..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500 transition-colors resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white font-semibold text-xs shadow-lg shadow-amber-500/20 transition-all disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Rating & Review'}
          </button>
        </form>
      )}
    </div>
  );
};

export const BookingDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [booking, setBooking] = useState<BookingData | null>(null);
  const [payments, setPayments] = useState<PaymentData[]>([]);
  const [moodBoards, setMoodBoards] = useState<MoodBoardData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Mood board image state
  const [newImageObj, setNewImageObj] = useState<{ url: string; caption: string }>({ url: '', caption: '' });
  const [addingImage, setAddingImage] = useState<boolean>(false);

  // Status action state
  const [processingStatus, setProcessingStatus] = useState<boolean>(false);
  const [processingEscrow, setProcessingEscrow] = useState<boolean>(false);

  const isClient = user && (booking?.client === user.id || booking?.client === user._id || (typeof booking?.client === 'object' && (booking?.client._id === user.id || booking?.client._id === user._id)));
  const isContractor = user && (booking?.contractor === user.id || booking?.contractor === user._id || (typeof booking?.contractor === 'object' && (booking?.contractor._id === user.id || booking?.contractor._id === user._id)));

  useEffect(() => {
    if (!id) return;

    const fetchData = async () => {
      setLoading(true);
      try {
        const bData = await getBookingById(id);
        setBooking(bData);

        const [pHistory, mData] = await Promise.all([
          getPaymentHistory().catch(() => []),
          getMoodBoards(id).catch(() => []),
        ]);

        setPayments(pHistory.filter((p) => {
          const bId = typeof p.booking === 'object' ? p.booking._id : p.booking;
          return bId === id;
        }));
        setMoodBoards(mData);
      } catch (err: any) {
        showToast(err.response?.data?.message || 'Failed to load booking details', 'error');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [id]);

  const handleStatusChange = async (newStatus: BookingData['status']) => {
    if (!id) return;
    setProcessingStatus(true);
    try {
      const updated = await updateBookingStatus(id, newStatus);
      setBooking(updated);
      showToast(`Booking status changed to ${newStatus}`, 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Status update failed', 'error');
    } finally {
      setProcessingStatus(false);
    }
  };

  const handleEscrowDeposit = async () => {
    if (!id || !booking) return;
    setProcessingEscrow(true);
    try {
      await createPaymentIntent({
        bookingId: id,
        amount: booking.agreedPrice,
      });
      showToast('Funds successfully deposited in Escrow!', 'success');
      const pHistory = await getPaymentHistory();
      setPayments(pHistory.filter((p) => {
        const bId = typeof p.booking === 'object' ? p.booking._id : p.booking;
        return bId === id;
      }));
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Escrow deposit failed', 'error');
    } finally {
      setProcessingEscrow(false);
    }
  };

  const handleReleaseEscrow = async (paymentId: string) => {
    setProcessingEscrow(true);
    try {
      await releaseEscrow(paymentId);
      showToast('Escrow payout released successfully!', 'success');
      const pHistory = await getPaymentHistory();
      setPayments(pHistory.filter((p) => {
        const bId = typeof p.booking === 'object' ? p.booking._id : p.booking;
        return bId === id;
      }));
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Payout release failed', 'error');
    } finally {
      setProcessingEscrow(false);
    }
  };

  const handleAddMoodBoardImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !newImageObj.url) return;
    setAddingImage(true);
    try {
      const currentBoard = moodBoards[0];
      const existingImages = currentBoard?.images || [];
      const updatedImages = [
        ...existingImages,
        { url: newImageObj.url, publicId: `mb_${Date.now()}`, caption: newImageObj.caption },
      ];

      const res = await createMoodBoard({
        bookingId: id,
        title: `${booking?.eventType || 'Shoot'} Mood Board`,
        images: updatedImages,
      });

      setMoodBoards([res]);
      setNewImageObj({ url: '', caption: '' });
      showToast('Image added to mood board!', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Mood board upload failed', 'error');
    } finally {
      setAddingImage(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        Booking not found.
      </div>
    );
  }

  const clientUser = typeof booking.client === 'object' ? booking.client : null;
  const contractorUser = typeof booking.contractor === 'object' ? booking.contractor : null;
  const activeEscrowPayment = payments.find((p) => p.status === 'held_in_escrow');
  const isPaidOrReleased = payments.some((p) => p.status === 'released' || p.status === 'paid');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">
                {booking.eventType}
              </h1>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-indigo-950 border border-indigo-800 text-indigo-300 capitalize">
                {booking.status}
              </span>
            </div>
            <p className="text-slate-400 text-sm mt-1">
              Booking Ref: #{booking._id} • Scheduled for {describeBookingWhen(booking)}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/bookings')}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
            >
              ← Back to Bookings
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Main Column (2 cols) */}
          <div className="lg:col-span-2 space-y-8">
            
            {/* Booking Overview Card */}
            <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md space-y-6 shadow-xl">
              <h2 className="text-lg font-bold text-slate-100 border-b border-slate-800/60 pb-3">
                Shoot Details
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div>
                  <span className="text-slate-500 text-xs block">Location</span>
                  <span className="font-semibold text-slate-200">📍 {booking.location}</span>
                </div>

                <div>
                  <span className="text-slate-500 text-xs block">Duration</span>
                  <span className="font-semibold text-slate-200">⏱ {booking.duration} Hours</span>
                </div>

                <div>
                  <span className="text-slate-500 text-xs block">Client</span>
                  <span className="font-semibold text-slate-200">👤 {clientUser?.fullName || 'Client'}</span>
                </div>

                <div>
                  <span className="text-slate-500 text-xs block">Photographer</span>
                  <span className="font-semibold text-slate-200">📷 {contractorUser?.fullName || 'Photographer'}</span>
                </div>
              </div>

              {booking.notes && (
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-300 space-y-1">
                  <span className="text-slate-500 font-semibold uppercase tracking-wider block text-[10px]">Client Notes</span>
                  <p>{booking.notes}</p>
                </div>
              )}

              {/* Status Action Workflow Bar */}
              <div className="pt-4 border-t border-slate-800/60 flex flex-wrap items-center gap-3">
                {isContractor && booking.status === 'pending' && (
                  <>
                    <button
                      onClick={() => handleStatusChange('accepted')}
                      disabled={processingStatus}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50"
                    >
                      Accept Booking
                    </button>
                    <button
                      onClick={() => handleStatusChange('rejected')}
                      disabled={processingStatus}
                      className="px-5 py-2.5 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold transition-all disabled:opacity-50"
                    >
                      Decline Request
                    </button>
                  </>
                )}

                {booking.status === 'accepted' && (
                  <button
                    onClick={() => handleStatusChange('completed')}
                    disabled={processingStatus}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-500/20 transition-all disabled:opacity-50"
                  >
                    Mark Shoot Completed
                  </button>
                )}
              </div>
            </div>

            {/* FR-9 Reviews & Ratings Section (After Completion) */}
            {booking.status === 'completed' && (
              <BookingReviewWidget
                bookingId={booking._id}
                targetName={isContractor ? 'Freelancer / Partner' : (contractorUser?.fullName || 'Photographer')}
                targetRole={isContractor ? 'Freelancer' : 'Photographer'}
              />
            )}

            {/* FR-6 Mood Board Section */}
            <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md space-y-6 shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-100">Interactive Mood Board</h2>
                  <p className="text-xs text-slate-400">Share reference images and style guides for this shoot.</p>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {moodBoards[0]?.images?.length || 0} Images
                </span>
              </div>

              {/* Upload Image Form */}
              <form onSubmit={handleAddMoodBoardImage} className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="url"
                  required
                  placeholder="Paste Image URL (Unsplash, etc.)"
                  value={newImageObj.url}
                  onChange={(e) => setNewImageObj({ ...newImageObj, url: e.target.value })}
                  className="md:col-span-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={addingImage}
                  className="py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all disabled:opacity-50"
                >
                  {addingImage ? 'Adding...' : '+ Add Mood Board Image'}
                </button>
              </form>

              {/* Moodboard Image Grid */}
              {moodBoards[0]?.images && moodBoards[0].images.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 pt-2">
                  {moodBoards[0].images.map((img, idx) => (
                    <div key={idx} className="group relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950 aspect-square">
                      <img src={img.url} alt={img.caption || 'Mood board'} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      {img.caption && (
                        <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-slate-950/90 to-transparent text-[11px] text-slate-200">
                          {img.caption}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center border border-dashed border-slate-800 rounded-xl text-xs text-slate-500">
                  No mood board images shared yet. Add inspiration links above!
                </div>
              )}
            </div>

          </div>

          {/* Sidebar Column (1 col) */}
          <div className="space-y-6">
            
            {/* FR-10 Escrow & Payment Protection Widget */}
            <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-md space-y-6 shadow-xl">
              <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <svg className="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                Escrow Protection
              </h3>

              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                <span className="text-xs text-slate-500 block">Total Agreed Fee</span>
                <span className="text-2xl font-extrabold text-emerald-400">
                  Rs. {booking.agreedPrice?.toLocaleString()}
                </span>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Funds are safely locked in PixelMatch Escrow and only released when you approve completed photos.
                </p>
              </div>

              {/* Escrow Status & Actions */}
              {isClient && !activeEscrowPayment && !isPaidOrReleased && (
                <button
                  onClick={handleEscrowDeposit}
                  disabled={processingEscrow}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50"
                >
                  {processingEscrow ? 'Depositing...' : 'Deposit Funds into Escrow'}
                </button>
              )}

              {activeEscrowPayment && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/40 text-xs text-amber-300">
                    🔒 Funds of Rs. {activeEscrowPayment.amount.toLocaleString()} currently held in Escrow.
                  </div>

                  {isClient && (
                    <button
                      onClick={() => handleReleaseEscrow(activeEscrowPayment._id)}
                      disabled={processingEscrow}
                      className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-500/20 transition-all disabled:opacity-50"
                    >
                      {processingEscrow ? 'Releasing...' : 'Release Escrow Payout'}
                    </button>
                  )}
                </div>
              )}

              {isPaidOrReleased && (
                <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/40 text-xs text-emerald-300">
                  ✓ Payout released to photographer.
                </div>
              )}

            </div>

          </div>

        </div>

      </div>
    </div>
  );
};

export default BookingDetailsPage;
