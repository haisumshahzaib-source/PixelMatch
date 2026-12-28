// ============================================================
// PixelMatch - useFreelancerHiring Hook (FR-14)
// ============================================================

import { useState, useCallback } from "react";
import {
  searchAvailableFreelancers,
  sendFreelancerInvitation,
  getReceivedInvitations,
  acceptProjectInvitation,
  rejectProjectInvitation,
  getProjectTeam,
} from "@/services/freelancer-hiring.service";

export function useFreelancerHiring() {
  const [freelancers, setFreelancers]     = useState([]);
  const [invitations, setInvitations]     = useState([]);
  const [projectTeam, setProjectTeam]     = useState([]);
  const [loading, setLoading]             = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError]                 = useState(null);
  const [success, setSuccess]             = useState(null);

  const searchFreelancers = useCallback(async (params) => {
    setLoading(true);
    setError(null);
    try {
      const response = await searchAvailableFreelancers(params);
      setFreelancers(response.data.freelancers || []);
    } catch {
      setError("Failed to search freelancers.");
    } finally {
      setLoading(false);
    }
  }, []);

  const sendInvitation = useCallback(async (payload) => {
    setActionLoading(true);
    try {
      await sendFreelancerInvitation(payload);
      setSuccess("Invitation sent successfully.");
      return { success: true };
    } catch (err) {
      setError(err.response?.data?.message || "Failed to send invitation.");
      return { success: false };
    } finally {
      setActionLoading(false);
    }
  }, []);

  const fetchReceivedInvitations = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getReceivedInvitations();
      setInvitations(response.data.invitations || []);
    } catch {
      setError("Failed to load invitations.");
    } finally {
      setLoading(false);
    }
  }, []);

  const acceptInvitation = useCallback(async (invitationId) => {
    setActionLoading(true);
    try {
      await acceptProjectInvitation(invitationId);
      setSuccess("Invitation accepted.");
      fetchReceivedInvitations();
    } catch {
      setError("Failed to accept invitation.");
    } finally {
      setActionLoading(false);
    }
  }, [fetchReceivedInvitations]);

  const rejectInvitation = useCallback(async (invitationId, payload) => {
    setActionLoading(true);
    try {
      await rejectProjectInvitation(invitationId, payload);
      setSuccess("Invitation declined.");
      fetchReceivedInvitations();
    } catch {
      setError("Failed to reject invitation.");
    } finally {
      setActionLoading(false);
    }
  }, [fetchReceivedInvitations]);

  const fetchProjectTeam = useCallback(async (bookingId) => {
    setLoading(true);
    try {
      const response = await getProjectTeam(bookingId);
      setProjectTeam(response.data.team || []);
    } catch {
      setError("Failed to load project team.");
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    freelancers,
    invitations,
    projectTeam,
    loading,
    actionLoading,
    error,
    success,
    searchFreelancers,
    sendInvitation,
    fetchReceivedInvitations,
    acceptInvitation,
    rejectInvitation,
    fetchProjectTeam,
  };
}
