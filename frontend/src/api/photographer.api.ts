/**
 * Photographer & Profile API Client
 *
 * Typed async API calls for Photographer profiles, portfolio management,
 * packages, and availability.
 */

import apiClient from './axiosClient';

export interface PortfolioItem {
  _id?: string;
  url: string;
  publicId: string;
  caption?: string;
}

export interface PhotographerProfileData {
  _id: string;
  user: {
    _id: string;
    fullName: string;
    email: string;
    avatar?: string;
    role: string;
  };
  bio: string;
  categories: string[];
  experience: number;
  basePrice: number;
  dayRate?: number;
  priceDescription?: string;
  location: {
    city: string;
    country: string;
  };
  phone?: string;
  socialLinks?: { website?: string; instagram?: string };
  portfolio: PortfolioItem[];
  packages?: PackageItem[];
  equipment?: EquipmentItem[];
  averageRating: number;
  totalReviews: number;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  isProfileComplete?: boolean;
}

export interface PackageItem {
  _id: string;
  title: string;
  description?: string;
  price: number;
  durationHours?: number;
  deliverables?: string[];
}

export interface EquipmentItem {
  _id: string;
  name: string;
  category: string;
  brand?: string;
  notes?: string;
  specs?: string[];
  image?: { url: string | null; publicId?: string | null };
  createdAt?: string;
}

export interface CompletenessStep {
  key: 'avatar' | 'bio' | 'categories' | 'location' | 'packages' | 'equipment' | 'portfolio' | string;
  label: string;
  hint: string;
  done: boolean;
}

export interface ProfileCompleteness {
  isComplete: boolean;
  percent: number;
  completed: number;
  total: number;
  missing: string[];
  steps: CompletenessStep[];
}

export interface UpdateProfilePayload {
  bio?: string;
  categories?: string[];
  basePrice?: number;
  experience?: number;
  location?: { city: string; country: string };
  phone?: string;
  socialLinks?: { website?: string; instagram?: string };
}

/** Backend error payload when an incomplete photographer tries to message. */
export interface ProfileIncompleteError {
  success: false;
  code: 'PROFILE_INCOMPLETE';
  message: string;
  completeness: ProfileCompleteness;
}

export const isProfileIncompleteError = (data: unknown): data is ProfileIncompleteError =>
  !!data && typeof data === 'object' && (data as { code?: string }).code === 'PROFILE_INCOMPLETE';

// ─── API Functions ────────────────────────────────────────────────────────────

/** Fetch all verified photographer profiles with optional search filters */
export const getPhotographers = async (params?: {
  city?: string;
  category?: string;
  maxPrice?: number;
  search?: string;
}): Promise<PhotographerProfileData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: PhotographerProfileData[] }>(
    '/photographers/browse',
    { params }
  );
  return data.data || [];
};

/** Fetch a single photographer profile by ID */
export const getPhotographerById = async (id: string): Promise<PhotographerProfileData> => {
  const { data } = await apiClient.get<{ success: boolean; data: PhotographerProfileData }>(
    `/photographers/profile/${id}`
  );
  return data.data;
};

/** Update current photographer's profile details */
export const updatePhotographerProfile = async (
  payload: UpdateProfilePayload
): Promise<{ profile: PhotographerProfileData; completeness?: ProfileCompleteness }> => {
  const { data } = await apiClient.put<{
    success: boolean;
    data: PhotographerProfileData;
    completeness?: ProfileCompleteness;
  }>('/photographers/profile', payload);
  return { profile: data.data, completeness: data.completeness };
};

/** Signed-in photographer's setup checklist */
export const getMyCompleteness = async (): Promise<ProfileCompleteness> => {
  const { data } = await apiClient.get<{ success: boolean; data: ProfileCompleteness }>(
    '/photographers/me/completeness'
  );
  return data.data;
};

/** Photography niches (for specialty chips) */
export const getPhotoCategories = async (): Promise<string[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: string[] }>('/photographers/categories');
  return data.data || [];
};

// ─── Packages ────────────────────────────────────────────────────────────────

export interface PackageInput {
  title: string;
  price: number;
  description?: string;
  durationHours?: number;
}

type PackagesResponse = { success: boolean; data: PackageItem[]; completeness?: ProfileCompleteness };

export const createPackage = async (input: PackageInput) =>
  (await apiClient.post<PackagesResponse>('/photographers/packages', input)).data;

export const updatePackage = async (id: string, input: Partial<PackageInput>) =>
  (await apiClient.put<PackagesResponse>(`/photographers/packages/${id}`, input)).data;

export const deletePackage = async (id: string) =>
  (await apiClient.delete<PackagesResponse>(`/photographers/packages/${id}`)).data;

// ─── Equipment ───────────────────────────────────────────────────────────────

type EquipmentResponse = {
  success: boolean;
  data?: EquipmentItem;
  equipment: EquipmentItem[];
  completeness?: ProfileCompleteness;
};

export const getEquipmentCategories = async (): Promise<string[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: string[] }>(
    '/photographers/equipment-categories'
  );
  return data.data || [];
};

/** formData fields: name, category, brand, specs ("a, b"), notes, image (File), removeImage */
export const createEquipment = async (formData: FormData) =>
  (await apiClient.post<EquipmentResponse>('/photographers/equipment', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  })).data;

export const updateEquipment = async (id: string, formData: FormData) =>
  (await apiClient.put<EquipmentResponse>(`/photographers/equipment/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  })).data;

export const deleteEquipment = async (id: string) =>
  (await apiClient.delete<EquipmentResponse>(`/photographers/equipment/${id}`)).data;

/** Add a portfolio item */
export const addPortfolioItem = async (formData: FormData): Promise<PortfolioItem> => {
  const { data } = await apiClient.post<{ success: boolean; data: PortfolioItem }>(
    '/photographers/portfolio',
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } }
  );
  return data.data;
};

/** Delete a portfolio item by ID */
export const deletePortfolioItem = async (itemId: string): Promise<void> => {
  await apiClient.delete(`/photographers/portfolio/${itemId}`);
};

/** Fetch the currently authenticated photographer's own profile */
export const getMyPhotographerProfile = async (): Promise<PhotographerProfileData> => {
  const { data } = await apiClient.get<{ success: boolean; data: PhotographerProfileData }>(
    '/photographers/me'
  );
  return data.data;
};
