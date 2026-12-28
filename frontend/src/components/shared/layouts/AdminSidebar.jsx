// PixelMatch - AdminSidebar Component
import React from "react";
import { NavLink } from "react-router-dom";
import * as ROUTES from "@/utils/constants/app-route.constant";

const NAV_ITEMS = [
  { label: "Dashboard", to: ROUTES.ADMIN_DASHBOARD },
  { label: "Users", to: ROUTES.ADMIN_USERS },
  { label: "Photographer Verification", to: ROUTES.ADMIN_PHOTOGRAPHER_VERIFICATION },
  { label: "Bookings", to: ROUTES.ADMIN_BOOKINGS },
  { label: "Categories", to: ROUTES.ADMIN_CATEGORIES },
  { label: "Complaints", to: ROUTES.ADMIN_COMPLAINTS },
  { label: "Analytics & Reports", to: ROUTES.ADMIN_ANALYTICS },
];

function AdminSidebar() {
  return (
    <aside className="w-64 shrink-0 bg-bg-surface border-r border-border-subtle min-h-screen flex flex-col">
      <div className="px-6 py-5 border-b border-border-subtle">
        <span className="text-h3 text-text-primary font-bold">PixelMatch</span>
        <p className="text-caption text-text-muted mt-0.5">Admin Control Center</p>
      </div>
      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `block rounded-lg px-3 py-2.5 text-body-sm font-medium transition-colors ${
                isActive
                  ? "bg-accent-blue-glow text-accent-blue-light"
                  : "text-text-secondary hover:bg-bg-surface-2 hover:text-text-primary"
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}

export default AdminSidebar;
