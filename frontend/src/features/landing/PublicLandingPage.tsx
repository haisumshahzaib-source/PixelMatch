import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../../api/axiosClient';

interface CategoryItem {
  _id: string;
  name: string;
  description?: string;
  icon?: string;
  isActive?: boolean;
}

interface PhotographerItem {
  _id: string;
  user?: {
    _id: string;
    fullName?: string;
    email?: string;
    avatar?: string;
  };
  bio?: string;
  categories?: string[];
  basePrice?: number;
  averageRating?: number;
  totalReviews?: number;
  location?: {
    city?: string;
    country?: string;
  };
  verificationStatus?: string;
}

interface TestimonialItem {
  _id: string;
  content: string;
  rating: number;
  client?: {
    fullName?: string;
    avatar?: string;
  };
  photographer?: {
    name?: string;
    businessName?: string;
    avatar?: string;
  };
  createdAt?: string;
}

export const PublicLandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [showAppModal, setShowAppModal] = useState(false);

  // ── Real Data Queries ──────────────────────────────────────────────────────
  const { data: categories = [], isLoading: loadingCategories } = useQuery<CategoryItem[]>({
    queryKey: ['landingCategories'],
    queryFn: async () => {
      const res = await apiClient.get('/categories');
      return Array.isArray(res.data?.data) ? res.data.data : [];
    },
    staleTime: 60_000,
  });

  const { data: photographers = [], isLoading: loadingPhotographers } = useQuery<PhotographerItem[]>({
    queryKey: ['landingPhotographers'],
    queryFn: async () => {
      const res = await apiClient.get('/photographers?isVerified=true');
      return Array.isArray(res.data?.data) ? res.data.data : [];
    },
    staleTime: 60_000,
  });

  const { data: testimonials = [], isLoading: loadingTestimonials } = useQuery<TestimonialItem[]>({
    queryKey: ['landingTestimonials'],
    queryFn: async () => {
      const res = await apiClient.get('/testimonials');
      return Array.isArray(res.data?.data) ? res.data.data : [];
    },
    staleTime: 60_000,
  });

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col font-sans selection:bg-purple-500 selection:text-white">
      {/* ── Top Navigation Bar ────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 backdrop-blur-md bg-[#0B0F17]/85 border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
          <div
            className="flex items-center gap-3 cursor-pointer"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
                />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <span className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-200 to-purple-400 bg-clip-text text-transparent">
              PixelMatch
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-400">
            <a href="#categories" className="hover:text-white transition-colors">Categories</a>
            <a href="#photographers" className="hover:text-white transition-colors">Creators</a>
            <a href="#features" className="hover:text-white transition-colors">Platform</a>
            <a href="#testimonials" className="hover:text-white transition-colors">Reviews</a>
            <a href="#architecture" className="hover:text-white transition-colors">Architecture</a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              id="admin-portal-nav-btn"
              onClick={() => navigate('/login')}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/60 rounded-lg transition-all border border-slate-700/60"
            >
              Admin Portal
            </button>
            <button
              id="get-app-nav-btn"
              onClick={() => setShowAppModal(true)}
              className="px-4 py-2 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-lg shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
            >
              Get App
            </button>
          </div>
        </div>
      </header>

      {/* ── Hero Section ──────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pt-20 pb-24 lg:pt-28 lg:pb-32">
        <div className="absolute inset-0 -z-10 pointer-events-none">
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[650px] bg-indigo-600/15 rounded-full blur-3xl" />
          <div className="absolute top-1/3 left-1/3 w-[450px] h-[450px] bg-purple-600/10 rounded-full blur-3xl" />
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800/80 border border-slate-700 text-xs font-semibold text-purple-300 mb-8 backdrop-blur-sm shadow-inner">
            <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            End-User Mobile Experience • Enterprise Web Administration
          </div>

          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.1] mb-8">
            The Modern Marketplace for{' '}
            <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
              Photography Talent
            </span>
          </h1>

          <p className="text-lg sm:text-xl text-slate-400 max-w-3xl mx-auto mb-10 leading-relaxed font-normal">
            Discover verified photographers, match your visual aesthetic with neural vision models, and book shoots with atomic slot holds and secure escrow protection.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              id="hero-get-app-btn"
              onClick={() => setShowAppModal(true)}
              className="w-full sm:w-auto px-8 py-4 rounded-xl font-semibold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 shadow-xl shadow-indigo-600/25 transition-all transform hover:-translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
              <span>Download Flutter App</span>
            </button>
            <button
              id="hero-admin-portal-btn"
              onClick={() => navigate('/login')}
              className="w-full sm:w-auto px-8 py-4 rounded-xl font-semibold text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Administrator Portal</span>
              <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* ── Real Categories Section ───────────────────────────────────── */}
      <section id="categories" className="py-20 border-t border-slate-800/80 bg-slate-900/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-xs uppercase tracking-widest font-semibold text-indigo-400 mb-2">Curated Disciplines</h2>
            <p className="text-3xl font-bold tracking-tight text-white">Photography Categories</p>
            <p className="text-slate-400 text-sm mt-2">Specialized visual artists across genres and event types.</p>
          </div>

          {loadingCategories ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="h-28 rounded-2xl bg-slate-800/40 animate-pulse border border-slate-800" />
              ))}
            </div>
          ) : categories.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-800/30 border border-slate-800 text-slate-400 max-w-md mx-auto">
              <svg className="w-10 h-10 mx-auto mb-3 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16m-7 6h7" />
              </svg>
              <p className="text-base font-medium text-slate-300">No categories found</p>
              <p className="text-xs text-slate-500 mt-1">Categories are initialized automatically upon backend startup.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {categories.map((cat) => (
                <div
                  key={cat._id}
                  className="p-5 rounded-2xl bg-slate-800/40 border border-slate-700/60 hover:border-indigo-500/50 hover:bg-slate-800/70 transition-all group"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center text-sm font-bold group-hover:scale-105 transition-transform">
                      {cat.name.charAt(0)}
                    </div>
                    <h3 className="font-semibold text-white text-base tracking-tight">{cat.name}</h3>
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {cat.description || `Specialized photography services in ${cat.name}.`}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Featured Verified Photographers ───────────────────────────── */}
      <section id="photographers" className="py-20 border-t border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-xs uppercase tracking-widest font-semibold text-emerald-400 mb-2">Verified Talent</h2>
            <p className="text-3xl font-bold tracking-tight text-white">Featured Photographers</p>
            <p className="text-slate-400 text-sm mt-2">Every creator is reviewed and verified by platform administrators.</p>
          </div>

          {loadingPhotographers ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-64 rounded-2xl bg-slate-800/40 animate-pulse border border-slate-800" />
              ))}
            </div>
          ) : photographers.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-800/30 border border-slate-800 text-slate-400 max-w-md mx-auto">
              <svg className="w-10 h-10 mx-auto mb-3 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <p className="text-base font-medium text-slate-300">No verified photographers yet</p>
              <p className="text-xs text-slate-500 mt-1">New photographer onboarding submissions are pending review.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {photographers.slice(0, 6).map((photographer) => (
                <div
                  key={photographer._id}
                  className="p-6 rounded-2xl bg-slate-800/40 border border-slate-700/60 hover:border-emerald-500/50 hover:bg-slate-800/70 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-4 mb-4">
                      <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 flex items-center justify-center font-bold text-white text-lg overflow-hidden border border-slate-600 shrink-0">
                        {photographer.user?.avatar ? (
                          <img src={photographer.user.avatar} alt="Avatar" className="w-full h-full object-cover" />
                        ) : (
                          (photographer.user?.fullName || 'P').charAt(0)
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-white text-base truncate">
                            {photographer.user?.fullName || 'Verified Photographer'}
                          </h3>
                          <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[10px] font-bold shrink-0">
                            ✓
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 truncate">
                          {photographer.location?.city ? `${photographer.location.city}, ${photographer.location.country || ''}` : 'Location flexible'}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-300 line-clamp-3 mb-4 leading-relaxed">
                      {photographer.bio || 'Professional photographer equipped for studio, editorial, and commercial commissions.'}
                    </p>

                    {photographer.categories && photographer.categories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-4">
                        {photographer.categories.slice(0, 3).map((cat, idx) => (
                          <span key={idx} className="text-[11px] px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-slate-300 font-medium">
                            {cat}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-700/60 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1 text-amber-400 font-semibold">
                      <span>★</span>
                      <span>{Number(photographer.averageRating || 5.0).toFixed(1)}</span>
                      <span className="text-slate-500 font-normal">({photographer.totalReviews || 0})</span>
                    </div>
                    <div className="text-slate-300">
                      From <span className="font-bold text-white">${photographer.basePrice || 150}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Features & Platform Guarantees ───────────────────────────── */}
      <section id="features" className="py-20 border-t border-slate-800/80 bg-slate-900/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <h2 className="text-xs uppercase tracking-widest font-semibold text-indigo-400 mb-3">Enterprise Core Features</h2>
            <p className="text-3xl sm:text-4xl font-bold tracking-tight text-white">Engineered for Creative Production</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 rounded-2xl bg-slate-800/40 border border-slate-700/60 hover:border-indigo-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-white mb-2">AI Style Matching</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                PyTorch & OpenAI CLIP ViT-B/32 vision embeddings evaluate moodboards to match portfolios on semantic color, lighting, and composition.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-800/40 border border-slate-700/60 hover:border-purple-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Atomic Slot Holds</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Compound unique index concurrency with TTL expiry ensures zero overlapping holds or double-bookings under concurrent client requests.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-800/40 border border-slate-700/60 hover:border-emerald-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Immutable Escrow Protection</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Controlled state transitions: manual bank receipt proof upload, administrative verification, and escrow release with zero mock bypass outside tests.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-800/40 border border-slate-700/60 hover:border-pink-500/50 transition-all group">
              <div className="w-12 h-12 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Real-Time Socket Channels</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Sub-25ms authenticated Socket.IO communication with monotonic sequence counters, direct client-photographer threads, and team dispatch channels.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Approved Testimonials ─────────────────────────────────────── */}
      <section id="testimonials" className="py-20 border-t border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-xs uppercase tracking-widest font-semibold text-purple-400 mb-2">Client Feedback</h2>
            <p className="text-3xl font-bold tracking-tight text-white">Verified Client Testimonials</p>
            <p className="text-slate-400 text-sm mt-2">Authentic reviews published by verified shoot clients.</p>
          </div>

          {loadingTestimonials ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-44 rounded-2xl bg-slate-800/40 animate-pulse border border-slate-800" />
              ))}
            </div>
          ) : testimonials.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-800/30 border border-slate-800 text-slate-400 max-w-md mx-auto">
              <svg className="w-10 h-10 mx-auto mb-3 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              <p className="text-base font-medium text-slate-300">No client testimonials yet</p>
              <p className="text-xs text-slate-500 mt-1">Clients can submit testimonials upon completed shoot sessions.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.map((t) => (
                <div
                  key={t._id}
                  className="p-6 rounded-2xl bg-slate-800/40 border border-slate-700/60 hover:border-purple-500/50 hover:bg-slate-800/70 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-1 text-amber-400 mb-3 text-sm">
                      {[...Array(t.rating || 5)].map((_, i) => (
                        <span key={i}>★</span>
                      ))}
                    </div>
                    <p className="text-sm text-slate-300 italic mb-4 leading-relaxed">
                      "{t.content}"
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-700/60 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-purple-600/30 text-purple-300 flex items-center justify-center font-bold text-xs shrink-0">
                      {(t.client?.fullName || 'C').charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{t.client?.fullName || 'Client'}</p>
                      {t.photographer && (
                        <p className="text-[11px] text-slate-400 truncate">
                          Shoot with {t.photographer.businessName || t.photographer.name || 'Photographer'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Architecture & Roles ──────────────────────────────────────── */}
      <section id="architecture" className="py-20 border-t border-slate-800/80 bg-slate-900/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-xs font-semibold text-indigo-400 mb-4">
                Platform Architecture & Separation of Concerns
              </div>
              <h2 className="text-3xl sm:text-4xl font-bold text-white mb-6 tracking-tight">
                Dedicated Native Mobile App for End-Users • Purpose-Built Web Portal for Admins
              </h2>
              <p className="text-slate-400 mb-6 leading-relaxed">
                Per the verified software design specifications, PixelMatch strictly separates concerns across platforms:
              </p>
              <ul className="space-y-4 text-slate-300 text-sm">
                <li className="flex items-start gap-3">
                  <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">✓</div>
                  <div>
                    <strong className="text-white">Flutter Mobile App:</strong> Complete operational home for Clients, Contractors, and Freelancers featuring onboarding carousels, camera portfolio uploads, push alerts, and direct messaging.
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">✓</div>
                  <div>
                    <strong className="text-white">React Web Dashboard:</strong> Administrative portal equipped with platform revenue analytics, user moderation, photographer verification, complaint resolution, and payment proof validation.
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0 mt-0.5">✓</div>
                  <div>
                    <strong className="text-white">Audit Log Ledger:</strong> All administrative modifications automatically recorded into an append-only MongoDB audit collection.
                  </div>
                </li>
              </ul>
            </div>

            <div className="p-8 rounded-3xl bg-gradient-to-br from-slate-800/50 to-slate-900/80 border border-slate-700/80 shadow-2xl relative">
              <div className="text-xs uppercase tracking-widest text-slate-400 font-bold mb-4 flex items-center justify-between">
                <span>System Topology</span>
                <span className="text-emerald-400 font-mono">SYSTEM OPERATIONAL</span>
              </div>
              <div className="space-y-3 font-mono text-xs">
                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-300 flex justify-between">
                  <span>Backend Core:</span>
                  <span className="text-indigo-400">Node v24 • Express • MongoDB 7</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-300 flex justify-between">
                  <span>AI Microservice:</span>
                  <span className="text-purple-400">FastAPI • PyTorch • CLIP ViT-B/32</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-300 flex justify-between">
                  <span>Mobile Client:</span>
                  <span className="text-blue-400">Flutter 3.x • Provider • Socket.IO</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-300 flex justify-between">
                  <span>Admin Dashboard:</span>
                  <span className="text-emerald-400">Vite • React 18 • TypeScript</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Mobile App Instructions Section (No dead links) ───────────── */}
      <section id="mobile-app" className="py-20 border-t border-slate-800/80 bg-gradient-to-b from-[#0B0F17] to-indigo-950/20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4 tracking-tight">Ready to Experience PixelMatch?</h2>
          <p className="text-slate-400 mb-8 max-w-xl mx-auto">
            Clients and photographers access shoots, chats, bookings, and payments through the native mobile app.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              id="open-app-guide-btn"
              onClick={() => setShowAppModal(true)}
              className="px-6 py-3 rounded-xl font-medium bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 flex items-center gap-3 transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5 text-emerald-400" fill="currentColor" viewBox="0 0 24 24">
                <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.551 0 .9993.4482.9993.9993s-.4483.9997-.9993.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993s-.4482.9997-.9993.9997m11.4045-6.02l1.996-3.4572c.1118-.194.0453-.4419-.1487-.5537-.1939-.1118-.4418-.0453-.5536.1487l-2.021 3.5015C15.5398 8.411 13.8296 8 12 8s-3.5398.411-5.1542 1.0607l-2.021-3.5015c-.1119-.194-.3598-.2605-.5537-.1487-.194.1118-.2605.3597-.1487.5537l1.996 3.4572C3.0135 11.2363 1 14.5422 1 18.3973h22c0-3.8551-2.0135-7.161-5.1185-9.0759"/>
              </svg>
              <span>Install Flutter Mobile App</span>
            </button>
            <button
              id="footer-admin-portal-btn"
              onClick={() => navigate('/login')}
              className="px-6 py-3 rounded-xl font-medium bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-2 transition-colors shadow-lg shadow-indigo-600/20 cursor-pointer"
            >
              <span>Administrator Portal</span>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      {/* ── App Installation Guide Modal ─────────────────────────────── */}
      {showAppModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#121824] border border-slate-700/80 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold">
                  📱
                </div>
                <h3 className="text-lg font-bold text-white">PixelMatch Mobile App</h3>
              </div>
              <button
                onClick={() => setShowAppModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="py-4 space-y-4 text-sm text-slate-300">
              <p>
                PixelMatch is built with Flutter for Android, iOS, Windows, and Chrome web runtime. To launch or install the client application:
              </p>

              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2 font-mono text-xs">
                <div className="text-slate-400 font-sans font-semibold text-xs">Option A: Run Directly (Windows/Web/Device)</div>
                <div className="text-indigo-300 bg-slate-950 p-2 rounded border border-slate-800 select-all">
                  cd mobile && flutter run -d chrome
                </div>
                <div className="text-indigo-300 bg-slate-950 p-2 rounded border border-slate-800 select-all">
                  cd mobile && flutter run -d windows
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2 font-mono text-xs">
                <div className="text-slate-400 font-sans font-semibold text-xs">Option B: Build Android Release APK</div>
                <div className="text-emerald-300 bg-slate-950 p-2 rounded border border-slate-800 select-all">
                  cd mobile && flutter build apk --release
                </div>
                <p className="text-[11px] font-sans text-slate-400 mt-1">
                  Built binary is generated at <code className="text-slate-300">mobile/build/app/outputs/flutter-apk/app-release.apk</code>.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setShowAppModal(false)}
                className="px-4 py-2 text-sm font-medium bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Footer ────────────────────────────────────────────────────── */}
      <footer className="mt-auto border-t border-slate-800/80 py-10 bg-[#070A0F] text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-300">PixelMatch</span>
            <span>— Photography Marketplace Platform. All rights reserved.</span>
          </div>
          <div className="flex items-center gap-6">
            <button onClick={() => navigate('/login')} className="hover:text-slate-300 transition-colors cursor-pointer">Admin Login</button>
            <a href="#categories" className="hover:text-slate-300 transition-colors">Categories</a>
            <a href="#photographers" className="hover:text-slate-300 transition-colors">Creators</a>
            <a href="#features" className="hover:text-slate-300 transition-colors">Features</a>
            <a href="#testimonials" className="hover:text-slate-300 transition-colors">Testimonials</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PublicLandingPage;
