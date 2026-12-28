// ============================================================
// PixelMatch - Photographer Auth Routes
// ============================================================

import React, { lazy, Suspense } from "react";
import { Route } from "react-router-dom";
import GuestRoute from "@/guards/GuestRoute";
import * as ROUTES from "@/utils/constants/app-route.constant";

const PhotographerLogin          = lazy(() => import("@/pages/photographer/auth/PhotographerLogin"));
const PhotographerRegister       = lazy(() => import("@/pages/photographer/auth/PhotographerRegister"));
const PhotographerForgotPassword = lazy(() => import("@/pages/photographer/auth/PhotographerForgotPassword"));
const PhotographerResetPassword  = lazy(() => import("@/pages/photographer/auth/PhotographerResetPassword"));
const PhotographerVerifyEmail    = lazy(() => import("@/pages/photographer/auth/PhotographerVerifyEmail"));

export const photographerAuthRoutes = [
  <Route key="ph-login" path={ROUTES.PHOTOGRAPHER_LOGIN}
    element={<GuestRoute><Suspense fallback={null}><PhotographerLogin /></Suspense></GuestRoute>}
  />,
  <Route key="ph-register" path={ROUTES.PHOTOGRAPHER_REGISTER}
    element={<GuestRoute><Suspense fallback={null}><PhotographerRegister /></Suspense></GuestRoute>}
  />,
  <Route key="ph-forgot-password" path={ROUTES.PHOTOGRAPHER_FORGOT_PASSWORD}
    element={<GuestRoute><Suspense fallback={null}><PhotographerForgotPassword /></Suspense></GuestRoute>}
  />,
  <Route key="ph-reset-password" path={ROUTES.PHOTOGRAPHER_RESET_PASSWORD}
    element={<Suspense fallback={null}><PhotographerResetPassword /></Suspense>}
  />,
  <Route key="ph-verify-email" path={ROUTES.PHOTOGRAPHER_VERIFY_EMAIL}
    element={<Suspense fallback={null}><PhotographerVerifyEmail /></Suspense>}
  />,
];
