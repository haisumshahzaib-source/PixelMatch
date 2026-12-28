/**
 * Auth & User TypeScript Interfaces
 * Aligned with Mongoose User schema in backend/models/User.js
 */

// ─── User Roles ──────────────────────────────────────────────────────────────

export type UserRole = 'client' | 'photographer' | 'admin';

// ─── User ────────────────────────────────────────────────────────────────────

export interface User {
  _id: string;
  fullName: string;
  email: string;
  username: string;
  role: UserRole;
  profileImage?: string;
  isVerified: boolean;
  isEmailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─── Auth Payloads ────────────────────────────────────────────────────────────

export interface LoginPayload {
  emailOrUsername: string;
  password: string;
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
  role?: UserRole;
  firstName?: string;
  lastName?: string;
  agreeToTerms: boolean;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  token: string;
  newPassword: string;
}

export interface VerifyEmailPayload {
  token: string;
}

export interface RefreshTokenPayload {
  refreshToken: string;
}

// ─── Auth Responses ───────────────────────────────────────────────────────────

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResponse {
  success: boolean;
  message: string;
  user: User;
  tokens: AuthTokens;
}

export interface RegisterResponse {
  success: boolean;
  message: string;
  user: Pick<User, '_id' | 'email' | 'role'>;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  errors?: Record<string, string[]>;
}
