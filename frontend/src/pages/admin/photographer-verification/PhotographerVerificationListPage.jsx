// PixelMatch - PhotographerVerificationListPage (FR-13)
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { getPhotographerProfiles } from "@/services/admin.service";
import { useAppToast } from "@/context/AppToastContext";
import * as ROUTES from "@/utils/constants/app-route.constant";

const TABS = [
  { key: "PENDING", label: "Pending Review" },
  { key: "VERIFIED", label: "Approved" },
  { key: "REJECTED", label: "Rejected" },
];

const STATUS_STYLES = {
  PENDING: "bg-warning/15 text-warning",
  VERIFIED: "bg-success/15 text-success",
  REJECTED: "bg-danger/15 text-danger",
};

function PhotographerVerificationListPage() {
  const navigate = useNavigate();
  const { showErrorToast } = useAppToast();
  const [status, setStatus] = useState("PENDING");
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getPhotographerProfiles({ status });
      setProfiles(res.data?.data || []);
    } catch (err) {
      showErrorToast(err.response?.data?.message || "Failed to load photographer profiles.");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    fetchProfiles();
  }, [fetchProfiles]);

  return (
    <div className="max-w-5xl">
      <p className="text-body text-text-secondary mb-6">
        Review photographer profiles before they become visible in search results and can
        receive booking requests (FR-13).
      </p>

      <div className="flex gap-2 mb-5">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setStatus(tab.key)}
            className={`px-4 py-2 rounded-lg text-body-sm font-medium transition-colors ${
              status === tab.key
                ? "bg-accent-blue text-white"
                : "bg-bg-surface-2 text-text-secondary hover:text-text-primary"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-bg-surface border border-border-subtle rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-text-muted text-body-sm">Loading…</div>
        ) : profiles.length === 0 ? (
          <div className="p-8 text-center text-text-muted text-body-sm">
            No profiles in this category.
          </div>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-border-subtle text-caption text-text-muted uppercase">
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium">Categories</th>
                <th className="px-5 py-3 font-medium">Submitted</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => {
                const user = p.user || {};
                const name = user.fullName || `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Unknown";
                return (
                  <tr
                    key={p._id}
                    onClick={() =>
                      navigate(ROUTES.ADMIN_PHOTOGRAPHER_VERIFICATION_DETAIL.replace(":id", p._id))
                    }
                    className="border-b border-border-subtle last:border-0 cursor-pointer hover:bg-bg-surface-2 transition-colors"
                  >
                    <td className="px-5 py-3 text-body-sm text-text-primary font-medium">{name}</td>
                    <td className="px-5 py-3 text-body-sm text-text-secondary">{user.email}</td>
                    <td className="px-5 py-3 text-body-sm text-text-secondary">
                      {(p.categories || []).join(", ") || "—"}
                    </td>
                    <td className="px-5 py-3 text-body-sm text-text-secondary">
                      {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`px-2.5 py-1 rounded-full text-caption font-semibold ${STATUS_STYLES[p.verificationStatus] || ""}`}
                      >
                        {p.verificationStatus}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default PhotographerVerificationListPage;
