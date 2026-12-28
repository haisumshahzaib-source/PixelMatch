/**
 * ReviewsPage — Client Ratings & Feedback Viewer (FR-9)
 *
 * Features:
 * - Aggregate rating breakdown (5-star bars)
 * - Individual review cards with avatar, rating stars, comment, date
 * - Sort by: newest, highest, lowest
 * - Responsive masonry-style layout
 */

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { getMyReviews } from '@/api/review.api';

// ─── Star Rating Display ──────────────────────────────────────────────────────

const StarRating: React.FC<{ rating: number; size?: 'sm' | 'lg' }> = ({ rating, size = 'sm' }) => (
  <div className="flex items-center gap-0.5">
    {[1, 2, 3, 4, 5].map((star) => (
      <svg
        key={star}
        className={size === 'lg' ? 'w-5 h-5' : 'w-3.5 h-3.5'}
        fill={star <= Math.round(rating) ? '#F59E0B' : 'none'}
        stroke="#F59E0B"
        viewBox="0 0 24 24"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
      </svg>
    ))}
  </div>
);

// ─── Demo Data ────────────────────────────────────────────────────────────────

/*
  { _id: 'r1', reviewer: { _id: 'u1', fullName: 'Sarah Ahmed', avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=80&q=80' }, rating: 5, comment: 'Ali was absolutely exceptional! He captured our wedding moments so beautifully. The lighting, the angles, everything was perfect. Highly recommend for any formal event.', createdAt: '2025-02-20T10:00:00Z', booking: { _id: 'b1', eventType: 'Wedding Photography' } },
  { _id: 'r2', reviewer: { _id: 'u2', fullName: 'Bilal Chaudhry', avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=80&q=80' }, rating: 5, comment: 'Super professional commercial product shoot. High quality edits delivered exactly on time. Will definitely hire again for our seasonal campaigns.', createdAt: '2025-01-15T10:00:00Z', booking: { _id: 'b2', eventType: 'Commercial Shoot' } },
  { _id: 'r3', reviewer: { _id: 'u3', fullName: 'Fatima Malik', avatar: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=80&q=80' }, rating: 4, comment: 'Great fashion shoot experience. Very creative direction and professional demeanor. Minor delay in delivery but final results were stunning.', createdAt: '2024-12-10T10:00:00Z', booking: { _id: 'b3', eventType: 'Fashion Shoot' } },
  { _id: 'r4', reviewer: { _id: 'u4', fullName: 'Omar Sheikh', avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=80&q=80' }, rating: 5, comment: 'Best portrait session I have ever had. Ali has a natural talent for making subjects feel comfortable. Every photo tells a story.', createdAt: '2024-11-05T10:00:00Z', booking: { _id: 'b4', eventType: 'Portrait Session' } },
  { _id: 'r5', reviewer: { _id: 'u5', fullName: 'Zara Hussain', avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&q=80' }, rating: 5, comment: 'Corporate event photography was handled flawlessly. All key moments captured, quick turnaround on edited photos. Our team loved the results!', createdAt: '2024-10-22T10:00:00Z', booking: { _id: 'b5', eventType: 'Corporate Event' } },
*/

// ─── Main Component ───────────────────────────────────────────────────────────

export const ReviewsPage: React.FC = () => {
  const [sortBy, setSortBy] = useState<'newest' | 'highest' | 'lowest'>('newest');

  const { data: reviews = [], isLoading } = useQuery({
    queryKey: ['my-reviews'],
    queryFn: getMyReviews,
  });

  // ── Sort logic
  const sorted = [...reviews].sort((a, b) => {
    if (sortBy === 'newest')  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (sortBy === 'highest') return b.rating - a.rating;
    if (sortBy === 'lowest')  return a.rating - b.rating;
    return 0;
  });

  // ── Aggregate stats
  const avgRating = reviews.length
    ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
    : '0';
  const distribution = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: reviews.filter((r) => Math.round(r.rating) === star).length,
    pct: reviews.length ? Math.round((reviews.filter((r) => Math.round(r.rating) === star).length / reviews.length) * 100) : 0,
  }));

  return (
    <AppShell>
      <div className="w-full flex flex-col gap-8 pb-16">

        {/* ── Header ── */}
        <div>
          <h1 className="text-h1 font-bold text-text-primary">Reviews & Ratings</h1>
          <p className="text-body-sm text-text-muted mt-1">Client feedback for your sessions</p>
        </div>

        {/* ── Rating Overview ── */}
        <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 md:p-8 flex flex-col md:flex-row gap-8 items-start md:items-center">
          {/* Big rating number */}
          <div className="flex flex-col items-center gap-2 min-w-[140px]">
            <span className="text-[64px] font-black text-text-primary leading-none">{avgRating}</span>
            <StarRating rating={Number(avgRating)} size="lg" />
            <span className="text-caption text-text-muted">{reviews.length} reviews</span>
          </div>

          {/* Distribution bars */}
          <div className="flex-1 flex flex-col gap-2 w-full">
            {distribution.map(({ star, count, pct }) => (
              <div key={star} className="flex items-center gap-3">
                <span className="text-caption text-text-muted w-6 text-right font-medium">{star}</span>
                <svg className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" fill="#F59E0B" viewBox="0 0 24 24">
                  <path d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
                <div className="flex-1 h-2 bg-bg-surface-2 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.6, delay: (5 - star) * 0.08 }}
                    className="h-full rounded-full bg-amber-400"
                  />
                </div>
                <span className="text-caption text-text-muted w-6 text-right">{count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Sort Controls ── */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <p className="text-body-sm text-text-muted">{sorted.length} reviews</p>
          <div className="flex items-center gap-2">
            <span className="text-caption text-text-muted">Sort by:</span>
            {(['newest', 'highest', 'lowest'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setSortBy(s)}
                className={`px-3 py-1.5 rounded-xl text-label font-semibold transition-all capitalize ${
                  sortBy === s
                    ? 'bg-accent-blue text-white'
                    : 'bg-bg-surface border border-border-subtle text-text-muted hover:text-text-primary'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* ── Review Cards ── */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-2 border-accent-blue border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <AnimatePresence mode="wait">
              {sorted.map((review, idx) => (
                <motion.div
                  key={review._id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ delay: idx * 0.06 }}
                  className="bg-bg-surface border border-border-subtle rounded-2xl p-6 flex flex-col gap-4 hover:border-border-medium transition-colors"
                >
                  {/* Reviewer info */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={review.reviewer?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(review.reviewer?.fullName || 'U')}&background=3B7EF6&color=fff`}
                        alt={review.reviewer?.fullName}
                        className="w-10 h-10 rounded-xl object-cover flex-shrink-0"
                      />
                      <div>
                        <p className="text-body-sm font-bold text-text-primary">{review.reviewer?.fullName}</p>
                        <p className="text-caption text-text-muted">
                          {(review.booking as any)?.eventType || 'Photography Session'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StarRating rating={review.rating} />
                      <span className="text-caption text-text-muted">
                        {new Date(review.createdAt).toLocaleDateString('en-PK', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    </div>
                  </div>

                  {/* Comment */}
                  <p className="text-body-sm text-text-secondary leading-relaxed">
                    "{review.comment}"
                  </p>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {reviews.length === 0 && !isLoading && (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-16 text-center">
            <p className="text-4xl mb-3">⭐</p>
            <p className="text-body font-semibold text-text-primary">No reviews yet</p>
            <p className="text-caption text-text-muted mt-1">Complete your first booking to receive client reviews.</p>
          </div>
        )}

      </div>
    </AppShell>
  );
};

export default ReviewsPage;
