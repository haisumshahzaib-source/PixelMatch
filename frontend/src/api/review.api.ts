/**
 * Review API Client (FR-9)
 */

import apiClient from './axiosClient';

export interface ReviewData {
  _id: string;
  reviewer: {
    _id: string;
    fullName: string;
    avatar?: string;
  };
  rating: number;
  comment: string;
  booking: string | { _id: string; eventType?: string };
  createdAt: string;
}

export interface CreateReviewPayload {
  bookingId: string;
  rating: number;
  comment: string;
  targetId?: string;
  targetType?: 'photographer' | 'freelancer';
}

/** Get all reviews for the currently logged-in user */
export const getMyReviews = async (): Promise<ReviewData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: ReviewData[] }>('/reviews/my');
  return data.data || [];
};

/** Get review submitted for a specific booking */
export const getBookingReview = async (bookingId: string): Promise<ReviewData | null> => {
  const { data } = await apiClient.get<{ success: boolean; data: ReviewData | null }>(
    `/reviews/booking/${bookingId}`
  );
  return data.data || null;
};

/** Get reviews for a specific photographer by ID */
export const getPhotographerReviews = async (photographerId: string): Promise<ReviewData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: ReviewData[] }>(
    `/reviews/photographer/${photographerId}`
  );
  return data.data || [];
};

/** Create a review for a completed booking */
export const createReview = async (payload: CreateReviewPayload): Promise<ReviewData> => {
  const { data } = await apiClient.post<{ success: boolean; data: ReviewData }>('/reviews', payload);
  return data.data;
};
