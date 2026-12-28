// ============================================================
// PixelMatch - Client Protected Routes
// All authenticated end-user routes.
// ============================================================

import React, { lazy, Suspense } from "react";
import { Route } from "react-router-dom";
import ProtectedRoute from "@/guards/ProtectedRoute";
import { ROLES } from "@/utils/constants/app.constant";
import * as ROUTES from "@/utils/constants/app-route.constant";

const ClientLayout            = lazy(() => import("@/components/shared/layouts/ClientLayout"));
const ClientDashboard         = lazy(() => import("@/pages/client/dashboard/ClientDashboard"));
const PhotographerSearchPage  = lazy(() => import("@/pages/client/photographer-search/PhotographerSearchPage"));
const PhotographerProfileView = lazy(() => import("@/pages/client/photographer-search/PhotographerProfileView"));
const BookingRequestPage      = lazy(() => import("@/pages/client/booking/BookingRequestPage"));
const BookingHistoryPage      = lazy(() => import("@/pages/client/booking/BookingHistoryPage"));
const BookingDetailPage       = lazy(() => import("@/pages/client/booking/BookingDetailPage"));
const MoodBoardPage           = lazy(() => import("@/pages/client/mood-board/MoodBoardPage"));
const ClientMessagesPage      = lazy(() => import("@/pages/client/messages/ClientMessagesPage"));
const PrintStorePage          = lazy(() => import("@/pages/client/print-store/PrintStorePage"));
const PrintItemDetailPage     = lazy(() => import("@/pages/client/print-store/PrintItemDetailPage"));
const SubmitReviewPage        = lazy(() => import("@/pages/client/reviews/SubmitReviewPage"));
const SubmitTestimonialPage   = lazy(() => import("@/pages/client/testimonials/SubmitTestimonialPage"));
const PaymentTrackingPage     = lazy(() => import("@/pages/client/payment/ClientPaymentTrackingPage"));
const NotificationsPage       = lazy(() => import("@/pages/client/notifications/ClientNotificationsPage"));
const ClientProfilePage       = lazy(() => import("@/pages/client/profile/ClientProfilePage"));
const EditClientProfilePage   = lazy(() => import("@/pages/client/profile/EditClientProfilePage"));
const SubmitComplaintPage     = lazy(() => import("@/pages/client/complaints/SubmitComplaintPage"));

const guard = (element) => (
  <ProtectedRoute allowedRoles={[ROLES.CLIENT]}>
    <Suspense fallback={null}>{element}</Suspense>
  </ProtectedRoute>
);

export const clientRoutes = [
  <Route key="client-dashboard"            path={ROUTES.CLIENT_DASHBOARD}            element={guard(<ClientDashboard />)} />,
  <Route key="photographer-search"         path={ROUTES.CLIENT_PHOTOGRAPHER_SEARCH}  element={guard(<PhotographerSearchPage />)} />,
  <Route key="photographer-profile"        path={ROUTES.CLIENT_PHOTOGRAPHER_PROFILE} element={guard(<PhotographerProfileView />)} />,
  <Route key="booking-request"             path={ROUTES.CLIENT_BOOKING_REQUEST}      element={guard(<BookingRequestPage />)} />,
  <Route key="booking-history"             path={ROUTES.CLIENT_BOOKING_HISTORY}      element={guard(<BookingHistoryPage />)} />,
  <Route key="booking-detail"              path={ROUTES.CLIENT_BOOKING_DETAIL}       element={guard(<BookingDetailPage />)} />,
  <Route key="mood-board"                  path={ROUTES.CLIENT_MOOD_BOARD}           element={guard(<MoodBoardPage />)} />,
  <Route key="client-messages"             path={ROUTES.CLIENT_MESSAGES}             element={guard(<ClientMessagesPage />)} />,
  <Route key="print-store"                 path={ROUTES.CLIENT_PRINT_STORE}          element={guard(<PrintStorePage />)} />,
  <Route key="print-item-detail"           path={ROUTES.CLIENT_PRINT_ITEM_DETAIL}    element={guard(<PrintItemDetailPage />)} />,
  <Route key="submit-review"               path={ROUTES.CLIENT_SUBMIT_REVIEW}        element={guard(<SubmitReviewPage />)} />,
  <Route key="submit-testimonial"          path={ROUTES.CLIENT_SUBMIT_TESTIMONIAL}   element={guard(<SubmitTestimonialPage />)} />,
  <Route key="client-payment"              path={ROUTES.CLIENT_PAYMENT_TRACKING}     element={guard(<PaymentTrackingPage />)} />,
  <Route key="client-notifications"        path={ROUTES.CLIENT_NOTIFICATIONS}        element={guard(<NotificationsPage />)} />,
  <Route key="client-profile"              path={ROUTES.CLIENT_PROFILE}              element={guard(<ClientProfilePage />)} />,
  <Route key="edit-client-profile"         path={ROUTES.CLIENT_EDIT_PROFILE}         element={guard(<EditClientProfilePage />)} />,
  <Route key="client-complaint"            path={ROUTES.CLIENT_SUBMIT_COMPLAINT}     element={guard(<SubmitComplaintPage />)} />,
];
