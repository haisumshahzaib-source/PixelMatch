/**
 * PixelMatch — Complaint API Service (FR-15)
 * Handles client/photographer complaint submission and admin resolution.
 */

import axiosClient from './axiosClient';

export interface ComplaintUser {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatar?: string;
  role?: string;
  isBlocked?: boolean;
}

export interface ComplaintBooking {
  _id: string;
  title: string;
  eventDate?: string;
  status?: string;
  totalAmount?: number;
}

export interface Complaint {
  _id: string;
  ticketId: string;
  reporter?: ComplaintUser;
  submittedBy?: ComplaintUser;
  targetUser?: ComplaintUser;
  target?: ComplaintUser;
  booking?: ComplaintBooking;
  category: 'SERVICE_QUALITY' | 'INAPPROPRIATE_BEHAVIOR' | 'PAYMENT_ISSUE' | 'NO_SHOW' | 'COMMUNICATION' | 'OTHER';
  subject: string;
  reason?: string;
  description: string;
  status: 'open' | 'under_review' | 'pending' | 'resolved' | 'dismissed';
  adminNotes?: string;
  resolutionNotes?: string;
  resolution?: string;
  adminActionTaken?: 'NONE' | 'ACCOUNT_WARNED' | 'ACCOUNT_BLOCKED' | 'OTHER';
  resolvedBy?: { _id: string; firstName: string; lastName: string };
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitComplaintPayload {
  targetUser?: string;
  booking?: string;
  category: string;
  subject: string;
  description: string;
}

export interface ResolveComplaintPayload {
  status: string;
  resolutionNotes?: string;
  adminNotes?: string;
  adminActionTaken?: string;
}

export const submitComplaint = async (payload: SubmitComplaintPayload): Promise<Complaint> => {
  const res = await axiosClient.post('/complaints', payload);
  return res.data.data;
};

export const getUserComplaints = async (): Promise<Complaint[]> => {
  const res = await axiosClient.get('/complaints/user');
  return res.data.data;
};

export const getAdminComplaints = async (status?: string): Promise<Complaint[]> => {
  const params = status && status !== 'ALL' ? { status } : {};
  const res = await axiosClient.get('/complaints/admin/all', { params });
  return res.data.data;
};

export const resolveAdminComplaint = async (
  id: string,
  payload: ResolveComplaintPayload
): Promise<Complaint> => {
  const res = await axiosClient.patch(`/complaints/admin/${id}/resolve`, payload);
  return res.data.data;
};
