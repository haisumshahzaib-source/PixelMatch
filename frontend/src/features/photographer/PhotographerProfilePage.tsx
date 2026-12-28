/**
 * PhotographerProfilePage — Public & Client View of Photographer Profile (FR-2)
 *
 * Features:
 * - Cover image banner & glassmorphic avatar section
 * - Verification status badge (Verified Pro)
 * - Portfolio gallery with tab filtering & modal image viewer
 * - PKR Pricing & Package breakdown
 * - Responsive desktop grid + mobile layout
 */

import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { getPhotographerById, getMyPhotographerProfile } from '@/api/photographer.api';
import Button from '@/components/ui/Button';
// @ts-ignore
import { getStoredUser } from '@/utils/user.utils';

export const PhotographerProfilePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const currentUser = getStoredUser();
  const [activeTab, setActiveTab] = useState<'portfolio' | 'about' | 'reviews'>('portfolio');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Only fetch for real 24-char hex MongoDB ObjectIds when id is provided.
  const isValidMongoId = !id || /^[a-f\d]{24}$/i.test(id);

  const { data: profile, isLoading, isError } = useQuery({
    queryKey: ['photographer', id || 'me'],
    queryFn: () => (id ? getPhotographerById(id) : getMyPhotographerProfile()),
    enabled: isValidMongoId,
  });

  // Loading skeleton
  if (isLoading && !profile) {
    return (
      <AppShell>
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-spin w-8 h-8 border-2 border-accent-blue border-t-transparent rounded-full" />
        </div>
      </AppShell>
    );
  }

  // Error / not found state
  if (isError || !profile) {
    return (
      <AppShell>
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center px-4">
          <p className="text-5xl">📷</p>
          <h2 className="text-h2 font-bold text-text-primary">Profile Not Found</h2>
          <p className="text-body text-text-muted max-w-sm">
            This photographer profile doesn't exist or couldn't be loaded.
          </p>
          <Link to="/home" className="mt-2 px-6 py-3 rounded-xl bg-accent-blue text-white font-semibold hover:opacity-90 transition-opacity">
            Back to Explore
          </Link>
        </div>
      </AppShell>
    );
  }

  const p = profile;

  // Determine if the current viewer is the profile owner
  const isSelf = !id || currentUser?._id === p.user?._id || currentUser?.email === p.user?.email;

  return (
    <AppShell>
      <div className="w-full flex flex-col gap-6 pb-12">
        {/* Owner Public Preview Notice Banner */}
        {isSelf && (
          <div className="bg-accent-blue/10 border border-accent-blue/30 rounded-2xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-xl">👁️</span>
              <div>
                <p className="text-body-sm font-bold text-accent-blue">Public Profile Preview</p>
                <p className="text-caption text-text-muted">This is how clients view your profile page. Self-booking is disabled for your own profile.</p>
              </div>
            </div>
            <Link to="/photographer/edit">
              <Button variant="ghost" size="sm">Edit Details</Button>
            </Link>
          </div>
        )}

        {/* ── Cover Image Header ── */}
        <div className="relative w-full h-64 md:h-80 rounded-3xl overflow-hidden bg-bg-surface-2 border border-border-subtle">
          <img
            src={p.portfolio?.[0]?.url || 'https://images.unsplash.com/photo-1554048612-b6a482bc67e5?w=1200&q=80'}
            alt="Cover"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-bg-base via-bg-base/40 to-transparent" />
        </div>

        {/* ── Profile Info Header Card ── */}
        <div className="relative z-10 -mt-20 px-4 md:px-8 flex flex-col md:flex-row items-start md:items-end justify-between gap-6">
          <div className="flex flex-col md:flex-row items-start md:items-end gap-5">
            <div className="relative">
              <img
                src={p.user?.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300&q=80'}
                alt={p.user?.fullName || 'User Profile'}
                className="w-28 h-28 md:w-36 md:h-36 rounded-2xl border-4 border-bg-base object-cover shadow-2xl"
              />
              {p.verificationStatus === 'VERIFIED' && (
                <div className="absolute -bottom-1 -right-1 px-2.5 py-1 bg-accent-blue text-white rounded-full text-label font-bold border-2 border-bg-base flex items-center gap-1 shadow-md">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                  VERIFIED PRO
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <h1 className="text-display font-extrabold text-text-primary">
                {p.user?.fullName || 'Photographer Profile'}
              </h1>
              <p className="text-body text-text-secondary flex items-center gap-2">
                <svg className="w-4 h-4 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                {p.location?.city || 'Lahore'}, {p.location?.country || 'Pakistan'} · {p.experience || 0}+ Years Exp.
              </p>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="flex items-center gap-3 w-full md:w-auto">
            {isSelf ? (
              <Link to="/photographer/edit" className="flex-1 md:flex-initial">
                <Button variant="primary-blue" size="md">
                  Edit Profile
                </Button>
              </Link>
            ) : (
              <>
                <Link to={`/booking/new?photographer=${p._id}`} className="flex-1 md:flex-initial">
                  <Button variant="primary-blue" size="md">
                    Book Session
                  </Button>
                </Link>
                <Link to="/messages">
                  <button className="px-5 py-3 rounded-xl border border-border-subtle bg-bg-surface-2 text-text-primary font-medium hover:border-border-medium transition-colors">
                    Message
                  </button>
                </Link>
              </>
            )}
          </div>
        </div>

        {/* ── Key Metrics & Rate Badges ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 px-4 md:px-8 mt-2">
          <div className="bg-bg-surface border border-border-subtle p-4 rounded-2xl flex flex-col gap-1">
            <span className="text-caption text-text-muted">Hourly Rate</span>
            <span className="text-h2 font-bold text-accent-blue">
              Rs. {(p.basePrice || 0).toLocaleString()}
            </span>
          </div>

          <div className="bg-bg-surface border border-border-subtle p-4 rounded-2xl flex flex-col gap-1">
            <span className="text-caption text-text-muted">Day Rate (8 hrs)</span>
            <span className="text-h2 font-bold text-text-primary">
              Rs. {(p.dayRate || (p.basePrice ? p.basePrice * 6 : 0)).toLocaleString()}
            </span>
          </div>

          <div className="bg-bg-surface border border-border-subtle p-4 rounded-2xl flex flex-col gap-1">
            <span className="text-caption text-text-muted">Rating</span>
            <span className="text-h2 font-bold text-star-gold flex items-center gap-1">
              ⭐ {p.averageRating || 5.0}
              <span className="text-caption text-text-muted font-normal">
                ({p.totalReviews || 0} reviews)
              </span>
            </span>
          </div>

          <div className="bg-bg-surface border border-border-subtle p-4 rounded-2xl flex flex-col gap-1">
            <span className="text-caption text-text-muted">Specializations</span>
            <div className="flex flex-wrap gap-1 mt-1">
              {(p.categories || []).map((cat) => (
                <span key={cat} className="px-2 py-0.5 rounded-md bg-accent-blue/10 text-accent-blue text-label font-medium">
                  {cat}
                </span>
              ))}
              {(!p.categories || p.categories.length === 0) && (
                <span className="text-caption text-text-muted">General</span>
              )}
            </div>
          </div>
        </div>

        {/* ── Tabs Navigation ── */}
        <div className="flex items-center gap-4 border-b border-border-subtle px-4 md:px-8 mt-4">
          {[
            { key: 'portfolio', label: `Portfolio (${(p.portfolio || []).length})` },
            { key: 'about', label: 'About & Services' },
            { key: 'reviews', label: `Reviews (${p.totalReviews || 0})` },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              className={`py-3 text-body-sm font-semibold border-b-2 transition-all ${
                activeTab === tab.key
                  ? 'border-accent-blue text-accent-blue'
                  : 'border-transparent text-text-muted hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Tab Content ── */}
        <div className="px-4 md:px-8">
          {activeTab === 'portfolio' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {(p.portfolio || []).map((item) => (
                <motion.div
                  key={item._id || item.url}
                  whileHover={{ scale: 1.02 }}
                  onClick={() => setSelectedImage(item.url)}
                  className="relative h-64 rounded-2xl overflow-hidden bg-bg-surface-2 border border-border-subtle cursor-pointer group shadow-lg"
                >
                  <img src={item.url} alt={item.caption || 'Portfolio Image'} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-bg-base/90 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
                    <p className="text-body-sm font-medium text-white">{item.caption || 'Untitled'}</p>
                  </div>
                </motion.div>
              ))}
              {(!p.portfolio || p.portfolio.length === 0) && (
                <div className="col-span-full py-12 text-center text-text-muted">
                  No portfolio images uploaded yet.
                </div>
              )}
            </div>
          )}

          {activeTab === 'about' && (
            <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 md:p-8 max-w-3xl flex flex-col gap-4">
              <h3 className="text-h2 font-bold text-text-primary">About {p.user?.fullName}</h3>
              <p className="text-body text-text-secondary leading-relaxed">{p.bio}</p>

              <div className="pt-4 border-t border-border-subtle flex flex-col gap-2">
                <h4 className="text-h3 font-semibold text-text-primary">Package Inclusions</h4>
                <p className="text-body-sm text-text-muted">{p.priceDescription}</p>
              </div>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="flex flex-col gap-4 max-w-3xl">
              {([] as Array<{ name: string; rating: number; comment: string; date: string }>).map((rev, idx) => (
                <div key={idx} className="bg-bg-surface border border-border-subtle p-5 rounded-2xl flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-text-primary">{rev.name}</span>
                    <span className="text-star-gold text-caption">⭐ {rev.rating}.0</span>
                  </div>
                  <p className="text-body-sm text-text-secondary">{rev.comment}</p>
                  <span className="text-caption text-text-muted">{rev.date}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Image Lightbox Modal ── */}
      <AnimatePresence>
        {selectedImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedImage(null)}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.img
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              src={selectedImage}
              alt="Expanded"
              className="max-w-full max-h-[90vh] rounded-2xl shadow-2xl object-contain"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
};

export default PhotographerProfilePage;
