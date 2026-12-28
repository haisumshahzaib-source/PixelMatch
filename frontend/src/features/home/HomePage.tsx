/**
 * HomePage — High-End Responsive Marketplace Discovery Screen (FR-4, T4.5)
 *
 * Features:
 * - Live search, geospatial & category filters connected to GET /photographers
 * - How-It-Works interactive 3-step guide
 * - Approved Testimonials section with real client ratings
 * - Museum-Grade Print Store Teaser
 * - Skeleton loading & DB-empty fallback states
 * - Comprehensive SEO meta tags
 * - Fully responsive (360px mobile, 768px tablet, 1280px desktop)
 */

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import AppShell from '@/components/layout/AppShell';
import { getPhotographers } from '@/api/photographer.api';
import apiClient from '@/api/axiosClient';
import { AiStyleMatcherModal } from './AiStyleMatcherModal';

const DEFAULT_CATEGORIES = [
  'All',
  'Portrait',
  'Wedding',
  'Fashion',
  'Commercial',
  'Event',
  'Product',
  'Landscape',
  'Street',
  'Fine Art',
  'Architecture',
  'Documentary',
];

export const HomePage: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);

  // SEO Meta Tags (T4.5)
  useEffect(() => {
    document.title = 'PixelMatch — Find & Book Verified Professional Photographers';
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement('meta');
      metaDesc.setAttribute('name', 'description');
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute(
      'content',
      "Discover Pakistan's premier freelance photography platform. Connect with verified photographers, check real-time availability, inspect authentic portfolios, and order museum-grade prints."
    );
  }, []);

  // Fetch real categories from backend (fallback to defaults if empty)
  const { data: dbCategories = [] } = useQuery({
    queryKey: ['categories', 'active'],
    queryFn: async () => {
      try {
        const res = await apiClient.get('/categories');
        const list = res.data?.data || [];
        return list.map((c: any) => c.name || c);
      } catch {
        return [];
      }
    },
    staleTime: 10 * 60 * 1000,
  });

  const categories = ['All', ...Array.from(new Set([...(dbCategories.length > 0 ? dbCategories : DEFAULT_CATEGORIES.slice(1))]))];

  // Fetch live verified photographers
  const { data: photographers = [], isLoading } = useQuery({
    queryKey: ['photographers', 'browse'],
    queryFn: () => getPhotographers(),
    staleTime: 2 * 60 * 1000,
  });

  // Fetch real approved testimonials (T4.5)
  const { data: testimonials = [] } = useQuery({
    queryKey: ['testimonials', 'approved'],
    queryFn: async () => {
      try {
        const res = await apiClient.get('/testimonials');
        return res.data?.data || [];
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  // Fetch real print store teaser items (T4.5)
  const { data: printItems = [] } = useQuery({
    queryKey: ['print-store', 'teaser'],
    queryFn: async () => {
      try {
        const res = await apiClient.get('/print-store/browse?limit=3');
        return res.data?.data || [];
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  // Client-side filter for responsive instant search
  const filtered = (photographers as any[]).filter((p: any) => {
    const catList: string[] = [
      ...(p.categories || []),
      ...(p.specialties || []),
    ];

    const matchesCategory =
      selectedCategory === 'All' ||
      catList.some((s: string) => {
        const cat = s.toLowerCase();
        const sel = selectedCategory.toLowerCase();
        return cat.includes(sel) || sel.includes(cat);
      });

    const name = p.user?.fullName || '';
    const city = p.location?.city || '';
    const bio  = p.bio || '';
    const matchesQuery =
      !searchQuery ||
      name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      city.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bio.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesCategory && matchesQuery;
  });

  return (
    <AppShell>
      <div className="w-full flex flex-col gap-12 py-2">
        {/* ── 1. Hero Spotlight Section ── */}
        <section
          aria-label="Hero Spotlight"
          className="relative w-full rounded-3xl overflow-hidden p-6 md:p-12 flex flex-col justify-between min-h-[340px] md:min-h-[400px] border border-border-subtle shadow-2xl"
          style={{
            background:
              'linear-gradient(135deg, rgba(15,23,42,0.96) 0%, rgba(10,10,15,0.92) 60%, rgba(30,27,75,0.96) 100%), url("https://images.unsplash.com/photo-1542038784456-1ea8e935640e?w=1600&q=80") center/cover no-repeat',
          }}
        >
          <div className="absolute top-0 right-0 w-96 h-96 rounded-full bg-accent-blue/20 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <span className="px-3.5 py-1.5 rounded-full text-caption font-semibold bg-accent-blue/20 text-accent-blue border border-accent-blue/30 backdrop-blur-md">
              PAKISTAN'S PREMIER PHOTOGRAPHY MARKETPLACE
            </span>
            <div className="flex items-center gap-2 text-text-secondary text-caption">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Real-Time Calendar Availability</span>
            </div>
          </div>

          <div className="relative z-10 max-w-2xl mt-6 flex flex-col gap-3">
            <h1 className="text-display text-2xl sm:text-3xl md:text-[40px] font-extrabold text-white leading-tight">
              Book Verified Professional Photographers with Confidence
            </h1>
            <p className="text-body md:text-h3 text-text-secondary font-normal max-w-xl">
              Discover top-rated talent across Lahore, Karachi, Islamabad, and beyond. Inspect authentic portfolios, lock dates with atomic slot holds, and collaborate smoothly.
            </p>
          </div>

          {/* Search Controls */}
          <div className="relative z-10 mt-6 w-full max-w-3xl flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-text-muted">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <input
                id="photographer-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by city, style (Wedding, Portrait...), or photographer name..."
                className="w-full pl-12 pr-4 py-3.5 sm:py-4 bg-bg-surface-2/90 backdrop-blur-md border border-border-subtle rounded-xl text-body text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-blue transition-all"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsAiModalOpen(true)}
              className="px-5 py-3.5 sm:py-4 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold rounded-xl shadow-lg shadow-violet-600/30 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>✨</span> AI Style Matcher
            </button>
            <button
              onClick={() => {
                const el = document.getElementById('featured-pros');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-6 py-3.5 sm:py-4 bg-accent-blue hover:bg-accent-blue-light text-white font-semibold rounded-xl shadow-lg shadow-accent-blue/30 transition-all text-center"
            >
              Explore Talent
            </button>
          </div>
        </section>

        <AiStyleMatcherModal
          isOpen={isAiModalOpen}
          onClose={() => setIsAiModalOpen(false)}
        />

        {/* ── 2. How It Works (T4.5) ── */}
        <section aria-label="How PixelMatch Works" className="w-full flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">How PixelMatch Works</h2>
            <p className="text-body-sm text-text-muted">A streamlined, transparent booking experience from inquiry to delivery.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-bg-surface border border-border-subtle flex flex-col gap-3 shadow-card">
              <div className="w-10 h-10 rounded-xl bg-accent-blue/15 text-accent-blue font-bold flex items-center justify-center text-h3">
                1
              </div>
              <h3 className="text-h3 font-bold text-text-primary">Discover & Match</h3>
              <p className="text-body-sm text-text-secondary">
                Filter verified photographers by city, specialty, and pricing, or upload reference images to let our AI Matcher discover matching visual styles.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-bg-surface border border-border-subtle flex flex-col gap-3 shadow-card">
              <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-400 font-bold flex items-center justify-center text-h3">
                2
              </div>
              <h3 className="text-h3 font-bold text-text-primary">Live Calendar & Slot Hold</h3>
              <p className="text-body-sm text-text-secondary">
                Select an open time slot on the photographer's real-time calendar. Concurrency protection locks your date with an atomic 24-hour hold.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-bg-surface border border-border-subtle flex flex-col gap-3 shadow-card">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 font-bold flex items-center justify-center text-h3">
                3
              </div>
              <h3 className="text-h3 font-bold text-text-primary">Collaborate & Receive</h3>
              <p className="text-body-sm text-text-secondary">
                Share interactive mood boards, chat directly with contractor and team freelancers, and receive high-resolution delivered galleries or canvas prints.
              </p>
            </div>
          </div>
        </section>

        {/* ── 3. Category Filter Chips ── */}
        <section aria-label="Photography Categories" className="flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-border-subtle pb-4">
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar py-1">
              {categories.map((cat) => {
                const isActive = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-caption sm:text-body-sm font-medium whitespace-nowrap transition-all duration-200 ${
                      isActive
                        ? 'bg-accent-blue text-white shadow-lg shadow-accent-blue/25'
                        : 'bg-bg-surface-2 text-text-secondary border border-border-subtle hover:border-border-medium hover:text-text-primary'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            <span className="hidden md:inline-block text-body-sm text-text-muted font-medium whitespace-nowrap pl-4">
              {isLoading ? 'Scanning...' : `${filtered.length} verified pro${filtered.length === 1 ? '' : 's'}`}
            </span>
          </div>
        </section>

        {/* ── 4. Featured Photographers Grid ── */}
        <section id="featured-pros" aria-label="Featured Photographers" className="w-full flex flex-col gap-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-text-primary">Featured Photographers</h2>
              <p className="text-body-sm text-text-muted">Hand-picked professionals ready for your next project.</p>
            </div>
            {filtered.length > 0 && (
              <span className="text-caption text-text-muted">
                Showing {filtered.length} profile{filtered.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            <AnimatePresence>
              {isLoading
                ? [...Array(6)].map((_, i) => (
                    <div key={i} className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden animate-pulse">
                      <div className="h-52 bg-bg-surface-2" />
                      <div className="p-6 flex flex-col gap-3">
                        <div className="w-16 h-16 rounded-2xl bg-bg-surface-2" />
                        <div className="h-4 w-48 bg-bg-surface-2 rounded" />
                        <div className="h-3 w-32 bg-bg-surface-2 rounded" />
                        <div className="grid grid-cols-3 gap-2 mt-2">
                          {[...Array(3)].map((_, j) => <div key={j} className="h-20 rounded-xl bg-bg-surface-2" />)}
                        </div>
                      </div>
                    </div>
                  ))
                : filtered.map((p: any) => {
                    const coverImage      = p.portfolio?.[0]?.url || p.portfolio?.[0]?.imageUrl || 'https://images.unsplash.com/photo-1542038784456-1ea8e935640e?w=800&q=80';
                    const avatar          = p.user?.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&q=80';
                    const name            = p.user?.fullName || 'Photographer';
                    const city            = p.location?.city || 'Pakistan';
                    const portfolioImages = (p.portfolio || []).slice(0, 3).map((item: any) => item.url || item.imageUrl).filter(Boolean);
                    const rate            = p.basePrice ?? p.pricing?.hourlyRate ?? 15000;
                    const catList         = p.categories || p.specialties || [];

                    return (
                      <motion.div
                        key={p._id}
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -15 }}
                        className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden flex flex-col hover:border-border-medium transition-all duration-300 group shadow-card"
                      >
                        {/* Cover */}
                        <div className="relative h-52 w-full overflow-hidden bg-bg-surface-2">
                          <img src={coverImage} alt={name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                          <div className="absolute inset-0 bg-gradient-to-t from-bg-surface via-transparent to-transparent opacity-90" />
                          <div className="absolute top-3 right-3 bg-bg-base/85 backdrop-blur-md px-3 py-1 rounded-full border border-border-subtle shadow-sm">
                            <span className="text-body-sm font-bold text-text-primary">Rs. {rate.toLocaleString()}</span>
                            <span className="text-caption text-text-muted"> /session</span>
                          </div>
                        </div>

                        {/* Profile Info */}
                        <div className="p-6 flex flex-col gap-4 -mt-10 relative z-10 flex-1 justify-between">
                          <div className="flex items-end justify-between">
                            <div className="relative">
                              <img src={avatar} alt={name} className="w-16 h-16 rounded-2xl border-2 border-bg-surface object-cover shadow-lg" />
                              <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-accent-blue border-2 border-bg-surface flex items-center justify-center">
                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                </svg>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 bg-bg-surface-2 px-3 py-1.5 rounded-xl border border-border-subtle">
                              <svg className="w-4 h-4 text-star-gold" viewBox="0 0 20 20" fill="currentColor">
                                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/>
                              </svg>
                              <span className="text-body-sm font-bold text-text-primary">{p.averageRating > 0 ? p.averageRating.toFixed(1) : '5.0'}</span>
                              <span className="text-caption text-text-muted">({p.totalReviews ?? 0})</span>
                            </div>
                          </div>

                          <div>
                            <h3 className="text-h2 font-bold text-text-primary">{name}</h3>
                            <p className="text-body-sm text-text-secondary mt-0.5 line-clamp-2">{p.bio || 'Professional Photographer'}</p>
                            <p className="text-caption text-text-muted mt-1.5 flex items-center gap-1">
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                              </svg>
                              {city}
                              {p.experience ? ` • ${p.experience} yrs exp` : ''}
                            </p>
                            {catList.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mt-2.5">
                                {catList.slice(0, 3).map((cat: string, ci: number) => (
                                  <span
                                    key={ci}
                                    className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-accent-blue/10 text-accent-blue border border-accent-blue/20"
                                  >
                                    {cat}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Portfolio Thumbnails */}
                          {portfolioImages.length > 0 && (
                            <div className="grid grid-cols-3 gap-2 mt-1">
                              {portfolioImages.map((img: string, idx: number) => (
                                <div key={idx} className="h-18 rounded-xl overflow-hidden bg-bg-surface-2 group/img">
                                  <img src={img} alt="" className="w-full h-full object-cover group-hover/img:scale-110 transition-transform duration-300" />
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Action CTAs */}
                          <div className="flex items-center gap-3 mt-3 pt-3 border-t border-border-subtle">
                            <Link
                              to={`/photographer/${p._id}`}
                              className="flex-1 py-2.5 sm:py-3 bg-accent-blue text-white font-semibold text-body-sm rounded-xl hover:bg-accent-blue-light transition-colors shadow-md text-center"
                            >
                              View Portfolio & Calendar
                            </Link>
                            <Link
                              to={`/booking/new?photographer=${p._id}`}
                              aria-label={`Book session with ${name}`}
                              title="Book directly"
                              className="p-2.5 sm:p-3 rounded-xl border border-accent-blue/40 text-accent-blue hover:bg-accent-blue/10 transition-colors"
                            >
                              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                              </svg>
                            </Link>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })
              }
            </AnimatePresence>
          </div>

          {/* Empty State Fallback */}
          {!isLoading && filtered.length === 0 && (
            <div className="flex flex-col items-center gap-3 py-16 text-center bg-bg-surface border border-border-subtle rounded-2xl p-8">
              <p className="text-4xl">📷</p>
              <h3 className="text-h2 font-bold text-text-primary">No Matching Photographers Found</h3>
              <p className="text-body text-text-muted max-w-sm">
                Try selecting 'All' categories or modifying your search query to discover more verified pros.
              </p>
              <button
                onClick={() => { setSearchQuery(''); setSelectedCategory('All'); }}
                className="mt-2 px-5 py-2.5 rounded-xl bg-accent-blue text-white font-semibold hover:opacity-90 transition-opacity"
              >
                Reset Search Filters
              </button>
            </div>
          )}
        </section>

        {/* ── 5. Approved Testimonials Section (T4.5) ── */}
        <section aria-label="Client Testimonials" className="w-full flex flex-col gap-6 py-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl sm:text-2xl font-bold text-text-primary">What Clients Say</h2>
            <p className="text-body-sm text-text-muted">Authentic verified feedback from couples, brands, and event organizers.</p>
          </div>

          {testimonials.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.slice(0, 3).map((item: any) => (
                <div
                  key={item._id}
                  className="p-6 rounded-2xl bg-bg-surface border border-border-subtle flex flex-col justify-between gap-4 shadow-card"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-1 text-star-gold">
                      {[...Array(Number(item.rating) || 5)].map((_, i) => (
                        <span key={i}>★</span>
                      ))}
                    </div>
                    <p className="text-body-sm text-text-secondary italic">"{item.content || item.comment || 'Outstanding professionalism and photo quality.'}"</p>
                  </div>
                  <div className="flex items-center gap-3 pt-3 border-t border-border-subtle">
                    <div className="w-9 h-9 rounded-full bg-accent-blue/20 text-accent-blue font-bold flex items-center justify-center text-caption">
                      {(item.client?.fullName || item.clientName || 'C')[0].toUpperCase()}
                    </div>
                    <div>
                      <h4 className="text-body-sm font-bold text-text-primary">{item.client?.fullName || item.clientName || 'Verified Client'}</h4>
                      <p className="text-caption text-text-muted">Verified Booking</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-2xl bg-bg-surface border border-border-subtle flex flex-col md:flex-row items-center justify-between gap-4">
              <div>
                <h4 className="text-h3 font-bold text-text-primary">Be the First to Review</h4>
                <p className="text-body-sm text-text-muted">Book a verified photographer today and share your story with the community.</p>
              </div>
              <button
                onClick={() => {
                  const el = document.getElementById('photographer-search');
                  if (el) el.focus();
                }}
                className="px-5 py-2.5 bg-bg-surface-2 border border-border-subtle hover:border-border-medium text-text-primary rounded-xl font-semibold transition-colors"
              >
                Find a Photographer
              </button>
            </div>
          )}
        </section>

        {/* ── 6. Print Store Teaser (T4.5) ── */}
        <section aria-label="Fine Art Print Store Teaser" className="w-full flex flex-col gap-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-text-primary">Fine Art Print Store</h2>
              <p className="text-body-sm text-text-muted">Order museum-grade archival prints delivered straight to your door.</p>
            </div>
            <Link
              to="/print-store"
              className="text-body-sm font-semibold text-accent-blue hover:underline flex items-center gap-1 self-start sm:self-auto"
            >
              Browse Full Gallery <span>→</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
            {(printItems.length > 0 ? printItems : [
              {
                _id: 'sample_print_1',
                title: 'Karakoram Golden Hour',
                price: 8500,
                imageUrl: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800&q=80',
                paperType: 'Archival Matte Canvas',
              },
              {
                _id: 'sample_print_2',
                title: 'Badshahi Mosque Dusk Reflection',
                price: 12000,
                imageUrl: 'https://images.unsplash.com/photo-1519741497674-611481863552?w=800&q=80',
                paperType: 'Hahnemühle Photo Rag',
              },
              {
                _id: 'sample_print_3',
                title: 'Old Lahore Alleyways',
                price: 9500,
                imageUrl: 'https://images.unsplash.com/photo-1511895426328-dc8714191300?w=800&q=80',
                paperType: 'Museum Satin Lustre',
              },
            ]).map((item: any) => (
              <div
                key={item._id}
                className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden flex flex-col group shadow-card"
              >
                <div className="relative h-48 w-full overflow-hidden bg-bg-surface-2">
                  <img
                    src={item.imageUrl || item.url || 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800&q=80'}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute bottom-2.5 right-2.5 bg-bg-base/85 backdrop-blur-md px-2.5 py-1 rounded-lg border border-border-subtle">
                    <span className="text-caption font-bold text-text-primary">Rs. {(item.price || 8500).toLocaleString()}</span>
                  </div>
                </div>
                <div className="p-4 flex flex-col gap-1.5 justify-between flex-1">
                  <div>
                    <h4 className="text-body-sm font-bold text-text-primary">{item.title}</h4>
                    <p className="text-caption text-text-muted">{item.paperType || 'Archival Canvas'}</p>
                  </div>
                  <Link
                    to="/print-store"
                    className="mt-2 text-center py-2 bg-bg-surface-2 hover:bg-accent-blue hover:text-white text-text-primary text-caption font-semibold rounded-lg border border-border-subtle transition-colors"
                  >
                    Order Print Inquiry
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
};

export default HomePage;
