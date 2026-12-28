/**
 * PixelMatch — App Root
 *
 * Provider stack (outermost → innermost):
 *  BrowserRouter → QueryClientProvider → AuthContext → AppToastProvider
 *  → NotificationProvider → Route tree
 *
 * TanStack Query is configured with sensible defaults:
 * - staleTime: 60s (most data is short-lived in a marketplace app)
 * - retry: 1 (one retry on failure, except for 4xx errors)
 * - refetchOnWindowFocus: true
 */

import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AppRouter from '@/router';
import { AuthProvider } from '@/context/AuthContext';
import { AppToastProvider } from '@/context/AppToastContext';
import { NotificationProvider } from '@/context/NotificationContext';
import '@/styles/globals.css';

// ─── Query Client Setup ───────────────────────────────────────────────────────

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime:           60 * 1000,  // 1 minute
      retry: (failureCount, error) => {
        // Do not retry on 4xx errors (auth failures, validation errors, not-found)
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 1;
      },
      refetchOnWindowFocus: true,
    },
    mutations: {
      retry: 0,
    },
  },
});

// ─── App ─────────────────────────────────────────────────────────────────────

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AppToastProvider>
            <NotificationProvider>
              <AppRouter />
            </NotificationProvider>
          </AppToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  );
};

export default App;

