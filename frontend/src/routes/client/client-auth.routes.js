// ============================================================
// PixelMatch - Client Auth Routes
// Public routes for end-user authentication.
// ============================================================

import React, { lazy, Suspense } from "react";
import { Route } from "react-router-dom";
import GuestRoute from "@/guards/GuestRoute";
import * as ROUTES from "@/utils/constants/app-route.constant";

const ClientLogin            = lazy(() => import("@/pages/client/auth/ClientLogin"));
const ClientRegister         = lazy(() => import("@/pages/client/auth/ClientRegister"));
const ClientForgotPassword   = lazy(() => import("@/pages/client/auth/ClientForgotPassword"));
const ClientResetPassword    = lazy(() => import("@/pages/client/auth/ClientResetPassword"));
const ClientVerifyEmail      = lazy(() => import("@/pages/client/auth/ClientVerifyEmail"));

export const clientAuthRoutes = [
  <Route key="client-login" path={ROUTES.CLIENT_LOGIN}
    element={<GuestRoute><Suspense fallback={null}><ClientLogin /></Suspense></GuestRoute>}
  />,
  <Route key="client-register" path={ROUTES.CLIENT_REGISTER}
    element={<GuestRoute><Suspense fallback={null}><ClientRegister /></Suspense></GuestRoute>}
  />,
  <Route key="client-forgot-password" path={ROUTES.CLIENT_FORGOT_PASSWORD}
    element={<GuestRoute><Suspense fallback={null}><ClientForgotPassword /></Suspense></GuestRoute>}
  />,
  <Route key="client-reset-password" path={ROUTES.CLIENT_RESET_PASSWORD}
    element={<Suspense fallback={null}><ClientResetPassword /></Suspense>}
  />,
  <Route key="client-verify-email" path={ROUTES.CLIENT_VERIFY_EMAIL}
    element={<Suspense fallback={null}><ClientVerifyEmail /></Suspense>}
  />,
];
