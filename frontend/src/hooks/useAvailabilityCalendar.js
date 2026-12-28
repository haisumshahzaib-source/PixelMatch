// ============================================================
// PixelMatch - useAvailabilityCalendar Hook (FR-3)
// ============================================================

import { useState, useEffect, useCallback } from "react";
import {
  getMyAvailabilityCalendar,
  setAvailableDates,
  blockDates,
  updateWorkingSchedule,
} from "@/services/availability-calendar.service";

export function useAvailabilityCalendar() {
  const [calendar, setCalendar]   = useState(null);
  const [loading, setLoading]     = useState(false);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState(null);
  const [success, setSuccess]     = useState(null);

  const fetchCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getMyAvailabilityCalendar();
      setCalendar(response.data);
    } catch {
      setError("Failed to load availability calendar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar]);

  const markAvailable = useCallback(async (dates) => {
    setSaving(true);
    try {
      await setAvailableDates({ dates });
      setSuccess("Dates marked as available.");
      fetchCalendar();
    } catch {
      setError("Failed to update available dates.");
    } finally {
      setSaving(false);
    }
  }, [fetchCalendar]);

  const markBlocked = useCallback(async (dates) => {
    setSaving(true);
    try {
      await blockDates({ dates });
      setSuccess("Dates blocked successfully.");
      fetchCalendar();
    } catch {
      setError("Failed to block dates.");
    } finally {
      setSaving(false);
    }
  }, [fetchCalendar]);

  const saveWorkingSchedule = useCallback(async (schedule) => {
    setSaving(true);
    try {
      await updateWorkingSchedule(schedule);
      setSuccess("Working schedule saved.");
      fetchCalendar();
    } catch {
      setError("Failed to save working schedule.");
    } finally {
      setSaving(false);
    }
  }, [fetchCalendar]);

  return {
    calendar,
    loading,
    saving,
    error,
    success,
    markAvailable,
    markBlocked,
    saveWorkingSchedule,
  };
}
