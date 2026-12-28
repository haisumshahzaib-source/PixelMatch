// ============================================================
// PixelMatch - useAuth Hook (FR-1)
// Encapsulates login, register, logout, and session logic.
// ============================================================

import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  loginUser,
  registerUser,
  logoutUser,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from "@/services/auth.service";
import { persistUserSession, clearUserSession } from "@/utils/user.utils";
import {
  CLIENT_DASHBOARD,
  PHOTOGRAPHER_DASHBOARD,
  ADMIN_DASHBOARD,
  CLIENT_LOGIN,
} from "@/utils/constants/app-route.constant";
import { ROLES } from "@/utils/constants/app.constant";

export function useAuth() {
  const navigate = useNavigate();
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState(null);

  const handleLogin = useCallback(async (credentials) => {
    setLoading(true);
    setError(null);
    try {
      const response = await loginUser(credentials);
      const { user, role, accessToken, refreshToken } = response.data;
      persistUserSession({ user, role, accessToken, refreshToken });

      if (role === ROLES.ADMIN)         navigate(ADMIN_DASHBOARD);
      else if (role === ROLES.PHOTOGRAPHER) navigate(PHOTOGRAPHER_DASHBOARD);
      else                              navigate(CLIENT_DASHBOARD);
    } catch (err) {
      setError(err.response?.data?.message || "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  const handleRegister = useCallback(async (payload) => {
    setLoading(true);
    setError(null);
    try {
      await registerUser(payload);
      // Redirect to verify email after successful registration
      return { success: true };
    } catch (err) {
      setError(err.response?.data?.message || "Registration failed.");
      return { success: false };
    } finally {
      setLoading(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await logoutUser();
    } catch {
      // Silent fail — clear session regardless
    } finally {
      clearUserSession();
      navigate(CLIENT_LOGIN);
    }
  }, [navigate]);

  const handleForgotPassword = useCallback(async (email) => {
    setLoading(true);
    setError(null);
    try {
      await requestPasswordReset({ email });
      return { success: true };
    } catch (err) {
      setError(err.response?.data?.message || "Failed to send reset email.");
      return { success: false };
    } finally {
      setLoading(false);
    }
  }, []);

  const handleResetPassword = useCallback(async (payload) => {
    setLoading(true);
    setError(null);
    try {
      await resetPassword(payload);
      return { success: true };
    } catch (err) {
      setError(err.response?.data?.message || "Password reset failed.");
      return { success: false };
    } finally {
      setLoading(false);
    }
  }, []);

  const handleVerifyEmail = useCallback(async (token) => {
    setLoading(true);
    setError(null);
    try {
      await verifyEmail({ token });
      return { success: true };
    } catch (err) {
      setError(err.response?.data?.message || "Email verification failed.");
      return { success: false };
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    loading,
    error,
    handleLogin,
    handleRegister,
    handleLogout,
    handleForgotPassword,
    handleResetPassword,
    handleVerifyEmail,
  };
}
