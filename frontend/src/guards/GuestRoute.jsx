// ============================================================
// PixelMatch - Guest Guard
// Redirects already-authenticated users away from auth pages.
// ============================================================

import { Navigate } from "react-router-dom";
import { isAuthenticated, getStoredUserRole } from "@/utils/user.utils";
import { ROLES } from "@/utils/constants/app.constant";

/**
 * Wraps login/register pages.
 * Authenticated users are redirected to their respective dashboard.
 */
function GuestRoute({ children }) {
  if (!isAuthenticated()) return children;

  const role = getStoredUserRole();
  if (role === ROLES.ADMIN)         return <Navigate to="/admin/dashboard" replace />;
  if (role === ROLES.PHOTOGRAPHER)  return <Navigate to="/photographer/dashboard" replace />;
  return <Navigate to="/dashboard" replace />;
}

export default GuestRoute;
