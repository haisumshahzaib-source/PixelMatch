// ============================================================
// PixelMatch - Admin Protected Routes
// ============================================================

import React, { lazy, Suspense } from "react";
import { Route } from "react-router-dom";
import ProtectedRoute from "@/guards/ProtectedRoute";
import AdminLayout from "@/components/shared/layouts/AdminLayout";
import { ROLES } from "@/utils/constants/app.constant";
import * as ROUTES from "@/utils/constants/app-route.constant";

const AdminDashboardPage                   = lazy(() => import("@/pages/admin/dashboard/AdminDashboardPage"));
const UserListPage                         = lazy(() => import("@/pages/admin/user-management/UserListPage"));
const UserDetailPage                       = lazy(() => import("@/pages/admin/user-management/UserDetailPage"));
const PhotographerVerificationListPage     = lazy(() => import("@/pages/admin/photographer-verification/PhotographerVerificationListPage"));
const PhotographerVerificationDetailPage   = lazy(() => import("@/pages/admin/photographer-verification/PhotographerVerificationDetailPage"));
const AdminBookingListPage                 = lazy(() => import("@/pages/admin/booking-management/AdminBookingListPage"));
const CategoryListPage                     = lazy(() => import("@/pages/admin/category-management/CategoryListPage"));
const ComplaintListPage                    = lazy(() => import("@/pages/admin/complaint-management/ComplaintListPage"));
const ComplaintDetailPage                  = lazy(() => import("@/pages/admin/complaint-management/ComplaintDetailPage"));
const AnalyticsReportsPage                 = lazy(() => import("@/pages/admin/analytics/AnalyticsReportsPage"));

const guard = (element, title) => (
  <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
    <Suspense fallback={null}>
      <AdminLayout title={title}>{element}</AdminLayout>
    </Suspense>
  </ProtectedRoute>
);

export const adminRoutes = [
  <Route key="admin-dashboard"             path={ROUTES.ADMIN_DASHBOARD}                       element={guard(<AdminDashboardPage />, "Dashboard")} />,
  <Route key="admin-users"                 path={ROUTES.ADMIN_USERS}                           element={guard(<UserListPage />, "Users")} />,
  <Route key="admin-user-detail"           path={ROUTES.ADMIN_USER_DETAIL}                     element={guard(<UserDetailPage />, "User Detail")} />,
  <Route key="admin-verification"          path={ROUTES.ADMIN_PHOTOGRAPHER_VERIFICATION}        element={guard(<PhotographerVerificationListPage />, "Photographer Verification")} />,
  <Route key="admin-verification-detail"   path={ROUTES.ADMIN_PHOTOGRAPHER_VERIFICATION_DETAIL} element={guard(<PhotographerVerificationDetailPage />, "Verification Review")} />,
  <Route key="admin-bookings"              path={ROUTES.ADMIN_BOOKINGS}                        element={guard(<AdminBookingListPage />, "Bookings")} />,
  <Route key="admin-categories"            path={ROUTES.ADMIN_CATEGORIES}                      element={guard(<CategoryListPage />, "Categories")} />,
  <Route key="admin-complaints"            path={ROUTES.ADMIN_COMPLAINTS}                      element={guard(<ComplaintListPage />, "Complaints")} />,
  <Route key="admin-complaint-detail"      path={ROUTES.ADMIN_COMPLAINT_DETAIL}                element={guard(<ComplaintDetailPage />, "Complaint Detail")} />,
  <Route key="admin-analytics"             path={ROUTES.ADMIN_ANALYTICS}                       element={guard(<AnalyticsReportsPage />, "Analytics & Reports")} />,
];
