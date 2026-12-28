// ============================================================
// PixelMatch - Admin Auth Routes
// ============================================================

import React, { lazy, Suspense } from "react";
import { Route } from "react-router-dom";
import GuestRoute from "@/guards/GuestRoute";
import * as ROUTES from "@/utils/constants/app-route.constant";

const AdminLogin          = lazy(() => import("@/pages/admin/auth/AdminLogin"));
const AdminForgotPassword = lazy(() => import("@/pages/admin/auth/AdminForgotPassword"));

export const adminAuthRoutes = [
  <Route key="admin-login" path={ROUTES.ADMIN_LOGIN}
    element={<GuestRoute><Suspense fallback={null}><AdminLogin /></Suspense></GuestRoute>}
  />,
  <Route key="admin-forgot-password" path={ROUTES.ADMIN_FORGOT_PASSWORD}
    element={<GuestRoute><Suspense fallback={null}><AdminForgotPassword /></Suspense></GuestRoute>}
  />,
];
