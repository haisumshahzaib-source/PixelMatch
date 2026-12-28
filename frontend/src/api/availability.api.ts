/**
 * Availability Calendar API Client (FR-3)
 *
 * Typed async API calls for Photographer availability calendar,
 * date status toggles (available, blocked, booked), and working schedule configuration.
 */

import apiClient from './axiosClient';

export interface DateEntry {
  date: string; // ISO date string
  status: 'available' | 'blocked' | 'booked';
}

export interface WorkingHours {
  startTime: string; // "HH:MM"
  endTime: string;   // "HH:MM"
}

export interface AvailabilityCalendarData {
  _id?: string;
  photographer: string;
  dates: DateEntry[];
  workingDays: string[];
  workingHours: WorkingHours;
}

export interface SetSlotPayload {
  date: string;
  status: 'available' | 'blocked' | 'booked' | 'reset';
}

export interface UpdateConfigPayload {
  workingDays?: string[];
  workingHours?: WorkingHours;
}

/** Fetch photographer availability calendar */
export const getAvailability = async (photographerId: string): Promise<AvailabilityCalendarData> => {
  const { data } = await apiClient.get<{ success: boolean; data: AvailabilityCalendarData }>(
    `/photographers/availability/${photographerId}`
  );
  return data.data;
};

/** Set or update a specific date slot status */
export const setAvailabilitySlot = async (payload: SetSlotPayload): Promise<AvailabilityCalendarData> => {
  const { data } = await apiClient.post<{ success: boolean; data: AvailabilityCalendarData }>(
    '/photographers/availability',
    payload
  );
  return data.data;
};

/** Update weekly working days and working hours */
export const updateWorkingConfig = async (payload: UpdateConfigPayload): Promise<AvailabilityCalendarData> => {
  const { data } = await apiClient.put<{ success: boolean; data: AvailabilityCalendarData }>(
    '/photographers/availability/config',
    payload
  );
  return data.data;
};
