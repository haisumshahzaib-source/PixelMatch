// PixelMatch - AdminLayout Component
import React from "react";
import { useNavigate } from "react-router-dom";
import AdminSidebar from "./AdminSidebar";
import { useAuthContext } from "@/context/AuthContext";
import { getStoredUser } from "@/utils/user.utils";
import { STORAGE_KEYS } from "@/utils/constants/app.constant";
import * as ROUTES from "@/utils/constants/app-route.constant";

function AdminLayout({ children, title }) {
  const navigate = useNavigate();
  const { clearSession } = useAuthContext();
  const admin = getStoredUser();

  const handleLogout = () => {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
    clearSession();
    navigate(ROUTES.ADMIN_LOGIN);
  };

  return (
    <div className="flex min-h-screen bg-bg-base">
      <AdminSidebar />
      <div className="flex-1 flex flex-col">
        <header className="h-16 border-b border-border-subtle flex items-center justify-between px-6 bg-bg-surface">
          <h1 className="text-h2 text-text-primary">{title}</h1>
          <div className="flex items-center gap-4">
            <span className="text-body-sm text-text-secondary">
              {admin?.fullName || admin?.firstName || "Admin"}
            </span>
            <button
              onClick={handleLogout}
              className="text-body-sm font-medium text-danger hover:underline"
            >
              Log out
            </button>
          </div>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}

export default AdminLayout;
