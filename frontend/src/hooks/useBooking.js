// ============================================================
// PixelMatch - useBooking Hook (FR-5)
// Manages booking request creation, list, and status updates.
// ============================================================

import { useState, useEffect, useCallback } from "react";
import {
  createBookingRequest,
  getClientBookings,
  getPhotographerBookings,
  getBookingDetail,
  acceptBookingRequest,
  rejectBookingRequest,
  completeBooking,
  cancelBooking,
} from "@/services/booking.service";

export function useBooking({ role = "client", bookingId = null } = {}) {
  const [bookings, setBookings]   = useState([]);
  const [booking, setBooking]     = useState(null);
  const [loading, setLoading]     = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError]         = useState(null);
  const [success, setSuccess]     = useState(null);

  const fetchBookings = useCallback(async (params = {}) => {
    setLoading(true);
    setError(null);
    try {
      const response = role === "photographer"
        ? await getPhotographerBookings(params)
        : await getClientBookings(params);
      setBookings(response.data.bookings || []);
    } catch (err) {
      setError("Failed to load bookings.");
    } finally {
      setLoading(false);
    }
  }, [role]);

  const fetchBookingDetail = useCallback(async (id) => {
    setLoading(true);
    setError(null);
    try {
      const response = await getBookingDetail(id);
      setBooking(response.data);
    } catch (err) {
      setError("Failed to load booking details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (bookingId) {
      fetchBookingDetail(bookingId);
    }
  }, [bookingId, fetchBookingDetail]);

  const submitBookingRequest = useCallback(async (payload) => {
    setActionLoading(true);
    setError(null);
    try {
      const response = await createBookingRequest(payload);
      setSuccess("Booking request sent successfully.");
      return { success: true, data: response.data };
    } catch (err) {
      setError(err.response?.data?.message || "Failed to submit booking request.");
      return { success: false };
    } finally {
      setActionLoading(false);
    }
  }, []);

  const handleAccept = useCallback(async (id) => {
    setActionLoading(true);
    try {
      await acceptBookingRequest(id);
      setSuccess("Booking accepted.");
      fetchBookingDetail(id);
    } catch {
      setError("Failed to accept booking.");
    } finally {
      setActionLoading(false);
    }
  }, [fetchBookingDetail]);

  const handleReject = useCallback(async (id, payload) => {
    setActionLoading(true);
    try {
      await rejectBookingRequest(id, payload);
      setSuccess("Booking rejected.");
      fetchBookingDetail(id);
    } catch {
      setError("Failed to reject booking.");
    } finally {
      setActionLoading(false);
    }
  }, [fetchBookingDetail]);

  const handleComplete = useCallback(async (id) => {
    setActionLoading(true);
    try {
      await completeBooking(id);
      setSuccess("Booking marked as completed.");
      fetchBookingDetail(id);
    } catch {
      setError("Failed to mark booking as completed.");
    } finally {
      setActionLoading(false);
    }
  }, [fetchBookingDetail]);

  const handleCancel = useCallback(async (id, payload) => {
    setActionLoading(true);
    try {
      await cancelBooking(id, payload);
      setSuccess("Booking cancelled.");
      fetchBookingDetail(id);
    } catch {
      setError("Failed to cancel booking.");
    } finally {
      setActionLoading(false);
    }
  }, [fetchBookingDetail]);

  return {
    bookings,
    booking,
    loading,
    actionLoading,
    error,
    success,
    fetchBookings,
    submitBookingRequest,
    handleAccept,
    handleReject,
    handleComplete,
    handleCancel,
  };
}
