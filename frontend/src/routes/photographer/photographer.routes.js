// ============================================================
// PixelMatch - Photographer Protected Routes
// ============================================================

import React, { lazy, Suspense } from "react";
import { Route } from "react-router-dom";
import ProtectedRoute from "@/guards/ProtectedRoute";
import { ROLES } from "@/utils/constants/app.constant";
import * as ROUTES from "@/utils/constants/app-route.constant";

const PhotographerDashboard       = lazy(() => import("@/pages/photographer/dashboard/PhotographerDashboard"));
const PhotographerProfilePage     = lazy(() => import("@/pages/photographer/profile/PhotographerProfilePage"));
const EditPhotographerProfilePage = lazy(() => import("@/pages/photographer/profile/EditPhotographerProfilePage"));
const PortfolioManagementPage     = lazy(() => import("@/pages/photographer/profile/PortfolioManagementPage"));
const AvailabilityCalendarPage    = lazy(() => import("@/pages/photographer/availability/AvailabilityCalendarPage"));
const BookingRequestsPage         = lazy(() => import("@/pages/photographer/booking/BookingRequestsPage"));
const ActiveBookingsPage          = lazy(() => import("@/pages/photographer/booking/ActiveBookingsPage"));
const PhotographerBookingDetail   = lazy(() => import("@/pages/photographer/booking/PhotographerBookingDetailPage"));
const FreelancerSearchPage        = lazy(() => import("@/pages/photographer/freelancer-hiring/FreelancerSearchPage"));
const FreelancerInvitationsPage   = lazy(() => import("@/pages/photographer/freelancer-hiring/FreelancerInvitationsPage"));
const ProjectTeamPage             = lazy(() => import("@/pages/photographer/freelancer-hiring/ProjectTeamPage"));
const ProjectMoodBoardPage        = lazy(() => import("@/pages/photographer/mood-board/ProjectMoodBoardPage"));
const PhotographerMessagesPage    = lazy(() => import("@/pages/photographer/messages/PhotographerMessagesPage"));
const PrintStoreManagementPage    = lazy(() => import("@/pages/photographer/print-store/PrintStoreManagementPage"));
const AddPrintItemPage            = lazy(() => import("@/pages/photographer/print-store/AddPrintItemPage"));
const EditPrintItemPage           = lazy(() => import("@/pages/photographer/print-store/EditPrintItemPage"));
const ReceivedReviewsPage         = lazy(() => import("@/pages/photographer/reviews/ReceivedReviewsPage"));
const PhotographerPaymentPage     = lazy(() => import("@/pages/photographer/payment/PhotographerPaymentTrackingPage"));
const PhotographerNotificationsPage = lazy(() => import("@/pages/photographer/notifications/PhotographerNotificationsPage"));
const PhotographerComplaintPage   = lazy(() => import("@/pages/photographer/complaints/PhotographerSubmitComplaintPage"));

const guard = (element) => (
  <ProtectedRoute allowedRoles={[ROLES.PHOTOGRAPHER]}>
    <Suspense fallback={null}>{element}</Suspense>
  </ProtectedRoute>
);

export const photographerRoutes = [
  <Route key="ph-dashboard"          path={ROUTES.PHOTOGRAPHER_DASHBOARD}         element={guard(<PhotographerDashboard />)} />,
  <Route key="ph-profile"            path={ROUTES.PHOTOGRAPHER_PROFILE}           element={guard(<PhotographerProfilePage />)} />,
  <Route key="ph-edit-profile"       path={ROUTES.PHOTOGRAPHER_EDIT_PROFILE}      element={guard(<EditPhotographerProfilePage />)} />,
  <Route key="ph-portfolio"          path={ROUTES.PHOTOGRAPHER_PORTFOLIO}         element={guard(<PortfolioManagementPage />)} />,
  <Route key="ph-availability"       path={ROUTES.PHOTOGRAPHER_AVAILABILITY}      element={guard(<AvailabilityCalendarPage />)} />,
  <Route key="ph-booking-requests"   path={ROUTES.PHOTOGRAPHER_BOOKING_REQUESTS}  element={guard(<BookingRequestsPage />)} />,
  <Route key="ph-active-bookings"    path={ROUTES.PHOTOGRAPHER_ACTIVE_BOOKINGS}   element={guard(<ActiveBookingsPage />)} />,
  <Route key="ph-booking-detail"     path={ROUTES.PHOTOGRAPHER_BOOKING_DETAIL}    element={guard(<PhotographerBookingDetail />)} />,
  <Route key="ph-freelancer-search"  path={ROUTES.PHOTOGRAPHER_FREELANCER_SEARCH} element={guard(<FreelancerSearchPage />)} />,
  <Route key="ph-invitations"        path={ROUTES.PHOTOGRAPHER_FREELANCER_INVITES}element={guard(<FreelancerInvitationsPage />)} />,
  <Route key="ph-team"               path={ROUTES.PHOTOGRAPHER_PROJECT_TEAM}      element={guard(<ProjectTeamPage />)} />,
  <Route key="ph-mood-board"         path={ROUTES.PHOTOGRAPHER_MOOD_BOARD}        element={guard(<ProjectMoodBoardPage />)} />,
  <Route key="ph-messages"           path={ROUTES.PHOTOGRAPHER_MESSAGES}          element={guard(<PhotographerMessagesPage />)} />,
  <Route key="ph-print-store"        path={ROUTES.PHOTOGRAPHER_PRINT_STORE}       element={guard(<PrintStoreManagementPage />)} />,
  <Route key="ph-print-add"          path={ROUTES.PHOTOGRAPHER_PRINT_STORE_ADD}   element={guard(<AddPrintItemPage />)} />,
  <Route key="ph-print-edit"         path={ROUTES.PHOTOGRAPHER_PRINT_STORE_EDIT}  element={guard(<EditPrintItemPage />)} />,
  <Route key="ph-reviews"            path={ROUTES.PHOTOGRAPHER_REVIEWS}           element={guard(<ReceivedReviewsPage />)} />,
  <Route key="ph-payment"            path={ROUTES.PHOTOGRAPHER_PAYMENT_TRACKING}  element={guard(<PhotographerPaymentPage />)} />,
  <Route key="ph-notifications"      path={ROUTES.PHOTOGRAPHER_NOTIFICATIONS}     element={guard(<PhotographerNotificationsPage />)} />,
  <Route key="ph-complaint"          path={ROUTES.PHOTOGRAPHER_SUBMIT_COMPLAINT}  element={guard(<PhotographerComplaintPage />)} />,
];
