// ============================================================
// PixelMatch - App Routes (Root Router)
// Assembles all role-based route groups into one router.
// ============================================================

import React, { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { clientAuthRoutes }        from "./client/client-auth.routes";
import { clientRoutes }            from "./client/client.routes";
import { photographerAuthRoutes }  from "./photographer/photographer-auth.routes";
import { photographerRoutes }      from "./photographer/photographer.routes";
import { adminAuthRoutes }         from "./admin/admin-auth.routes";
import { adminRoutes }             from "./admin/admin.routes";

const NotFoundPage = lazy(() => import("@/pages/NotFoundPage"));

function AppRoutes() {
  return (
    <Routes>
      {/* ---- Client Auth (public) ---- */}
      {clientAuthRoutes}

      {/* ---- Client Protected ---- */}
      {clientRoutes}

      {/* ---- Photographer Auth (public) ---- */}
      {photographerAuthRoutes}

      {/* ---- Photographer Protected ---- */}
      {photographerRoutes}

      {/* ---- Admin Auth (public) ---- */}
      {adminAuthRoutes}

      {/* ---- Admin Protected ---- */}
      {adminRoutes}

      {/* ---- Root Redirect ---- */}
      <Route path="/" element={<Navigate to="/login" replace />} />

      {/* ---- 404 ---- */}
      <Route
        path="*"
        element={
          <Suspense fallback={null}>
            <NotFoundPage />
          </Suspense>
        }
      />
    </Routes>
  );
}

export default AppRoutes;
