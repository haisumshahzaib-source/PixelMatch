// ============================================================
// PixelMatch - Admin Login Page
// Restricted portal login for platform administrators.
// ============================================================

import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { loginUser } from "@/services/auth.service";
import { saveUserSession } from "@/utils/user.utils";
import { useAuthContext } from "@/context/AuthContext";
import { useAppToast } from "@/context/AppToastContext";

function AdminLogin() {
  const navigate = useNavigate();
  const { refreshSession } = useAuthContext();
  const { showSuccessToast, showErrorToast } = useAppToast();

  const [formData, setFormData] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await loginUser({ ...formData, role: "ADMIN" });
      if (response.data && response.data.token) {
        saveUserSession(response.data.token, response.data.user);
        refreshSession();
        showSuccessToast("Administrator Session Authenticated.");
        navigate("/admin/dashboard");
      } else {
        showErrorToast(response.data?.message || "Admin login failed.");
      }
    } catch (err) {
      showErrorToast(err.response?.data?.message || "Invalid administrator credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.wrapper}>
      <div style={styles.card}>
        <div style={styles.header}>
          <h2 style={styles.logo}>PixelMatch</h2>
          <p style={styles.subtitle}>System Administration Operations</p>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.formGroup}>
            <label style={styles.label}>Admin Email Address</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="admin@pixelmatch.com"
              required
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Master Password</label>
            <input
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="••••••••"
              required
              style={styles.input}
            />
          </div>

          <button type="submit" disabled={loading} style={styles.submitBtn}>
            {loading ? "Verifying Authority..." : "Access Control Center"}
          </button>
        </form>
      </div>
    </div>
  );
}

const styles = {
  wrapper: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#090d16",
    padding: "20px",
  },
  card: {
    width: "100%",
    maxWidth: "400px",
    background: "#111827",
    borderRadius: "16px",
    border: "1px solid #1f2937",
    padding: "36px",
    boxShadow: "0 10px 30px rgba(0,0,0,0.8)",
  },
  header: { textAlign: "center", marginBottom: "28px" },
  logo: { fontSize: "26px", fontWeight: "700", color: "#e11d48", margin: 0 },
  subtitle: { fontSize: "13px", color: "#6b7280", marginTop: "6px" },
  form: { display: "flex", flexDirection: "column", gap: "18px" },
  formGroup: { display: "flex", flexDirection: "column", gap: "6px" },
  label: { fontSize: "13px", color: "#9ca3af", fontWeight: "500" },
  input: {
    padding: "12px 14px",
    borderRadius: "8px",
    background: "#030712",
    border: "1px solid #1f2937",
    color: "#f9fafb",
    fontSize: "14px",
    outline: "none",
  },
  submitBtn: {
    padding: "12px",
    borderRadius: "8px",
    background: "#e11d48",
    color: "#ffffff",
    fontSize: "14px",
    fontWeight: "600",
    border: "none",
    cursor: "pointer",
    marginTop: "8px",
  },
};

export default AdminLogin;
