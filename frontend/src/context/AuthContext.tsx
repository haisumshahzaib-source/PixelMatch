// ============================================================
// PixelMatch - Auth Context
// Provides the current user session across the entire app tree.
// ============================================================

import { createContext, useContext, useState, useEffect, ReactNode } from "react";
// @ts-ignore
import { getStoredUser, getStoredUserRole, isAuthenticated } from "@/utils/user.utils";

export interface AuthContextType {
  currentUser: any;
  userRole: string | null;
  isLoaded: boolean;
  refreshSession: () => void;
  clearSession: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [userRole, setUserRole]       = useState<string | null>(null);
  const [isLoaded, setIsLoaded]       = useState<boolean>(false);

  useEffect(() => {
    if (isAuthenticated()) {
      setCurrentUser(getStoredUser());
      setUserRole(getStoredUserRole());
    }
    setIsLoaded(true);
  }, []);

  const refreshSession = () => {
    setCurrentUser(getStoredUser());
    setUserRole(getStoredUserRole());
  };

  const clearSession = () => {
    setCurrentUser(null);
    setUserRole(null);
  };

  return (
    <AuthContext.Provider value={{ currentUser, userRole, isLoaded, refreshSession, clearSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuthContext = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuthContext must be used within AuthProvider");
  return context;
};

/**
 * useAuth — alias for feature pages that expect { user } instead of { currentUser }.
 * Maps currentUser → user so both naming conventions resolve to the same session data.
 */
export const useAuth = () => {
  const authContext = useAuthContext();
  return { user: authContext.currentUser, ...authContext };
};
