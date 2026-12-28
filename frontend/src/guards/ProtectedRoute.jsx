// ============================================================
// PixelMatch - Auth Guard (Route Loader)
// Blocks unauthenticated access to protected routes.
// Also enforces role-based access.
// ============================================================

import { Navigate } from "react-router-dom";
import { isAuthenticated, getStoredUserRole } from "@/utils/user.utils";
import { CLIENT_LOGIN, PHOTOGRAPHER_LOGIN, ADMIN_LOGIN } from "@/utils/constants/app-route.constant";
import { ROLES } from "@/utils/constants/app.constant";

/**
 * Protects a route by checking authentication and optionally role.
 *
 * @param {{ children: React.ReactNode, allowedRoles?: string[] }} props
 */
function ProtectedRoute({ children, allowedRoles = [] }) {
  if (!isAuthenticated()) {
    const role = getStoredUserRole();
    if (role === ROLES.ADMIN)         return <Navigate to={ADMIN_LOGIN} replace />;
    if (role === ROLES.PHOTOGRAPHER)  return <Navigate to={PHOTOGRAPHER_LOGIN} replace />;
    return <Navigate to={CLIENT_LOGIN} replace />;
  }

  if (allowedRoles.length > 0) {
    const userRole = getStoredUserRole();
    if (!allowedRoles.includes(userRole)) {
      // Redirect to appropriate dashboard based on role
      if (userRole === ROLES.ADMIN)         return <Navigate to="/admin/dashboard" replace />;
      if (userRole === ROLES.PHOTOGRAPHER)  return <Navigate to="/photographer/dashboard" replace />;
      return <Navigate to="/dashboard" replace />;
    }
  }

  return children;
}

export default ProtectedRoute;
