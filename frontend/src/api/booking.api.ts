/**
 * Booking API Client (FR-5)
 *
 * Typed async API calls for Client booking creation, contractor workflow,
 * status transitions, and team freelancer assignment.
 */

import apiClient from './axiosClient';

export interface UserRef {
  _id: string;
  fullName: string;
  email: string;
  avatar?: string;
  phone?: string;
}

export interface BookingData {
  _id: string;
  client: UserRef | string;
  contractor: UserRef | string;
  freelancers?: (UserRef | string)[];
  eventDate: string;
  startTime?: string;
  timeSlot?: 'morning' | 'noon' | 'evening' | 'night' | null;
  timeZone?: string;
  startsAt?: string | null;
  eventEndDate?: string | null;
  /** Multi-day event: number of consecutive days (1 when missing). */
  eventDays?: number;
  eventType: string;
  location: string;
  duration: number;
  notes?: string;
  status: 'pending' | 'accepted' | 'rejected' | 'active' | 'completed' | 'cancelled';
  rejectionReason?: string;
  cancellationReason?: string;
  agreedPrice: number;
  completedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateBookingPayload {
  photographerId: string;
  eventDate: string; // YYYY-MM-DD
  startTime?: string; // HH:mm local to timeZone
  timeSlot?: 'morning' | 'noon' | 'evening' | 'night';
  timeZone?: string; // IANA, e.g. Asia/Karachi
  eventType?: string;
  location?: string;
  duration?: number;
  notes?: string;
  agreedPrice?: number;
}

/** Create a new booking request */
export const createBooking = async (payload: CreateBookingPayload): Promise<BookingData> => {
  const { data } = await apiClient.post<{ success: boolean; data: BookingData }>('/bookings', payload);
  return data.data;
};

/** Get client's bookings */
export const getClientBookings = async (): Promise<BookingData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: BookingData[] }>('/bookings/client');
  return data.data || [];
};

/** Get photographer's (contractor / freelancer) bookings */
export const getPhotographerBookings = async (): Promise<BookingData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: BookingData[] }>('/bookings/photographer');
  return data.data || [];
};

/** Get single booking details by ID */
export const getBookingById = async (id: string): Promise<BookingData> => {
  const { data } = await apiClient.get<{ success: boolean; data: BookingData }>(`/bookings/${id}`);
  return data.data;
};

/** Update booking status (accept, reject, complete, cancel) */
export const updateBookingStatus = async (
  id: string,
  status: BookingData['status']
): Promise<BookingData> => {
  const { data } = await apiClient.patch<{ success: boolean; data: BookingData }>(
    `/bookings/${id}/status`,
    { status }
  );
  return data.data;
};

/** Assign team freelancers to a booking */
export const assignFreelancers = async (
  bookingId: string,
  freelancerIds: string[]
): Promise<BookingData> => {
  const { data } = await apiClient.put<{ success: boolean; data: BookingData }>(
    `/bookings/${bookingId}/assign-freelancers`,
    { freelancerIds }
  );
  return data.data;
};
