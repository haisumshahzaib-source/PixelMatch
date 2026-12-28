// ============================================================
// PixelMatch - Photographer Login Page
// Authentication portal for Photographers (Contractor / Freelancer).
// ============================================================

import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { loginUser } from "@/services/auth.service";
import { saveUserSession } from "@/utils/user.utils";
import { useAuthContext } from "@/context/AuthContext";
import { useAppToast } from "@/context/AppToastContext";

function PhotographerLogin() {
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
      const response = await loginUser({ ...formData, role: "PHOTOGRAPHER" });
      if (response.data && response.data.token) {
        saveUserSession(response.data.token, response.data.user);
        refreshSession();
        showSuccessToast("Welcome back to your Photographer Workspace!");
        navigate("/photographer/dashboard");
      } else {
        showErrorToast(response.data?.message || "Login failed.");
      }
    } catch (err) {
      showErrorToast(err.response?.data?.message || "Invalid credentials. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.wrapper}>
      <div style={styles.card}>
        <div style={styles.header}>
          <h2 style={styles.logo}>PixelMatch Pro</h2>
          <p style={styles.subtitle}>Photographer & Contractor Portal</p>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.formGroup}>
            <label style={styles.label}>Email Address</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="pro@photography.com"
              required
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>Password</label>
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
            {loading ? "Accessing Workspace..." : "Sign In to Studio Workspace"}
          </button>
        </form>

        <div style={styles.footer}>
          <p style={styles.footerText}>
            Join PixelMatch as a Photographer?{" "}
            <Link to="/photographer/auth/register" style={styles.link}>
              Apply / Register
            </Link>
          </p>
          <div style={styles.divider}></div>
          <p style={styles.footerText}>
            Looking to hire a photographer?{" "}
            <Link to="/client/auth/login" style={styles.link}>
              Client Portal
            </Link>
          </p>
        </div>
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
    background: "linear-gradient(135deg, #090d16 0%, #111827 100%)",
    padding: "20px",
  },
  card: {
    width: "100%",
    maxWidth: "420px",
    background: "#1f2937",
    borderRadius: "16px",
    border: "1px solid #374151",
    padding: "36px",
    boxShadow: "0 10px 25px rgba(0,0,0,0.6)",
  },
  header: { textAlign: "center", marginBottom: "28px" },
  logo: { fontSize: "28px", fontWeight: "700", color: "#38bdf8", margin: 0 },
  subtitle: { fontSize: "14px", color: "#9ca3af", marginTop: "6px" },
  form: { display: "flex", flexDirection: "column", gap: "18px" },
  formGroup: { display: "flex", flexDirection: "column", gap: "6px" },
  label: { fontSize: "13px", color: "#d1d5db", fontWeight: "500" },
  input: {
    padding: "12px 14px",
    borderRadius: "8px",
    background: "#111827",
    border: "1px solid #374151",
    color: "#f9fafb",
    fontSize: "14px",
    outline: "none",
  },
  submitBtn: {
    padding: "12px",
    borderRadius: "8px",
    background: "#0284c7",
    color: "#ffffff",
    fontSize: "15px",
    fontWeight: "600",
    border: "none",
    cursor: "pointer",
    marginTop: "8px",
  },
  footer: { marginTop: "24px", textAlign: "center" },
  footerText: { fontSize: "13px", color: "#9ca3af" },
  link: { color: "#38bdf8", textDecoration: "none", fontWeight: "500" },
  divider: { height: "1px", background: "#374151", margin: "16px 0" },
};

export default PhotographerLogin;
