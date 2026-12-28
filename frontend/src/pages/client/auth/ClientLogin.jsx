// ============================================================
// PixelMatch - Client Login Page
// Clean, professional client authentication screen.
// ============================================================

import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { loginUser } from "@/services/auth.service";
import { saveUserSession } from "@/utils/user.utils";
import { useAuthContext } from "@/context/AuthContext";
import { useAppToast } from "@/context/AppToastContext";

function ClientLogin() {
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
    if (!formData.email || !formData.password) {
      showErrorToast("Please fill in both email and password.");
      return;
    }

    setLoading(true);
    try {
      const response = await loginUser({ ...formData, role: "CLIENT" });
      if (response.data && response.data.token) {
        saveUserSession(response.data.token, response.data.user);
        refreshSession();
        showSuccessToast("Welcome back to PixelMatch!");
        navigate("/client/dashboard");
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
    <div className="auth-page-wrapper" style={styles.wrapper}>
      <div className="auth-card" style={styles.card}>
        <div style={styles.header}>
          <h2 style={styles.logo}>PixelMatch</h2>
          <p style={styles.subtitle}>Client Access Portal</p>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.formGroup}>
            <label style={styles.label}>Email Address</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="client@example.com"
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

          <div style={styles.rowRight}>
            <Link to="/client/auth/forgot-password" style={styles.forgotLink}>
              Forgot Password?
            </Link>
          </div>

          <button type="submit" disabled={loading} style={styles.submitBtn}>
            {loading ? "Authenticating..." : "Sign In as Client"}
          </button>
        </form>

        <div style={styles.footer}>
          <p style={styles.footerText}>
            Don't have an account?{" "}
            <Link to="/client/auth/register" style={styles.link}>
              Create Client Account
            </Link>
          </p>
          <div style={styles.divider}></div>
          <p style={styles.footerText}>
            Are you a Photographer?{" "}
            <Link to="/photographer/auth/login" style={styles.link}>
              Photographer Portal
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
    background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
    padding: "20px",
  },
  card: {
    width: "100%",
    maxWidth: "420px",
    background: "#1e293b",
    borderRadius: "16px",
    border: "1px solid #334155",
    padding: "36px",
    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
  },
  header: { textAlign: "center", marginBottom: "28px" },
  logo: { fontSize: "28px", fontWeight: "700", color: "#38bdf8", margin: 0 },
  subtitle: { fontSize: "14px", color: "#94a3b8", marginTop: "6px" },
  form: { display: "flex", flexDirection: "column", gap: "18px" },
  formGroup: { display: "flex", flexDirection: "column", gap: "6px" },
  label: { fontSize: "13px", color: "#cbd5e1", fontWeight: "500" },
  input: {
    padding: "12px 14px",
    borderRadius: "8px",
    background: "#0f172a",
    border: "1px solid #334155",
    color: "#f8fafc",
    fontSize: "14px",
    outline: "none",
  },
  rowRight: { textAlign: "right" },
  forgotLink: { color: "#38bdf8", fontSize: "12px", textDecoration: "none" },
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
  footerText: { fontSize: "13px", color: "#94a3b8" },
  link: { color: "#38bdf8", textDecoration: "none", fontWeight: "500" },
  divider: { height: "1px", background: "#334155", margin: "16px 0" },
};

export default ClientLogin;
