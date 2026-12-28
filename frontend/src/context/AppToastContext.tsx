// ============================================================
// PixelMatch - Toast Context
// Provides a global toast notification system.
// ============================================================

import { createContext, useContext, useState, useCallback, ReactNode } from "react";

export interface Toast {
  id: string;
  message: string;
  type: "success" | "error" | "info" | "warning";
}

export interface AppToastContextType {
  toasts: Toast[];
  showToast: (message: string, type?: "success" | "error" | "info" | "warning") => void;
  showSuccessToast: (message: string) => void;
  showErrorToast: (message: string) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<AppToastContextType | null>(null);

export function AppToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: "success" | "error" | "info" | "warning" = "info") => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showSuccessToast = useCallback((message: string) => showToast(message, "success"), [showToast]);
  const showErrorToast   = useCallback((message: string) => showToast(message, "error"), [showToast]);

  return (
    <ToastContext.Provider value={{ toasts, showToast, showSuccessToast, showErrorToast, dismissToast }}>
      {children}
    </ToastContext.Provider>
  );
}

export const useToastContext = (): AppToastContextType => {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToastContext must be used within AppToastProvider");
  return context;
};

// Aliases used by different parts of the codebase
export const useToast    = useToastContext;
export const useAppToast = useToastContext;
