/**
 * Auth API Functions
 *
 * All authentication HTTP calls live here.
 * Consumed by React Query hooks via useMutation / useQuery.
 * No component logic — pure async functions returning typed data.
 */

import apiClient, { STORAGE_KEYS } from './axiosClient';
import type {
  LoginPayload,
  LoginResponse,
  RegisterPayload,
  RegisterResponse,
  ForgotPasswordPayload,
  ResetPasswordPayload,
  VerifyEmailPayload,
  ApiSuccessResponse,
} from '@/types/auth.types';

// ─── Login ────────────────────────────────────────────────────────────────────

export const login = async (payload: LoginPayload): Promise<LoginResponse> => {
  const { data } = await apiClient.post<any>('/auth/login', payload);
  const accessToken = data.tokens?.accessToken || data.token;
  if (!accessToken) {
    throw new Error('Authentication response did not include an access token.');
  }
  const refreshToken = data.tokens?.refreshToken || accessToken;
  const user = data.data?.user || data.user;

  // Persist tokens, user profile, and role on successful login
  localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN,  accessToken);
  localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);
  if (user) {
    localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
    localStorage.setItem(STORAGE_KEYS.USER_ROLE,    user.role || 'client');
  }

  return {
    success: true,
    message: data.message || 'Login successful',
    user,
    tokens: { accessToken, refreshToken },
  };
};

// ─── Register ─────────────────────────────────────────────────────────────────

export const register = async (payload: RegisterPayload): Promise<RegisterResponse> => {
  const { data } = await apiClient.post<RegisterResponse>('/auth/register', payload);
  return data;
};

// ─── Logout ───────────────────────────────────────────────────────────────────

export const logout = async (): Promise<void> => {
  try {
    await apiClient.post('/auth/logout');
  } finally {
    // Always clear local session even if request fails
    localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
  }
};

// ─── Forgot Password ──────────────────────────────────────────────────────────

export const forgotPassword = async (
  payload: ForgotPasswordPayload,
): Promise<ApiSuccessResponse> => {
  const { data } = await apiClient.post<ApiSuccessResponse>(
    '/auth/forgot-password',
    payload,
  );
  return data;
};

// ─── Reset Password ───────────────────────────────────────────────────────────

export const resetPassword = async (
  payload: ResetPasswordPayload,
): Promise<ApiSuccessResponse> => {
  const { data } = await apiClient.post<ApiSuccessResponse>(
    '/auth/reset-password',
    payload,
  );
  return data;
};

// ─── Verify Email OTP ─────────────────────────────────────────────────────────

export const verifyEmail = async (
  payload: VerifyEmailPayload,
): Promise<ApiSuccessResponse> => {
  const { data } = await apiClient.post<ApiSuccessResponse>(
    '/auth/verify-email',
    payload,
  );
  return data;
};

// ─── Google OAuth (redirect-based — URL only) ─────────────────────────────────

export const getGoogleAuthUrl = (): string => {
  const base = import.meta.env.VITE_API_BASE_URL as string;
  return `${base}/auth/google`;
};
