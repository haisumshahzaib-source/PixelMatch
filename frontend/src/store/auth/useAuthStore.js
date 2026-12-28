// ============================================================
// PixelMatch - Auth Store (Zustand)
// Global state for the authenticated user session.
// ============================================================

import { create } from "zustand";
import { getStoredUser, getStoredUserRole, isAuthenticated, persistUserSession, clearUserSession } from "@/utils/user.utils";

const useAuthStore = create((set) => ({
  currentUser: getStoredUser(),
  userRole:    getStoredUserRole(),
  isLoggedIn:  isAuthenticated(),

  setSession: ({ user, role, accessToken, refreshToken }) => {
    persistUserSession({ user, role, accessToken, refreshToken });
    set({ currentUser: user, userRole: role, isLoggedIn: true });
  },

  clearSession: () => {
    clearUserSession();
    set({ currentUser: null, userRole: null, isLoggedIn: false });
  },

  refreshUser: () => {
    set({
      currentUser: getStoredUser(),
      userRole:    getStoredUserRole(),
      isLoggedIn:  isAuthenticated(),
    });
  },
}));

export default useAuthStore;
