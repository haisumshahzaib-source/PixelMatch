// ============================================================
// PixelMatch - Authentication Service (FR-1)
// Handles register, login, logout, password reset, Google OAuth.
// ============================================================

import api from "@/utils/request-service";
import {
  AUTH_REGISTER_URL,
  AUTH_LOGIN_URL,
  AUTH_LOGOUT_URL,
  AUTH_GOOGLE_URL,
  AUTH_FORGOT_PASSWORD_URL,
  AUTH_RESET_PASSWORD_URL,
  AUTH_VERIFY_EMAIL_URL,
} from "@/utils/constants/api-url.constant";

/**
 * Registers a new user (client or photographer).
 * @param {{ fullName, email, password, role }} payload
 */
export const registerUser = (payload) =>
  api.post(AUTH_REGISTER_URL, payload);

/**
 * Logs in an existing user with email and password.
 * @param {{ email, password }} credentials
 */
export const loginUser = (credentials) =>
  api.post(AUTH_LOGIN_URL, credentials);

/**
 * Logs out the current user and invalidates the session server-side.
 */
export const logoutUser = () =>
  api.post(AUTH_LOGOUT_URL);

/**
 * Initiates Google OAuth login by returning the auth URL.
 */
export const googleLogin = () =>
  api.get(AUTH_GOOGLE_URL);

/**
 * Sends a password reset email to the provided address.
 * @param {{ email }} payload
 */
export const requestPasswordReset = (payload) =>
  api.post(AUTH_FORGOT_PASSWORD_URL, payload);

/**
 * Resets the password using the token received in the email.
 * @param {{ token, newPassword }} payload
 */
export const resetPassword = (payload) =>
  api.post(AUTH_RESET_PASSWORD_URL, payload);

/**
 * Verifies the user's email address using the OTP or token.
 * @param {{ token }} payload
 */
export const verifyEmail = (payload) =>
  api.post(AUTH_VERIFY_EMAIL_URL, payload);
