// ============================================================
// PixelMatch - Photographer Registration Page
// Dual-role onboarding (Contractor & Freelancer capabilities).
// ============================================================

import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { registerUser } from "@/services/auth.service";
import api from "@/utils/request-service";
import { useAppToast } from "@/context/AppToastContext";

function PhotographerRegister() {
  const navigate = useNavigate();
  const { showSuccessToast, showErrorToast } = useAppToast();

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirmPassword: "",
    phone: "",
    otp: "",
  });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSendOTP = async (e) => {
    e.preventDefault();
    if (formData.password !== formData.confirmPassword) {
      showErrorToast("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await api.post("/auth/send-otp", { email: formData.email });
      const devOtp = res.data?.devOtp;
      if (devOtp) {
        showSuccessToast(`OTP sent! (Dev Code: ${devOtp}) - Check Spam/Junk folder too.`);
        setFormData((prev) => ({ ...prev, otp: devOtp }));
      } else {
        showSuccessToast(`OTP sent to ${formData.email}. Please check your Inbox and Spam/Junk folder.`);
      }
      setStep(2);
    } catch (err) {
      showErrorToast(err.response?.data?.message || "Failed to send OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await registerUser({
        ...formData,
        role: "PHOTOGRAPHER",
      });
      showSuccessToast("Photographer profile created! Please sign in to build your studio portfolio.");
      navigate("/photographer/auth/login");
    } catch (err) {
      showErrorToast(err.response?.data?.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.wrapper}>
      <div style={styles.card}>
        <div style={styles.header}>
          <h2 style={styles.logo}>PixelMatch Pro</h2>
          <p style={styles.subtitle}>Join as a Professional Photographer</p>
        </div>

        {step === 1 ? (
          <form onSubmit={handleSendOTP} style={styles.form}>
            <div style={styles.row}>
              <div style={styles.formGroup}>
                <label style={styles.label}>First Name</label>
                <input
                  type="text"
                  name="firstName"
                  value={formData.firstName}
                  onChange={handleChange}
                  placeholder="Alex"
                  required
                  style={styles.input}
                />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Last Name</label>
                <input
                  type="text"
                  name="lastName"
                  value={formData.lastName}
                  onChange={handleChange}
                  placeholder="Smith"
                  required
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Email Address</label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="alex@studio.com"
                required
                style={styles.input}
              />
            </div>

            <div style={styles.formGroup}>
              <label style={styles.label}>Phone Number</label>
              <input
                type="text"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+1 555-0199"
                style={styles.input}
              />
            </div>

            <div style={styles.row}>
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
              <div style={styles.formGroup}>
                <label style={styles.label}>Confirm Password</label>
                <input
                  type="password"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder="••••••••"
                  required
                  style={styles.input}
                />
              </div>
            </div>

            <button type="submit" disabled={loading} style={styles.submitBtn}>
              {loading ? "Sending Code..." : "Continue to Verification"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} style={styles.form}>
            <p style={styles.infoText}>
              Verification code sent to <strong>{formData.email}</strong>.
            </p>

            <div style={styles.formGroup}>
              <label style={styles.label}>Enter 6-Digit OTP</label>
              <input
                type="text"
                name="otp"
                value={formData.otp}
                onChange={handleChange}
                placeholder="123456"
                maxLength={6}
                required
                style={{ ...styles.input, textAlign: "center", fontSize: "20px", letterSpacing: "4px" }}
              />
            </div>

            <button type="submit" disabled={loading} style={styles.submitBtn}>
              {loading ? "Creating Profile..." : "Register Studio Account"}
            </button>
          </form>
        )}

        <div style={styles.footer}>
          <p style={styles.footerText}>
            Already registered?{" "}
            <Link to="/photographer/auth/login" style={styles.link}>
              Sign In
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
    maxWidth: "480px",
    background: "#1f2937",
    borderRadius: "16px",
    border: "1px solid #374151",
    padding: "36px",
    boxShadow: "0 10px 25px rgba(0,0,0,0.6)",
  },
  header: { textAlign: "center", marginBottom: "28px" },
  logo: { fontSize: "28px", fontWeight: "700", color: "#38bdf8", margin: 0 },
  subtitle: { fontSize: "14px", color: "#9ca3af", marginTop: "6px" },
  form: { display: "flex", flexDirection: "column", gap: "16px" },
  row: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" },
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
  infoText: { fontSize: "14px", color: "#d1d5db", textAlign: "center", marginBottom: "12px" },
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
};

export default PhotographerRegister;
