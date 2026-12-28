/**
 * Freelancer & Contractor Team API Client (FR-14)
 */

import apiClient from './axiosClient';
import { UserRef } from './booking.api';

export interface FreelancerInvitationData {
  _id: string;
  booking: string | { _id: string; eventType?: string; eventDate?: string };
  contractor: UserRef;
  freelancer: UserRef | string;
  message?: string;
  status: 'pending' | 'accepted' | 'rejected';
  responseMessage?: string;
  respondedAt?: string;
  createdAt?: string;
}

export interface FreelancerUser {
  _id: string;
  fullName: string;
  email: string;
  avatar?: string;
  phone?: string;
  role: string;
  photographerProfile?: {
    bio?: string;
    categories?: string[];
    basePrice?: number;
    location?: { city: string; country: string };
  };
}

/** Search available freelancers for team hiring */
export const searchFreelancers = async (): Promise<FreelancerUser[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: FreelancerUser[] }>('/freelancers/search');
  return data.data || [];
};

/** Send project invitation to a freelancer */
export const inviteFreelancer = async (payload: {
  freelancerId: string;
  bookingId: string;
  message?: string;
}): Promise<FreelancerInvitationData> => {
  const { data } = await apiClient.post<{ success: boolean; data: FreelancerInvitationData }>(
    '/freelancers/invite',
    payload
  );
  return data.data;
};

/** Get received team invitations for logged-in freelancer */
export const getFreelancerInvitations = async (): Promise<FreelancerInvitationData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: FreelancerInvitationData[] }>(
    '/freelancers/invitations'
  );
  return data.data || [];
};

/** Respond to team invitation (accept or reject) */
export const respondToInvitation = async (
  invitationId: string,
  status: 'accepted' | 'rejected',
  responseMessage?: string
): Promise<FreelancerInvitationData> => {
  const { data } = await apiClient.post<{ success: boolean; data: FreelancerInvitationData }>(
    `/freelancers/invitations/${invitationId}/respond`,
    { status, responseMessage }
  );
  return data.data;
};
