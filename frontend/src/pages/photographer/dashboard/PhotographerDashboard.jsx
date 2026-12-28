// ============================================================
// PixelMatch - Photographer Dashboard Page (FR-7 Dual-Role Workspace)
// Allows switching between Contractor & Freelancer modes,
// managing assigned bookings, team invitations, and studio stats.
// ============================================================

import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "@/utils/request-service";
import { useAuthContext } from "@/context/AuthContext";
import { useAppToast } from "@/context/AppToastContext";

function PhotographerDashboard() {
  const { currentUser, refreshSession } = useAuthContext();
  const { showSuccessToast, showErrorToast } = useAppToast();

  const [activeRole, setActiveRole] = useState(currentUser?.activeRole || "CONTRACTOR");
  const [bookings, setBookings] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPhotographerData();
  }, []);

  const fetchPhotographerData = async () => {
    try {
      const [bookingsRes, invRes] = await Promise.all([
        api.get("/bookings/photographer"),
        api.get("/freelancers/invitations"),
      ]);
      if (bookingsRes.data?.data) setBookings(bookingsRes.data.data);
      if (invRes.data?.data) setInvitations(invRes.data.data);
    } catch (err) {
      console.error("Fetch photographer data failed:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleRoleToggle = async (newRole) => {
    try {
      const res = await api.post("/users/switch-role", { targetRole: newRole });
      if (res.data?.success) {
        setActiveRole(newRole);
        refreshSession();
        showSuccessToast(`Workspace mode switched to ${newRole}.`);
      }
    } catch (err) {
      showErrorToast("Failed to switch workspace mode.");
    }
  };

  const pendingInvites = invitations.filter((inv) => inv.status === "PENDING");

  return (
    <div style={styles.container}>
      {/* Role Toggle Header */}
      <div style={styles.headerBanner}>
        <div>
          <div style={styles.badgeRow}>
            <span style={styles.proTag}>PixelMatch Pro Workspace</span>
            <span style={styles.activeTag}>Mode: {activeRole}</span>
          </div>
          <h1 style={styles.title}>{currentUser?.firstName || "Photographer"}'s Studio Dashboard</h1>
          <p style={styles.subtitle}>
            Work independently as a <strong>Contractor</strong> or accept team projects as a <strong>Freelancer</strong>.
          </p>
        </div>

        <div style={styles.toggleContainer}>
          <button
            onClick={() => handleRoleToggle("CONTRACTOR")}
            style={{
              ...styles.toggleBtn,
              ...(activeRole === "CONTRACTOR" ? styles.toggleActive : {}),
            }}
          >
            Contractor Mode
          </button>
          <button
            onClick={() => handleRoleToggle("FREELANCER")}
            style={{
              ...styles.toggleBtn,
              ...(activeRole === "FREELANCER" ? styles.toggleActive : {}),
            }}
          >
            Freelancer Mode
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Active Studio Projects</div>
          <div style={styles.statValue}>{bookings.length}</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Pending Freelance Invites</div>
          <div style={styles.statValue}>{pendingInvites.length}</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Profile Rating</div>
          <div style={styles.statValue}>{currentUser?.photographerProfile?.rating || "5.0"}</div>
        </div>
      </div>

      {/* Main Workspace Sections */}
      <div style={styles.contentGrid}>
        {/* Bookings Table */}
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <h3 style={styles.cardTitle}>Assigned Projects & Bookings</h3>
            <Link to="/photographer/bookings" style={styles.link}>View All</Link>
          </div>
          {loading ? (
            <p style={styles.loadingText}>Loading studio projects...</p>
          ) : bookings.length === 0 ? (
            <p style={styles.emptyText}>No assigned projects at the moment.</p>
          ) : (
            <div style={styles.list}>
              {bookings.slice(0, 5).map((b) => (
                <div key={b._id} style={styles.listItem}>
                  <div>
                    <div style={styles.itemTitle}>{b.title}</div>
                    <div style={styles.itemMeta}>
                      Date: {new Date(b.eventDate).toLocaleDateString()} | Client: {b.client?.firstName || "Direct Client"}
                    </div>
                  </div>
                  <div style={styles.itemRight}>
                    <span style={styles.amount}>${b.totalPrice}</span>
                    <span style={styles.statusText}>{b.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Team Invitations */}
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <h3 style={styles.cardTitle}>Freelancer Job Invitations</h3>
            <Link to="/photographer/freelancer-hiring/invitations" style={styles.link}>Manage</Link>
          </div>
          {pendingInvites.length === 0 ? (
            <p style={styles.emptyText}>No pending project invitations received.</p>
          ) : (
            <div style={styles.list}>
              {pendingInvites.map((inv) => (
                <div key={inv._id} style={styles.listItem}>
                  <div>
                    <div style={styles.itemTitle}>{inv.booking?.title || "Project Invitation"}</div>
                    <div style={styles.itemMeta}>Offered Payout: ${inv.payout} | Role: {inv.role}</div>
                  </div>
                  <Link to="/photographer/freelancer-hiring/invitations" style={styles.actionBtn}>
                    Respond
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: { padding: "32px", maxWidth: "1240px", margin: "0 auto", color: "#f9fafb" },
  headerBanner: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "32px",
    background: "linear-gradient(135deg, #1f2937 0%, #111827 100%)",
    borderRadius: "16px",
    border: "1px solid #374151",
    marginBottom: "32px",
    flexWrap: "wrap",
    gap: "20px",
  },
  badgeRow: { display: "flex", gap: "10px", marginBottom: "8px" },
  proTag: { background: "#0284c7", color: "#fff", padding: "3px 10px", borderRadius: "4px", fontSize: "11px", fontWeight: "700" },
  activeTag: { background: "#374151", color: "#38bdf8", padding: "3px 10px", borderRadius: "4px", fontSize: "11px", fontWeight: "600" },
  title: { fontSize: "24px", fontWeight: "700", margin: 0 },
  subtitle: { fontSize: "14px", color: "#9ca3af", marginTop: "6px", margin: 0 },
  toggleContainer: { display: "flex", background: "#111827", padding: "4px", borderRadius: "8px", border: "1px solid #374151" },
  toggleBtn: {
    padding: "10px 18px",
    borderRadius: "6px",
    background: "transparent",
    border: "none",
    color: "#9ca3af",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
  },
  toggleActive: { background: "#0284c7", color: "#ffffff" },
  statsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "20px", marginBottom: "32px" },
  statCard: { background: "#1f2937", padding: "24px", borderRadius: "12px", border: "1px solid #374151" },
  statLabel: { fontSize: "13px", color: "#9ca3af", fontWeight: "500" },
  statValue: { fontSize: "32px", fontWeight: "800", color: "#38bdf8", marginTop: "8px" },
  contentGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" },
  card: { background: "#1f2937", borderRadius: "12px", border: "1px solid #374151", padding: "24px" },
  cardHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" },
  cardTitle: { fontSize: "16px", fontWeight: "600", margin: 0 },
  link: { color: "#38bdf8", textDecoration: "none", fontSize: "13px", fontWeight: "500" },
  loadingText: { color: "#9ca3af", textAlign: "center" },
  emptyText: { color: "#9ca3af", fontSize: "14px" },
  list: { display: "flex", flexDirection: "column", gap: "12px" },
  listItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "14px",
    background: "#111827",
    borderRadius: "8px",
    border: "1px solid #374151",
  },
  itemTitle: { fontSize: "14px", fontWeight: "600", color: "#f9fafb" },
  itemMeta: { fontSize: "12px", color: "#9ca3af", marginTop: "4px" },
  itemRight: { textAlign: "right" },
  amount: { display: "block", fontSize: "15px", fontWeight: "700", color: "#38bdf8" },
  statusText: { fontSize: "11px", color: "#9ca3af" },
  actionBtn: { padding: "6px 14px", background: "#0284c7", color: "#fff", borderRadius: "6px", textDecoration: "none", fontSize: "12px", fontWeight: "600" },
};

export default PhotographerDashboard;
