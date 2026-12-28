/**
 * PrintStorePage — FR-8 Print Store Management & Browse
 *
 * Photographer Mode (Seller): Upload, manage, publish/unpublish landscape prints
 * Client Mode (Buyer):        Browse and explore the public print store gallery
 *
 * Route: /print-store
 */

import React, { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
// @ts-ignore
import { getStoredUser } from '@/utils/user.utils';
import apiClient from '@/api/axiosClient';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PrintItem {
  _id: string;
  photographer: { _id: string; fullName: string; avatar?: string };
  title: string;
  description: string;
  price: number;
  image: { url: string; publicId: string };
  isPublished: boolean;
  publishedAt?: string;
  tags: string[];
  createdAt: string;
}

// ─── API helpers ──────────────────────────────────────────────────────────────

const browsePrints  = async (params?: Record<string, string>): Promise<PrintItem[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: PrintItem[] }>(
    '/print-store/browse', { params }
  );
  return data.data || [];
};

const getMyPrints = async (): Promise<PrintItem[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: PrintItem[] }>('/print-store/mine');
  return data.data || [];
};

const togglePublish = async (id: string): Promise<PrintItem> => {
  const { data } = await apiClient.patch<{ success: boolean; data: PrintItem }>(
    `/print-store/${id}/publish`
  );
  return data.data;
};

const deletePrint = async (id: string): Promise<void> => {
  await apiClient.delete(`/print-store/${id}`);
};

// ─── Photographer Upload Form ─────────────────────────────────────────────────

const UploadForm: React.FC<{ onSuccess: () => void }> = ({ onSuccess }) => {
  const [form, setForm]         = useState({ title: '', description: '', price: '', tags: '' });
  const [file, setFile]         = useState<File | null>(null);
  const [preview, setPreview]   = useState<string | null>(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      setPreview(URL.createObjectURL(f));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) { setError('Please select an image file.'); return; }
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('image', file);
      fd.append('title', form.title);
      fd.append('description', form.description);
      fd.append('price', form.price);
      fd.append('tags', form.tags);
      await apiClient.post('/print-store', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setForm({ title: '', description: '', price: '', tags: '' });
      setFile(null);
      setPreview(null);
      onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Upload failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Image drop area */}
      <div
        onClick={() => fileRef.current?.click()}
        className="w-full h-48 rounded-2xl border-2 border-dashed border-slate-700 hover:border-violet-500 flex flex-col items-center justify-center cursor-pointer transition-all bg-slate-950/40 group overflow-hidden relative"
      >
        {preview ? (
          <img src={preview} alt="preview" className="absolute inset-0 w-full h-full object-cover rounded-2xl opacity-80" />
        ) : (
          <>
            <span className="text-3xl mb-2">🖼️</span>
            <span className="text-sm text-slate-400 group-hover:text-violet-400 transition-colors">
              Click to select landscape photo
            </span>
            <span className="text-xs text-slate-600 mt-1">JPG, PNG, WEBP — max 10MB</span>
          </>
        )}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Title *</label>
          <input
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Golden Hour, Karachi Shoreline..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-violet-500 transition-colors"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Price (Rs.) *</label>
          <input
            required
            type="number"
            min="0"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
            placeholder="2500"
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-violet-500 transition-colors"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Description *</label>
        <textarea
          required
          rows={3}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Describe the scene, mood, and print quality..."
          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-violet-500 transition-colors resize-none"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Tags (comma-separated)</label>
        <input
          value={form.tags}
          onChange={(e) => setForm({ ...form, tags: e.target.value })}
          placeholder="landscape, sunset, mountains"
          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-violet-500 transition-colors"
        />
      </div>

      {error && (
        <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-800/40 rounded-xl px-3 py-2">{error}</p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-sm shadow-lg shadow-violet-500/20 transition-all disabled:opacity-50"
      >
        {loading ? 'Uploading...' : '+ Upload Print'}
      </button>
    </form>
  );
};

// ─── Edit Print Modal ─────────────────────────────────────────────────────────

const EditPrintModal: React.FC<{
  item: PrintItem;
  onClose: () => void;
  onSuccess: () => void;
}> = ({ item, onClose, onSuccess }) => {
  const [form, setForm] = useState({
    title: item.title,
    description: item.description,
    price: item.price.toString(),
    tags: item.tags.join(', '),
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiClient.put(`/print-store/${item._id}`, {
        title: form.title,
        description: form.description,
        price: Number(form.price),
        tags: form.tags,
      });
      onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Update failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
            ✏️ Edit Print Details
          </h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-sm p-1"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1 uppercase tracking-wider">Title *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1 uppercase tracking-wider">Price (Rs.) *</label>
              <input
                required
                type="number"
                min="0"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-violet-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1 uppercase tracking-wider">Tags</label>
              <input
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
                placeholder="landscape, sunset"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1 uppercase tracking-wider">Description *</label>
            <textarea
              required
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-violet-500 resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-800/40 rounded-xl px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-lg shadow-violet-600/20 disabled:opacity-50"
            >
              {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

// ─── Print Card (Photographer view) ──────────────────────────────────────────

const MyPrintCard: React.FC<{
  item: PrintItem;
  onTogglePublish: () => void;
  onEdit: () => void;
  onDelete: () => void;
}> = ({ item, onTogglePublish, onEdit, onDelete }) => (
  <motion.div
    layout
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    className="group relative bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden shadow-xl"
  >
    {/* Image */}
    <div className="relative h-48 overflow-hidden">
      <img
        src={item.image.url}
        alt={item.title}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-transparent to-transparent" />
      {/* Status badge */}
      <span className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
        item.isPublished
          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
          : 'bg-slate-800/80 border-slate-700 text-slate-400'
      }`}>
        {item.isPublished ? '● Published' : '○ Draft'}
      </span>
    </div>

    {/* Info */}
    <div className="p-4 space-y-3">
      <div>
        <h3 className="font-bold text-slate-100 text-sm leading-tight">{item.title}</h3>
        <p className="text-slate-400 text-xs mt-0.5 line-clamp-2">{item.description}</p>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-emerald-400 font-bold text-base">Rs. {item.price.toLocaleString()}</span>
        {item.tags.length > 0 && (
          <div className="flex gap-1 flex-wrap">
            {item.tags.slice(0, 2).map((t) => (
              <span key={t} className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">{t}</span>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 pt-1">
        <button
          onClick={onTogglePublish}
          className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all ${
            item.isPublished
              ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              : 'bg-emerald-600/90 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20'
          }`}
        >
          {item.isPublished ? 'Unpublish' : 'Publish'}
        </button>
        <button
          onClick={onEdit}
          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 transition-all"
          title="Edit print details"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
        </button>
        <button
          onClick={onDelete}
          className="p-2 rounded-xl bg-rose-950/50 hover:bg-rose-600/40 border border-rose-900/60 text-rose-400 transition-all"
          title="Delete print"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </div>
  </motion.div>
);

// ─── Public Browse Card ───────────────────────────────────────────────────────

const BrowseCard: React.FC<{ item: PrintItem }> = ({ item }) => (
  <motion.div
    whileHover={{ y: -4 }}
    className="group relative bg-slate-900/60 border border-slate-800/80 rounded-2xl overflow-hidden shadow-xl cursor-pointer"
  >
    {/* Image */}
    <div className="relative h-56 overflow-hidden">
      <img
        src={item.image.url}
        alt={item.title}
        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent opacity-80 group-hover:opacity-60 transition-opacity" />
    </div>

    {/* Info overlay */}
    <div className="p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold text-slate-100 text-sm leading-tight group-hover:text-violet-300 transition-colors">{item.title}</h3>
        <span className="text-emerald-400 font-extrabold text-sm flex-shrink-0">Rs. {item.price.toLocaleString()}</span>
      </div>
      <p className="text-slate-400 text-xs line-clamp-2">{item.description}</p>
      <div className="flex items-center gap-2 pt-1">
        {item.photographer?.avatar ? (
          <img src={item.photographer.avatar} className="w-5 h-5 rounded-full object-cover" alt="" />
        ) : (
          <div className="w-5 h-5 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-[9px] font-bold text-white">
            {item.photographer?.fullName?.charAt(0) || 'P'}
          </div>
        )}
        <span className="text-xs text-slate-500">{item.photographer?.fullName}</span>
      </div>
      {item.tags.length > 0 && (
        <div className="flex gap-1 flex-wrap pt-0.5">
          {item.tags.slice(0, 3).map((t) => (
            <span key={t} className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800/80 border border-slate-700 text-slate-400">{t}</span>
          ))}
        </div>
      )}
    </div>
  </motion.div>
);

// ─── Main Page ────────────────────────────────────────────────────────────────

export const PrintStorePage: React.FC = () => {
  const qc         = useQueryClient();
  const storedUser = getStoredUser();
  const isPhotographer = storedUser?.role === 'photographer' || storedUser?.role === 'PHOTOGRAPHER';

  const [tab, setTab]                 = useState<'browse' | 'manage'>('browse');
  const [search, setSearch]           = useState('');
  const [showUpload, setShowUpload]   = useState(false);
  const [editingItem, setEditingItem] = useState<PrintItem | null>(null);

  // Public browse query
  const { data: publicPrints = [], isLoading: browseLoading } = useQuery({
    queryKey: ['print-store-browse', search],
    queryFn:  () => browsePrints(search ? { search } : undefined),
    placeholderData: [],
  });

  // Photographer's own prints
  const { data: myPrints = [], isLoading: myLoading } = useQuery({
    queryKey: ['print-store-mine'],
    queryFn:  getMyPrints,
    enabled:  isPhotographer,
    placeholderData: [],
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => togglePublish(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['print-store-mine'] });
      qc.invalidateQueries({ queryKey: ['print-store-browse'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePrint(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['print-store-mine'] });
      qc.invalidateQueries({ queryKey: ['print-store-browse'] });
    },
  });

  return (
    <AppShell>
      <div className="w-full flex flex-col gap-8 pb-16">

        {/* ── Header ── */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-black bg-gradient-to-r from-violet-400 via-indigo-300 to-cyan-300 bg-clip-text text-transparent">
              Print Store
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              {isPhotographer
                ? 'Manage your landscape prints and set pricing for your gallery.'
                : 'Explore premium landscape prints from our talented photographers.'}
            </p>
          </div>

          {/* Tab switcher (photographer only) */}
          {isPhotographer && (
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl">
              {(['browse', 'manage'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all capitalize ${
                    tab === t
                      ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/20'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t === 'browse' ? '🛍️ Browse Store' : '📷 My Prints'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Browse Tab / Client View ── */}
        <AnimatePresence mode="wait">
          {(tab === 'browse' || !isPhotographer) && (
            <motion.div key="browse" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-6">

              {/* Search */}
              <div className="relative max-w-md">
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search prints by title or tag..."
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-violet-500 transition-colors"
                />
              </div>

              {browseLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {[...Array(8)].map((_, i) => (
                    <div key={i} className="h-72 bg-slate-900 rounded-2xl animate-pulse" />
                  ))}
                </div>
              ) : publicPrints.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-24 text-center">
                  <span className="text-5xl mb-4">🖼️</span>
                  <p className="text-lg font-bold text-slate-300">No prints in the store yet</p>
                  <p className="text-slate-500 text-sm mt-1">Photographers will upload their landscape collection here soon.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  <AnimatePresence>
                    {publicPrints.map((item) => (
                      <BrowseCard key={item._id} item={item} />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </motion.div>
          )}

          {/* ── My Prints Tab (photographer only) ── */}
          {tab === 'manage' && isPhotographer && (
            <motion.div key="manage" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-6">

              {/* Upload toggle */}
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-400">{myPrints.length} print{myPrints.length !== 1 ? 's' : ''} in your collection</p>
                <button
                  onClick={() => setShowUpload(!showUpload)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-violet-500/20 transition-all"
                >
                  {showUpload ? 'Cancel Upload' : '+ Upload New Print'}
                </button>
              </div>

              {/* Upload form */}
              <AnimatePresence>
                {showUpload && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 backdrop-blur-md">
                      <h3 className="text-sm font-bold text-slate-200 mb-5">Upload New Landscape Print</h3>
                      <UploadForm onSuccess={() => {
                        setShowUpload(false);
                        qc.invalidateQueries({ queryKey: ['print-store-mine'] });
                        qc.invalidateQueries({ queryKey: ['print-store-browse'] });
                      }} />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {myLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {[...Array(3)].map((_, i) => <div key={i} className="h-72 bg-slate-900 rounded-2xl animate-pulse" />)}
                </div>
              ) : myPrints.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center border border-dashed border-slate-800 rounded-2xl">
                  <span className="text-4xl mb-4">📷</span>
                  <p className="font-bold text-slate-300">No prints yet</p>
                  <p className="text-slate-500 text-sm mt-1">Upload your first landscape photo to start your print store.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  <AnimatePresence>
                    {myPrints.map((item) => (
                      <MyPrintCard
                        key={item._id}
                        item={item}
                        onTogglePublish={() => publishMutation.mutate(item._id)}
                        onEdit={() => setEditingItem(item)}
                        onDelete={() => {
                          if (confirm(`Delete "${item.title}"? This cannot be undone.`)) {
                            deleteMutation.mutate(item._id);
                          }
                        }}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Edit Modal ── */}
        <AnimatePresence>
          {editingItem && (
            <EditPrintModal
              item={editingItem}
              onClose={() => setEditingItem(null)}
              onSuccess={() => {
                setEditingItem(null);
                qc.invalidateQueries({ queryKey: ['print-store-mine'] });
                qc.invalidateQueries({ queryKey: ['print-store-browse'] });
              }}
            />
          )}
        </AnimatePresence>

      </div>
    </AppShell>
  );
};

export default PrintStorePage;
