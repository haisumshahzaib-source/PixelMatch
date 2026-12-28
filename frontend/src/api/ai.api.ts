/**
 * PixelMatch — AI Computer Vision Recommendation Service (FR-4, FR-13)
 * Proxies visual reference matching and style extraction.
 */

import axiosClient from './axiosClient';

export interface AiReferenceSummary {
  palette?: string[];
  detectedTags?: string[];
  lighting?: string;
  composition?: string;
}

export interface AiRecommendedPhotographer {
  photographerId: string;
  userId: string;
  name: string;
  avatar?: string | null;
  city: string;
  categories: string[];
  averageRating: number;
  basePrice: number;
  matchScore: number;
  matchedTags?: string[];
  bestImageUrl?: string;
  imagesCompared?: number;
}

export interface AiRecommendationResponse {
  reference: AiReferenceSummary;
  results: AiRecommendedPhotographer[];
  meta?: {
    totalPortfoliosCompared: number;
    threshold: number;
  };
}

export const recommendPhotographersByImage = async (
  file: File
): Promise<AiRecommendationResponse> => {
  const formData = new FormData();
  formData.append('image', file);

  const res = await axiosClient.post('/ai/recommend-photographers', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

  return res.data.data;
};
