// ============================================================
// PixelMatch - Client Dashboard Page
// Overview of active bookings, recent messages, saved photographers.
// ============================================================

import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "@/utils/request-service";
import { useAuthContext } from "@/context/AuthContext";

function ClientDashboard() {
  const { currentUser } = useAuthContext();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      const res = await api.get("/bookings/client");
      if (res.data?.data) {
        setBookings(res.data.data);
      }
    } catch (err) {
      console.error("Dashboard fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  const activeBookings = bookings.filter((b) => b.status === "CONFIRMED" || b.status === "PENDING");
  const completedBookings = bookings.filter((b) => b.status === "COMPLETED");

  return (
    <div style={styles.container}>
      <div style={styles.headerBanner}>
        <div>
          <h1 style={styles.greeting}>Welcome back, {currentUser?.firstName || "Client"}</h1>
          <p style={styles.subtitle}>Manage your upcoming photography sessions and direct communications.</p>
        </div>
        <Link to="/client/photographers/search" style={styles.primaryBtn}>
          Find & Book Photographer
        </Link>
      </div>

      {/* Metrics Row */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Active Sessions</div>
          <div style={styles.statValue}>{activeBookings.length}</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Completed Shoots</div>
          <div style={styles.statValue}>{completedBookings.length}</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Total Bookings</div>
          <div style={styles.statValue}>{bookings.length}</div>
        </div>
      </div>

      {/* Recent Bookings Section */}
      <div style={styles.section}>
        <div style={styles.sectionHeader}>
          <h3 style={styles.sectionTitle}>Recent Booking Activity</h3>
          <Link to="/client/bookings" style={styles.viewAllLink}>View All Bookings</Link>
        </div>

        {loading ? (
          <div style={styles.loadingState}>Loading dashboard content...</div>
        ) : bookings.length === 0 ? (
          <div style={styles.emptyState}>
            <p style={styles.emptyText}>No photography bookings found.</p>
            <Link to="/client/photographers/search" style={styles.secondaryBtn}>
              Browse Photographers
            </Link>
          </div>
        ) : (
          <div style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Title</th>
                  <th style={styles.th}>Photographer</th>
                  <th style={styles.th}>Date</th>
                  <th style={styles.th}>Status</th>
                  <th style={styles.th}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {bookings.slice(0, 5).map((booking) => (
                  <tr key={booking._id} style={styles.tr}>
                    <td style={styles.tdBold}>{booking.title}</td>
                    <td style={styles.td}>
                      {booking.photographer ? `${booking.photographer.firstName} ${booking.photographer.lastName}` : "Assigned Studio"}
                    </td>
                    <td style={styles.td}>{new Date(booking.eventDate).toLocaleDateString()}</td>
                    <td style={styles.td}>
                      <span style={{ ...styles.badge, ...getStatusBadgeStyle(booking.status) }}>
                        {booking.status}
                      </span>
                    </td>
                    <td style={styles.tdBold}>${booking.totalPrice}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

const getStatusBadgeStyle = (status) => {
  switch (status) {
    case "CONFIRMED": return { background: "rgba(34, 197, 94, 0.15)", color: "#4ade80" };
    case "PENDING": return { background: "rgba(234, 179, 8, 0.15)", color: "#fde047" };
    case "COMPLETED": return { background: "rgba(168, 85, 247, 0.15)", color: "#c084fc" };
    default: return { background: "rgba(148, 163, 184, 0.15)", color: "#94a3b8" };
  }
};

const styles = {
  container: { padding: "32px", maxWidth: "1200px", margin: "0 auto", color: "#f8fafc" },
  headerBanner: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "32px",
    background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
    borderRadius: "16px",
    border: "1px solid #334155",
    marginBottom: "32px",
  },
  greeting: { fontSize: "26px", fontWeight: "700", margin: 0, color: "#f8fafc" },
  subtitle: { fontSize: "14px", color: "#94a3b8", marginTop: "6px", margin: 0 },
  primaryBtn: {
    padding: "12px 24px",
    background: "#0284c7",
    color: "#ffffff",
    borderRadius: "8px",
    textDecoration: "none",
    fontWeight: "600",
    fontSize: "14px",
  },
  statsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "20px", marginBottom: "32px" },
  statCard: {
    background: "#1e293b",
    padding: "24px",
    borderRadius: "12px",
    border: "1px solid #334155",
  },
  statLabel: { fontSize: "13px", color: "#94a3b8", fontWeight: "500" },
  statValue: { fontSize: "32px", fontWeight: "800", color: "#38bdf8", marginTop: "8px" },
  section: { marginBottom: "32px" },
  sectionHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" },
  sectionTitle: { fontSize: "18px", fontWeight: "600", margin: 0 },
  viewAllLink: { color: "#38bdf8", textDecoration: "none", fontSize: "14px", fontWeight: "500" },
  loadingState: { padding: "40px", textAlign: "center", color: "#94a3b8" },
  emptyState: { padding: "48px", textAlign: "center", background: "#1e293b", borderRadius: "12px", border: "1px solid #334155" },
  emptyText: { color: "#94a3b8", marginBottom: "16px" },
  secondaryBtn: { padding: "10px 20px", background: "#334155", color: "#f8fafc", borderRadius: "6px", textDecoration: "none" },
  tableCard: { background: "#1e293b", borderRadius: "12px", border: "1px solid #334155", overflow: "hidden" },
  table: { width: "100%", borderCollapse: "collapse", textAlign: "left" },
  th: { padding: "16px 20px", borderBottom: "1px solid #334155", color: "#94a3b8", fontSize: "13px", fontWeight: "600" },
  tr: { borderBottom: "1px solid #334155" },
  td: { padding: "16px 20px", fontSize: "14px", color: "#cbd5e1" },
  tdBold: { padding: "16px 20px", fontSize: "14px", color: "#f8fafc", fontWeight: "600" },
  badge: { padding: "4px 10px", borderRadius: "20px", fontSize: "12px", fontWeight: "600" },
};

export default ClientDashboard;
