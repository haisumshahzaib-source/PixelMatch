// ============================================================
// PixelMatch - Availability Calendar Service (FR-3)
// Manages photographer availability dates and schedule.
// ============================================================

import api from "@/utils/request-service";
import {
  AVAILABILITY_CALENDAR_URL,
  AVAILABILITY_DATES_URL,
  AVAILABILITY_BLOCK_DATE_URL,
  AVAILABILITY_FREELANCER_MATCH_URL,
} from "@/utils/constants/api-url.constant";

/**
 * Fetches the authenticated photographer's full availability calendar.
 */
export const getMyAvailabilityCalendar = () =>
  api.get(AVAILABILITY_CALENDAR_URL);

/**
 * Sets available dates for the photographer.
 * @param {{ dates: string[] }} payload - ISO date strings "YYYY-MM-DD"
 */
export const setAvailableDates = (payload) =>
  api.post(AVAILABILITY_DATES_URL, payload);

/**
 * Blocks (marks unavailable) specific dates.
 * @param {{ dates: string[] }} payload - ISO date strings "YYYY-MM-DD"
 */
export const blockDates = (payload) =>
  api.post(AVAILABILITY_BLOCK_DATE_URL, payload);

/**
 * Updates working hours or schedule settings.
 * @param {{ workingDays: string[], startTime: string, endTime: string }} payload
 */
export const updateWorkingSchedule = (payload) =>
  api.put(AVAILABILITY_CALENDAR_URL, payload);

/**
 * Returns available freelancers whose availability matches the given date range.
 * Used by Contractors when hiring.
 * @param {{ startDate: string, endDate: string }} params
 */
export const getAvailableFreelancersForDates = (params) =>
  api.get(AVAILABILITY_FREELANCER_MATCH_URL, { params });
