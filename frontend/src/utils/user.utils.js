// ============================================================
// PixelMatch - User Utilities
// Pure functions for working with user session data.
// ============================================================

import { STORAGE_KEYS, ROLES } from "./constants/app.constant";

/**
 * Retrieves the current user profile from localStorage.
 * Returns null if no user is stored.
 */
export const getStoredUser = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER_PROFILE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/**
 * Returns the stored user role string or null.
 */
export const getStoredUserRole = () =>
  localStorage.getItem(STORAGE_KEYS.USER_ROLE) || null;

/**
 * Returns true if the current user is an Admin.
 */
export const isAdmin = () =>
  getStoredUserRole() === ROLES.ADMIN;

/**
 * Returns true if the current user is a Photographer.
 */
export const isPhotographer = () =>
  getStoredUserRole() === ROLES.PHOTOGRAPHER;

/**
 * Returns true if the current user is an End User (client).
 */
export const isClient = () =>
  getStoredUserRole() === ROLES.CLIENT;

/**
 * Returns true if a valid access token exists in localStorage.
 */
export const isAuthenticated = () =>
  Boolean(localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN));

/**
 * Persists user profile, role, and tokens to localStorage after login.
 */
export const persistUserSession = ({ user, role, accessToken, refreshToken }) => {
  localStorage.setItem(STORAGE_KEYS.USER_PROFILE,  JSON.stringify(user));
  localStorage.setItem(STORAGE_KEYS.USER_ROLE,      role);
  localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN,   accessToken);
  localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN,  refreshToken);
};

/**
 * Clears all user session data from localStorage.
 */
export const clearUserSession = () => {
  Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
};

/**
 * Returns a display name for the current user.
 * Falls back to "User" if no profile is found.
 */
export const getDisplayName = (user) => {
  const u = user || getStoredUser();
  if (!u) return "User";
  if (u.firstName && u.lastName) return `${u.firstName} ${u.lastName}`;
  if (u.firstName) return u.firstName;
  return u.fullName || u.name || u.email || "User";
};

/**
 * Returns the avatar URL for the current user, or null if not set.
 */
export const getAvatarUrl = (user) => {
  const u = user || getStoredUser();
  return u?.avatar || u?.profileImage || null;
};
