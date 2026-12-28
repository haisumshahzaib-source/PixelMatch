/**
 * PixelMatch — Admin API Service (FR-13, FR-15, FR-16)
 * Handles dashboard stats, platform analytics reports, and user moderation.
 */

import axiosClient from './axiosClient';

/** Spread into admin useQuery calls so admin screens always show live DB state. */
export const ADMIN_LIVE_QUERY = {
  refetchInterval: 5_000,
  refetchOnWindowFocus: true,
} as const;

export interface DashboardStats {
  totalUsers: number;
  totalClients: number;
  totalPhotographers: number;
  totalBookings: number;
  pendingComplaints: number;
  unverifiedPhotographers: number;
  totalRevenue: number;
}

export interface AnalyticsReport {
  users: {
    totalUsers: number;
    clientsCount: number;
    photographersCount: number;
    blockedUsersCount: number;
    newUsersLast30Days: number;
  };
  bookings: {
    totalBookings: number;
    pendingBookings: number;
    acceptedBookings: number;
    completedBookings: number;
    cancelledBookings: number;
    completionRate: number;
  };
  financials: {
    totalRevenue: number;
    escrowRevenue: number;
  };
  photographers: {
    totalPhotographers: number;
    verifiedPhotographers: number;
    averageRating: number;
    totalReviews: number;
    topPhotographers: Array<{
      _id: string;
      user?: {
        firstName?: string;
        lastName?: string;
        email?: string;
        avatar?: string;
        rating?: number;
      };
      completedJobs?: number;
      hourlyRate?: number;
    }>;
  };
  complaints: {
    totalComplaints: number;
    openComplaints: number;
    underReviewComplaints: number;
    resolvedComplaints: number;
    dismissedComplaints: number;
    byCategory: Array<{ _id: string; count: number }>;
  };
  monthlyPayments: Array<{
    _id: { year: number; month: number };
    revenue: number;
    count: number;
  }>;
}

export interface AdminUser {
  _id: string;
  firstName: string;
  lastName: string;
  fullName?: string;
  email: string;
  phone?: string | null;
  role: 'client' | 'photographer' | 'admin';
  activeRole?: 'contractor' | 'freelancer' | null;
  isBlocked?: boolean;
  isActive?: boolean;
  isSuspended?: boolean;
  suspensionReason?: string | null;
  isEmailVerified?: boolean;
  avatar?: string;
  lastLogin?: string;
  createdAt: string;
  updatedAt?: string;
  [key: string]: unknown;
}

/** Any writable User field; `password` is hashed server-side. */
export type AdminUserPatch = Partial<AdminUser> & { password?: string };

export interface PhotographerProfileSummary {
  _id: string;
  user: {
    _id: string;
    firstName?: string;
    lastName?: string;
    fullName?: string;
    email: string;
    phone?: string;
    avatar?: string;
    createdAt?: string;
  };
  bio?: string;
  categories: string[];
  location?: { city?: string; country?: string };
  basePrice?: number;
  portfolio: Array<{ _id?: string; url: string; caption?: string }>;
  packages: Array<{ _id?: string; title: string; price: number }>;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  verificationNote?: string;
  createdAt: string;
}

export const getDashboardStats = async (): Promise<DashboardStats> => {
  const res = await axiosClient.get('/admin/dashboard-stats');
  return res.data.data;
};

export const getAnalyticsReport = async (): Promise<AnalyticsReport> => {
  const res = await axiosClient.get('/admin/analytics');
  return res.data.data;
};

export const getAdminUsers = async (params?: { role?: string; isBlocked?: boolean; search?: string }): Promise<AdminUser[]> => {
  const res = await axiosClient.get('/admin/users', { params });
  return res.data.data;
};

export const getAdminUser = async (userId: string): Promise<AdminUser> => {
  const res = await axiosClient.get(`/admin/users/${userId}`);
  return res.data.data;
};

export const createAdminUser = async (payload: AdminUserPatch): Promise<AdminUser> => {
  const res = await axiosClient.post('/admin/users', payload);
  return res.data.data;
};

export const updateAdminUser = async (userId: string, payload: AdminUserPatch): Promise<AdminUser> => {
  const res = await axiosClient.patch(`/admin/users/${userId}`, payload);
  return res.data.data;
};

export const deleteAdminUser = async (userId: string): Promise<void> => {
  await axiosClient.delete(`/admin/users/${userId}`);
};

export const forceLogoutUser = async (userId: string): Promise<void> => {
  await axiosClient.post(`/admin/users/${userId}/force-logout`);
};

export const toggleUserBlock = async (userId: string): Promise<{ isBlocked: boolean; message: string }> => {
  const res = await axiosClient.patch(`/admin/users/${userId}/block`);
  return res.data;
};

export const getPhotographerProfiles = async (
  status?: 'PENDING' | 'VERIFIED' | 'REJECTED'
): Promise<PhotographerProfileSummary[]> => {
  const res = await axiosClient.get('/admin/photographers', { params: status ? { status } : {} });
  return res.data.data;
};

export const getPhotographerProfileDetail = async (
  photographerProfileId: string
): Promise<PhotographerProfileSummary> => {
  const res = await axiosClient.get(`/admin/photographers/${photographerProfileId}`);
  return res.data.data;
};

export const verifyPhotographer = async (
  photographerProfileId: string,
  payload: { status: 'VERIFIED' | 'REJECTED' | 'PENDING'; note?: string }
): Promise<{ message: string; data: PhotographerProfileSummary }> => {
  const res = await axiosClient.patch(`/admin/photographers/${photographerProfileId}/verify`, payload);
  return res.data;
};

// ── Categories Management (FR-16 / TASK-028) ─────────────────────────
export interface CategoryItem {
  _id: string;
  name: string;
  description?: string;
  icon?: string;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const getAdminCategories = async (): Promise<CategoryItem[]> => {
  const res = await axiosClient.get('/categories');
  return res.data.data;
};

export const createAdminCategory = async (payload: { name: string; description?: string; icon?: string }): Promise<CategoryItem> => {
  const res = await axiosClient.post('/categories', payload);
  return res.data.data;
};

export const updateAdminCategory = async (id: string, payload: Partial<CategoryItem>): Promise<CategoryItem> => {
  const res = await axiosClient.patch(`/categories/${id}`, payload);
  return res.data.data;
};

export const deleteAdminCategory = async (id: string): Promise<void> => {
  await axiosClient.delete(`/categories/${id}`);
};

// ── Bookings Management (FR-17 / TASK-017) ───────────────────────────
export interface AdminBookingUser {
  _id: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email: string;
  avatar?: string;
  phone?: string;
}

export interface AdminBookingItem {
  _id: string;
  client?: AdminBookingUser;
  contractor?: AdminBookingUser;
  eventType: string;
  eventDate: string;
  /** Multi-day event: number of consecutive days (1 when missing). */
  eventDays?: number;
  eventEndDate?: string | null;
  startTime?: string;
  duration?: number;
  location?: string;
  agreedPrice?: number;
  totalPrice?: number;
  status: 'pending' | 'accepted' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | 'rejected' | 'disputed';
  notes?: string;
  cancellationReason?: string;
  assignedFreelancers?: Array<{
    freelancer: AdminBookingUser;
    role: string;
    agreedRate: number;
    status: string;
  }>;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminBookingsResponse {
  bookings: AdminBookingItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

export const getAdminBookings = async (params?: {
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}): Promise<AdminBookingItem[]> => {
  const res = await axiosClient.get('/admin/bookings', { params });
  return res.data.data;
};

export const updateAdminBookingStatus = async (
  bookingId: string,
  status: string,
  note?: string
): Promise<AdminBookingItem> => {
  const res = await axiosClient.patch(`/admin/bookings/${bookingId}/status`, { status, note });
  return res.data.data;
};

export interface AdminPaymentItem {
  _id: string;
  amount: number;
  status: string;
  proofUrl?: string;
  proofUploadedAt?: string;
  notes?: string;
  rejectionReason?: string;
  payer?: { _id: string; fullName: string; email: string; avatar?: string; phone?: string };
  payee?: { _id: string; fullName: string; email: string; avatar?: string; phone?: string };
  booking?: { _id: string; eventType: string; eventDate: string; location: string; agreedPrice: number; status: string };
  createdAt: string;
  updatedAt: string;
}

export const getAdminPayments = async (params?: { status?: string; bookingId?: string }): Promise<AdminPaymentItem[]> => {
  const res = await axiosClient.get('/admin/payments', { params });
  return res.data.data;
};

export const confirmAdminPaymentProof = async (paymentId: string): Promise<AdminPaymentItem> => {
  const res = await axiosClient.patch(`/payments/${paymentId}/confirm-proof`);
  return res.data.data;
};

export const rejectAdminPaymentProof = async (paymentId: string, rejectionReason: string): Promise<AdminPaymentItem> => {
  const res = await axiosClient.patch(`/payments/${paymentId}/reject-proof`, { rejectionReason });
  return res.data.data;
};

