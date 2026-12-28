/**
 * MoodBoardPage — Collaborative Vision Board (FR-6)
 *
 * Features:
 * - Grid of mood board images uploaded by client
 * - Photographer can add reference images
 * - Image lightbox viewer
 * - Notes/description section
 * - Permission-scoped: client + assigned photographer + freelancers
 */

import React, { useState, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import Button from '@/components/ui/Button';
import { getMoodBoard, addMoodBoardImage, deleteMoodBoardImage } from '@/api/moodboard.api';

// ─── Demo data ────────────────────────────────────────────────────────────────


// ─── Main Component ───────────────────────────────────────────────────────────

export const MoodBoardPage: React.FC = () => {
  const { bookingId } = useParams<{ bookingId: string }>();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedImage, setSelectedImage] = useState<{ url: string; caption: string } | null>(null);
  const [newCaption, setNewCaption] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const { data: board } = useQuery({
    queryKey: ['moodboard', bookingId],
    queryFn: () => getMoodBoard(bookingId as string),
    enabled: Boolean(bookingId),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ boardId, imageId }: { boardId: string; imageId: string }) =>
      deleteMoodBoardImage(boardId, imageId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['moodboard'] }),
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !board) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append('image', file);
    formData.append('caption', newCaption || file.name.split('.')[0]);
    try {
      await addMoodBoardImage(board._id, formData);
      queryClient.invalidateQueries({ queryKey: ['moodboard'] });
      setNewCaption('');
    } catch (err) {
      console.error('Mood board upload failed', err);
    } finally {
      setIsUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (!board) {
    return (
      <AppShell>
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="w-8 h-8 border-2 border-accent-blue border-t-transparent rounded-full animate-spin" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="w-full flex flex-col gap-8 pb-16">

        {/* ── Header ── */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h1 className="text-h1 font-bold text-text-primary">{board.title || 'Mood Board'}</h1>
            <p className="text-body-sm text-text-muted mt-1">
              {board.images?.length || 0} reference images · {board.createdAt ? `Created ${new Date(board.createdAt).toLocaleDateString('en-PK', { month: 'long', day: 'numeric', year: 'numeric' })}` : ''}
            </p>
          </div>
          <Button
            variant="primary-blue"
            size="sm"
            onClick={() => fileRef.current?.click()}
            isLoading={isUploading}
          >
            + Add Image
          </Button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
        </div>

        {/* ── Notes / Vision Description ── */}
        {board.notes && (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 flex gap-4 items-start">
            <div className="w-10 h-10 rounded-xl bg-violet-500/15 flex items-center justify-center flex-shrink-0 mt-0.5">
              <svg className="w-5 h-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div>
              <h3 className="text-body font-bold text-text-primary mb-1">Client Vision Notes</h3>
              <p className="text-body-sm text-text-secondary leading-relaxed">{board.notes}</p>
            </div>
          </div>
        )}

        {/* ── Upload Caption Input ── */}
        <div className="flex items-center gap-3">
          <input
            type="text"
            placeholder="Caption for next upload..."
            value={newCaption}
            onChange={(e) => setNewCaption(e.target.value)}
            className="flex-1 bg-bg-input border border-border-subtle rounded-xl px-4 py-2.5 text-body-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-blue transition-colors max-w-xs"
          />
          <span className="text-caption text-text-muted">Optional caption before uploading</span>
        </div>

        {/* ── Image Grid ── */}
        {!board.images?.length ? (
          <div
            onClick={() => fileRef.current?.click()}
            className="border-2 border-dashed border-border-medium rounded-2xl p-16 text-center cursor-pointer hover:border-accent-blue hover:bg-accent-blue/5 transition-all"
          >
            <p className="text-4xl mb-3">🖼️</p>
            <p className="text-body font-semibold text-text-primary">No reference images yet</p>
            <p className="text-caption text-text-muted mt-1">Click to upload your first inspiration image</p>
          </div>
        ) : (
          <div className="columns-1 sm:columns-2 md:columns-3 gap-4 space-y-4">
            {board.images.map((img: any, idx: number) => (
              <motion.div
                key={img._id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: idx * 0.05 }}
                className="relative break-inside-avoid rounded-2xl overflow-hidden bg-bg-surface-2 border border-border-subtle group cursor-pointer shadow-md"
                onClick={() => setSelectedImage({ url: img.url, caption: img.caption })}
              >
                <img
                  src={img.url}
                  alt={img.caption}
                  className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-105"
                  loading="lazy"
                />

                {/* Hover overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-bg-base/90 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-4">
                  <p className="text-body-sm font-medium text-white truncate flex-1">{img.caption}</p>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteMutation.mutate({ boardId: board._id, imageId: img._id });
                    }}
                    className="ml-3 w-8 h-8 rounded-lg bg-red-500/80 flex items-center justify-center hover:bg-red-500 transition-colors flex-shrink-0"
                    title="Remove image"
                  >
                    <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>

                {/* Index badge */}
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-bg-base/70 backdrop-blur-sm text-label font-bold text-text-primary">
                  #{idx + 1}
                </div>
              </motion.div>
            ))}

            {/* Add new tile */}
            <motion.div
              whileHover={{ scale: 1.01 }}
              onClick={() => fileRef.current?.click()}
              className="break-inside-avoid min-h-[180px] rounded-2xl border-2 border-dashed border-border-medium flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-accent-blue hover:bg-accent-blue/5 transition-all"
            >
              <div className="w-10 h-10 rounded-xl bg-accent-blue/15 flex items-center justify-center">
                <svg className="w-5 h-5 text-accent-blue" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </div>
              <p className="text-caption text-text-muted font-medium">Add Image</p>
            </motion.div>
          </div>
        )}

      </div>

      {/* ── Lightbox ── */}
      <AnimatePresence>
        {selectedImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedImage(null)}
            className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex items-center justify-center p-4 md:p-12"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9 }}
              onClick={(e) => e.stopPropagation()}
              className="max-w-4xl w-full flex flex-col gap-4"
            >
              <img
                src={selectedImage.url}
                alt={selectedImage.caption}
                className="w-full max-h-[80vh] rounded-2xl object-contain shadow-2xl"
              />
              {selectedImage.caption && (
                <p className="text-body text-center text-text-secondary font-medium">{selectedImage.caption}</p>
              )}
              <button
                onClick={() => setSelectedImage(null)}
                className="absolute top-6 right-6 w-10 h-10 rounded-full bg-bg-surface border border-border-subtle flex items-center justify-center text-text-muted hover:text-text-primary hover:border-border-medium transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
};

export default MoodBoardPage;
