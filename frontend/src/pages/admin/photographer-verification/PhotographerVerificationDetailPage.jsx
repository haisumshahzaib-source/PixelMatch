// PixelMatch - PhotographerVerificationDetailPage (FR-13)
import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getPhotographerProfileDetail, verifyPhotographer } from "@/services/admin.service";
import { useAppToast } from "@/context/AppToastContext";
import * as ROUTES from "@/utils/constants/app-route.constant";

function PhotographerVerificationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccessToast, showErrorToast } = useAppToast();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchDetail = async () => {
    setLoading(true);
    try {
      const res = await getPhotographerProfileDetail(id);
      setProfile(res.data?.data || null);
    } catch (err) {
      showErrorToast(err.response?.data?.message || "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [id]);

  const handleDecision = async (status) => {
    setSubmitting(true);
    try {
      await verifyPhotographer(id, { status, note: note.trim() });
      showSuccessToast(
        status === "VERIFIED" ? "Photographer approved." : "Photographer rejected."
      );
      navigate(ROUTES.ADMIN_PHOTOGRAPHER_VERIFICATION);
    } catch (err) {
      showErrorToast(err.response?.data?.message || "Action failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="text-text-muted text-body-sm">Loading…</div>;
  }
  if (!profile) {
    return <div className="text-text-muted text-body-sm">Profile not found.</div>;
  }

  const user = profile.user || {};
  const name = user.fullName || `${user.firstName || ""} ${user.lastName || ""}`.trim();

  return (
    <div className="max-w-3xl space-y-6">
      <button
        onClick={() => navigate(ROUTES.ADMIN_PHOTOGRAPHER_VERIFICATION)}
        className="text-body-sm text-accent-blue-light hover:underline"
      >
        ← Back to list
      </button>

      <div className="bg-bg-surface border border-border-subtle rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-4">
          <img
            src={user.avatar || `https://api.dicebear.com/7.x/initials/png?seed=${encodeURIComponent(name || "P")}`}
            alt={name}
            className="w-16 h-16 rounded-full object-cover border border-border-subtle"
          />
          <div>
            <h2 className="text-h2 text-text-primary">{name || "Unknown"}</h2>
            <p className="text-body-sm text-text-secondary">{user.email}</p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-4 pt-2">
          <div>
            <dt className="text-caption text-text-muted uppercase">Phone</dt>
            <dd className="text-body-sm text-text-primary">{user.phone || "—"}</dd>
          </div>
          <div>
            <dt className="text-caption text-text-muted uppercase">Location</dt>
            <dd className="text-body-sm text-text-primary">
              {profile.location?.city ? `${profile.location.city}, ${profile.location.country || ""}` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-text-muted uppercase">Categories</dt>
            <dd className="text-body-sm text-text-primary">{(profile.categories || []).join(", ") || "—"}</dd>
          </div>
          <div>
            <dt className="text-caption text-text-muted uppercase">Base Price</dt>
            <dd className="text-body-sm text-text-primary">
              {profile.basePrice ? `Rs. ${profile.basePrice.toLocaleString()}` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-text-muted uppercase">Portfolio Items</dt>
            <dd className="text-body-sm text-text-primary">{(profile.portfolio || []).length}</dd>
          </div>
          <div>
            <dt className="text-caption text-text-muted uppercase">Packages</dt>
            <dd className="text-body-sm text-text-primary">{(profile.packages || []).length}</dd>
          </div>
        </dl>

        <div>
          <dt className="text-caption text-text-muted uppercase mb-1">Bio</dt>
          <dd className="text-body-sm text-text-primary">{profile.bio || "No bio provided."}</dd>
        </div>

        {profile.portfolio?.length > 0 && (
          <div>
            <dt className="text-caption text-text-muted uppercase mb-2">Portfolio</dt>
            <div className="grid grid-cols-4 gap-2">
              {profile.portfolio.slice(0, 8).map((item) => (
                <img
                  key={item._id || item.url}
                  src={item.url}
                  alt={item.caption || "Portfolio"}
                  className="aspect-square object-cover rounded-lg border border-border-subtle"
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {profile.verificationStatus === "PENDING" ? (
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6 space-y-4">
          <h3 className="text-h3 text-text-primary">Verification Decision</h3>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note (shown to the photographer, e.g. reason for rejection)"
            rows={3}
            className="w-full rounded-lg bg-bg-input border border-border-subtle p-3 text-body-sm text-text-primary placeholder:text-text-muted outline-none focus:border-accent-blue"
          />
          <div className="flex gap-3">
            <button
              disabled={submitting}
              onClick={() => handleDecision("REJECTED")}
              className="flex-1 py-2.5 rounded-lg bg-danger/15 text-danger font-semibold text-body-sm hover:bg-danger/25 transition-colors disabled:opacity-50"
            >
              Reject
            </button>
            <button
              disabled={submitting}
              onClick={() => handleDecision("VERIFIED")}
              className="flex-1 py-2.5 rounded-lg bg-success text-white font-semibold text-body-sm hover:opacity-90 transition-colors disabled:opacity-50"
            >
              Approve
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-bg-surface border border-border-subtle rounded-xl p-6">
          <p className="text-body-sm text-text-secondary">
            This profile was already{" "}
            <span className="font-semibold text-text-primary">{profile.verificationStatus}</span>
            {profile.verificationNote ? ` — "${profile.verificationNote}"` : ""}.
          </p>
        </div>
      )}
    </div>
  );
}

export default PhotographerVerificationDetailPage;
