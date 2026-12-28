/**
 * PixelMatch — AiStyleMatcherModal (FR-4 / FR-13 / TASK-004)
 * Evaluates reference photography (Pinterest, mood boards, Instagram)
 * against portfolio styles using Python computer vision microservice.
 */

import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  recommendPhotographersByImage,
  AiRecommendationResponse,
} from '@/api/ai.api';

interface AiStyleMatcherModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AiStyleMatcherModal: React.FC<AiStyleMatcherModalProps> = ({
  isOpen,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultsData, setResultsData] = useState<AiRecommendationResponse | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setError(null);
      setResultsData(null);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile) return;
    setIsAnalyzing(true);
    setError(null);
    try {
      const res = await recommendPhotographersByImage(selectedFile);
      setResultsData(res);
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to analyze reference image. Ensure AI microservice is running.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setResultsData(null);
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-bg-surface border border-border-subtle rounded-3xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 md:p-8 shadow-2xl relative"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-border-subtle mb-6">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center text-xl shadow-lg shadow-violet-600/30">
              ✨
            </span>
            <div>
              <h2 className="text-xl font-extrabold text-white">AI Style Matcher</h2>
              <p className="text-xs text-text-secondary mt-0.5">
                Upload an inspiration photo to discover photographers whose portfolio styles match your vision.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-text-secondary hover:text-white hover:bg-bg-surface-2 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Upload Zone */}
        {!previewUrl ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-border-medium hover:border-violet-500 rounded-2xl p-10 text-center cursor-pointer transition-colors bg-bg-surface-2/40 hover:bg-violet-500/5 group"
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*"
              className="hidden"
            />
            <div className="w-16 h-16 rounded-full bg-violet-600/10 text-violet-400 mx-auto flex items-center justify-center text-3xl mb-4 group-hover:scale-110 transition-transform">
              📸
            </div>
            <h3 className="font-bold text-white text-base">Select Reference Photo</h3>
            <p className="text-text-secondary text-sm mt-1 max-w-sm mx-auto">
              Choose an aesthetic photo from Pinterest, Instagram, or your shoot concept. PNG, JPG or WEBP up to 15MB.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Reference Image Preview & Controls */}
            <div className="flex flex-col sm:flex-row gap-5 items-center bg-bg-surface-2/60 border border-border-subtle rounded-2xl p-4">
              <img
                src={previewUrl}
                alt="Reference"
                className="w-28 h-28 object-cover rounded-xl border border-border-subtle shadow-md"
              />
              <div className="flex-1 space-y-2 text-center sm:text-left">
                <p className="font-bold text-white text-sm truncate max-w-xs">{selectedFile?.name}</p>
                <p className="text-xs text-text-secondary">
                  Ready for palette decomposition, YOLO object tagging, and aesthetic similarity matching.
                </p>
                <div className="flex items-center gap-2 pt-1 justify-center sm:justify-start">
                  <button
                    onClick={handleReset}
                    className="px-3 py-1.5 rounded-lg border border-border-subtle text-xs text-text-secondary hover:text-white transition-colors"
                  >
                    Change Photo
                  </button>
                  <button
                    onClick={handleAnalyze}
                    disabled={isAnalyzing}
                    className="px-5 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-xs font-semibold text-white shadow-md shadow-violet-600/30 transition-all disabled:opacity-50"
                  >
                    {isAnalyzing ? 'Analyzing Aesthetics...' : 'Run Visual Match'}
                  </button>
                </div>
              </div>
            </div>

            {/* Error banner */}
            {error && (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                ⚠️ {error}
              </div>
            )}

            {/* Analyzing Spinner */}
            {isAnalyzing && (
              <div className="py-12 text-center space-y-3">
                <div className="w-12 h-12 border-3 border-violet-500 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-sm font-semibold text-white">Extracting visual fingerprints...</p>
                <p className="text-xs text-text-secondary">
                  Decomposing color temperature, composition, and comparing with verified portfolios.
                </p>
              </div>
            )}

            {/* AI Results */}
            {resultsData && (
              <div className="space-y-6 pt-2">
                {/* Visual Fingerprint Summary */}
                {resultsData.reference && (
                  <div className="bg-bg-surface-2/40 border border-border-subtle rounded-2xl p-4">
                    <p className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">
                      Extracted Palette & Composition
                    </p>
                    <div className="flex items-center gap-3 flex-wrap">
                      {resultsData.reference.palette?.map((hex, i) => (
                        <div key={i} className="flex items-center gap-1.5 bg-bg-surface px-2 py-1 rounded-lg border border-border-subtle">
                          <span
                            className="w-4 h-4 rounded-full border border-white/20 inline-block"
                            style={{ backgroundColor: hex }}
                          />
                          <span className="text-[11px] font-mono text-text-secondary">{hex}</span>
                        </div>
                      ))}
                    </div>
                    {resultsData.reference.detectedTags && resultsData.reference.detectedTags.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap mt-3 pt-3 border-t border-border-subtle">
                        <span className="text-xs text-text-secondary font-medium mr-1">Scene Tags:</span>
                        {resultsData.reference.detectedTags.map((t, i) => (
                          <span key={i} className="px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400 text-[11px] font-semibold">
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Ranked Photographers */}
                <div>
                  <h3 className="text-sm font-bold text-white mb-3 flex items-center justify-between">
                    <span>Ranked Photographers ({resultsData.results?.length || 0})</span>
                    <span className="text-xs text-violet-400 font-normal">Cosine visual similarity</span>
                  </h3>

                  {(!resultsData.results || resultsData.results.length === 0) ? (
                    <p className="text-xs text-text-secondary italic">No high-confidence portfolio matches found for this photo.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {resultsData.results.map((p) => (
                        <div
                          key={p.photographerId}
                          className="bg-bg-surface-2 border border-border-subtle rounded-2xl p-4 hover:border-violet-500/50 transition-all flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2 mb-3">
                              <div className="flex items-center gap-2.5">
                                <img
                                  src={p.avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${p.name}`}
                                  alt={p.name}
                                  className="w-10 h-10 rounded-full object-cover border border-border-subtle"
                                />
                                <div>
                                  <h4 className="font-bold text-white text-sm">{p.name}</h4>
                                  <p className="text-[11px] text-text-secondary">{p.city || 'Verified Pro'}</p>
                                </div>
                              </div>
                              <span className="px-2 py-1 rounded-xl bg-violet-600/20 text-violet-300 border border-violet-500/30 text-xs font-extrabold tracking-tight">
                                {Math.round(p.matchScore)}% Match
                              </span>
                            </div>

                            {p.bestImageUrl && (
                              <div className="relative rounded-xl overflow-hidden mb-3 border border-border-subtle">
                                <img
                                  src={p.bestImageUrl}
                                  alt="Matching Portfolio"
                                  className="w-full h-28 object-cover hover:scale-105 transition-transform duration-300"
                                />
                                <span className="absolute bottom-1.5 left-1.5 bg-black/70 backdrop-blur-md px-1.5 py-0.5 rounded text-[10px] text-text-secondary">
                                  Top Matching Shot
                                </span>
                              </div>
                            )}

                            <div className="flex items-center gap-1.5 flex-wrap">
                              {p.categories.slice(0, 2).map((c) => (
                                <span key={c} className="px-2 py-0.5 rounded-full bg-bg-surface text-[10px] text-text-secondary border border-border-subtle">
                                  {c}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-3 mt-3 border-t border-border-subtle text-xs">
                            <span className="font-bold text-emerald-400">
                              PKR {p.basePrice.toLocaleString()}
                            </span>
                            <Link
                              to={`/photographer/${p.photographerId}`}
                              onClick={onClose}
                              className="px-3 py-1 rounded-lg bg-accent-blue text-white font-medium hover:bg-accent-blue-light transition-colors"
                            >
                              View Profile
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
};
