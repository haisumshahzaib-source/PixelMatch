/**
 * MoodBoard API Client (FR-6)
 */

import apiClient from './axiosClient';

export interface MoodBoardImage {
  _id?: string;
  url: string;
  publicId?: string;
  caption?: string;
}

export interface MoodBoardData {
  _id: string;
  booking: string;
  accessList?: string[];
  title: string;
  notes?: string;
  description?: string;
  images: MoodBoardImage[];
  createdAt?: string;
}

export interface CreateMoodBoardPayload {
  bookingId: string;
  title?: string;
  description?: string;
  images?: MoodBoardImage[];
}

/** Create mood board for booking */
export const createMoodBoard = async (payload: CreateMoodBoardPayload): Promise<MoodBoardData> => {
  const { data } = await apiClient.post<{ success: boolean; data: MoodBoardData }>('/chat/moodboards', payload);
  return data.data;
};

/** Get mood boards for booking or user */
export const getMoodBoards = async (bookingId?: string): Promise<MoodBoardData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: MoodBoardData[] }>('/chat/moodboards', {
    params: { bookingId },
  });
  return data.data || [];
};

/** Get single mood board by bookingId or boardId */
export const getMoodBoard = async (bookingId: string): Promise<MoodBoardData | null> => {
  const boards = await getMoodBoards(bookingId);
  return boards[0] || null;
};

/** Add image to mood board */
export const addMoodBoardImage = async (boardId: string, formData: FormData): Promise<MoodBoardData> => {
  const { data } = await apiClient.post<{ success: boolean; data: MoodBoardData }>(`/chat/moodboards/${boardId}/images`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
};

/** Delete image from mood board */
export const deleteMoodBoardImage = async (boardId: string, imageId: string): Promise<void> => {
  await apiClient.delete(`/chat/moodboards/${boardId}/images/${imageId}`);
};
