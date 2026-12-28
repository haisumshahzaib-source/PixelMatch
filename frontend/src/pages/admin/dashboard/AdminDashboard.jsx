// ============================================================
// PixelMatch - Admin Dashboard Page (FR-13)
// Platform stats overview, user moderation, photographer verification,
// system revenue and dispute management.
// ============================================================

import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "@/utils/request-service";

function AdminDashboard() {
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalClients: 0,
    totalPhotographers: 0,
    totalBookings: 0,
    pendingComplaints: 0,
    unverifiedPhotographers: 0,
    totalRevenue: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAdminStats();
  }, []);

  const fetchAdminStats = async () => {
    try {
      const res = await api.get("/admin/dashboard-stats");
      if (res.data?.data) {
        setStats(res.data.data);
      }
    } catch (err) {
      console.error("Admin stats fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>System Control Center</h1>
          <p style={styles.subtitle}>Overview of PixelMatch operations, verification queues, and dispute resolution.</p>
        </div>
      </div>

      {/* Metrics Row */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={styles.statLabel}>Total Platform Users</div>
          <div style={styles.statValue}>{stats.totalUsers}</div>
          <div style={styles.statSub}>{stats.totalClients} Clients | {stats.totalPhotographers} Photographers</div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>Total Bookings</div>
          <div style={styles.statValue}>{stats.totalBookings}</div>
          <div style={styles.statSub}>Across all categories</div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>Pending Complaints</div>
          <div style={{ ...styles.statValue, color: "#f43f5e" }}>{stats.pendingComplaints}</div>
          <div style={styles.statSub}>Requires resolution</div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>Pending Verifications</div>
          <div style={{ ...styles.statValue, color: "#f59e0b" }}>{stats.unverifiedPhotographers}</div>
          <div style={styles.statSub}>Photographer approvals</div>
        </div>

        <div style={styles.statCard}>
          <div style={styles.statLabel}>Processed Revenue</div>
          <div style={{ ...styles.statValue, color: "#10b981" }}>${stats.totalRevenue}</div>
          <div style={styles.statSub}>Platform volume</div>
        </div>
      </div>

      {/* Quick Action Navigation Grid */}
      <div style={styles.grid}>
        <div style={styles.card}>
          <h3 style={styles.cardTitle}>User Management</h3>
          <p style={styles.cardDesc}>View all clients and photographers, block suspicious users, or update permissions.</p>
          <Link to="/admin/user-management" style={styles.btn}>
            Manage Users
          </Link>
        </div>

        <div style={styles.card}>
          <h3 style={styles.cardTitle}>Photographer Verification</h3>
          <p style={styles.cardDesc}>Review submitted portfolio and background documents for photographer badge approval.</p>
          <Link to="/admin/photographer-verification" style={styles.btn}>
            Verify Photographers ({stats.unverifiedPhotographers})
          </Link>
        </div>

        <div style={styles.card}>
          <h3 style={styles.cardTitle}>Dispute & Complaints</h3>
          <p style={styles.cardDesc}>Investigate client/photographer complaints and issue ticket resolution status.</p>
          <Link to="/admin/complaint-management" style={styles.btnDanger}>
            View Complaints ({stats.pendingComplaints})
          </Link>
        </div>

        <div style={styles.card}>
          <h3 style={styles.cardTitle}>Category Management</h3>
          <p style={styles.cardDesc}>Add or modify photography categories (Wedding, Commercial, Drone, Portrait, etc.).</p>
          <Link to="/admin/category-management" style={styles.btn}>
            Manage Categories
          </Link>
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: { padding: "32px", maxWidth: "1280px", margin: "0 auto", color: "#f9fafb" },
  header: { marginBottom: "32px" },
  title: { fontSize: "26px", fontWeight: "700", color: "#f9fafb", margin: 0 },
  subtitle: { fontSize: "14px", color: "#9ca3af", marginTop: "6px" },
  statsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "20px", marginBottom: "36px" },
  statCard: { background: "#111827", padding: "24px", borderRadius: "12px", border: "1px solid #1f2937" },
  statLabel: { fontSize: "13px", color: "#9ca3af", fontWeight: "500" },
  statValue: { fontSize: "32px", fontWeight: "800", color: "#38bdf8", marginTop: "8px" },
  statSub: { fontSize: "12px", color: "#6b7280", marginTop: "4px" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "24px" },
  card: { background: "#111827", borderRadius: "12px", border: "1px solid #1f2937", padding: "24px", display: "flex", flexDirection: "column", justifyContent: "space-between" },
  cardTitle: { fontSize: "18px", fontWeight: "600", margin: "0 0 10px 0" },
  cardDesc: { fontSize: "13px", color: "#9ca3af", lineHeight: "1.6", marginBottom: "20px" },
  btn: { padding: "10px 18px", background: "#0284c7", color: "#fff", borderRadius: "6px", textDecoration: "none", fontSize: "13px", fontWeight: "600", textAlign: "center" },
  btnDanger: { padding: "10px 18px", background: "#e11d48", color: "#fff", borderRadius: "6px", textDecoration: "none", fontSize: "13px", fontWeight: "600", textAlign: "center" },
};

export default AdminDashboard;
