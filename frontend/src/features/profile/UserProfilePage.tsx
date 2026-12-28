/**
 * PixelMatch — UserProfilePage
 * Full profile management for all users (Client, Photographer, Admin).
 * - View personal info with inline editing
 * - Upload / change avatar
 * - Change password (for email-registered users)
 * - View account status and metadata
 */

import React, { useState, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import NetworkCard from '@/components/profile/NetworkCard';
import { useToast } from '@/context/AppToastContext';
import axiosClient from '@/api/axiosClient';
// @ts-ignore
import {
  getStoredUser,
  getStoredUserRole,
} from '@/utils/user.utils';
import { STORAGE_KEYS } from '@/api/axiosClient';

// ─── Types ────────────────────────────────────────────────────────────────────

interface UpdateProfilePayload {
  firstName?: string;
  lastName?: string;
  phone?: string;
}

interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

// ─── API helpers ──────────────────────────────────────────────────────────────

const updateProfile = async (payload: UpdateProfilePayload) => {
  const res = await axiosClient.put('/users/profile', payload);
  return res.data.data;
};

const uploadAvatar = async (file: File) => {
  const formData = new FormData();
  formData.append('avatar', file);
  const res = await axiosClient.post('/users/avatar', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.data;
};

const changePassword = async (payload: ChangePasswordPayload) => {
  const res = await axiosClient.post('/auth/change-password', payload);
  return res.data;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const ROLE_BADGE: Record<string, { label: string; color: string }> = {
  admin:        { label: 'Administrator',  color: 'bg-violet-500/10 text-violet-400 border-violet-500/20' },
  photographer: { label: 'Photographer',   color: 'bg-accent-blue/10 text-accent-blue border-accent-blue/20' },
  client:       { label: 'End User',       color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
};

// ─── Component ────────────────────────────────────────────────────────────────

const UserProfilePage: React.FC = () => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialise from localStorage
  const storedUser = getStoredUser();
  const role = getStoredUserRole() || 'client';

  const [firstName, setFirstName]           = useState<string>(storedUser?.firstName || storedUser?.fullName?.split(' ')[0] || '');
  const [lastName, setLastName]             = useState<string>(storedUser?.lastName  || storedUser?.fullName?.split(' ').slice(1).join(' ') || '');
  const [phone, setPhone]                   = useState<string>(storedUser?.phone || '');
  const [editingProfile, setEditingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword]         = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassSection, setShowPassSection] = useState(false);

  const [avatarPreview, setAvatarPreview] = useState<string | null>(storedUser?.avatar || null);

  const roleBadge = ROLE_BADGE[role] || ROLE_BADGE['client'];

  // ── Mutations ─────────────────────────────────────────────────────────────

  const profileMutation = useMutation({
    mutationFn: updateProfile,
    onSuccess: (updatedUser) => {
      // Sync updated user to localStorage so navbar reflects the changes
      const existing = getStoredUser() || {};
      const merged = { ...existing, ...updatedUser };
      localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(merged));
      showToast('Profile updated successfully!', 'success');
      setEditingProfile(false);
    },
    onError: (err: Error) => {
      showToast(err.message || 'Failed to update profile.', 'error');
    },
  });

  const avatarMutation = useMutation({
    mutationFn: uploadAvatar,
    onSuccess: (updatedUser) => {
      const existing = getStoredUser() || {};
      const merged = { ...existing, ...updatedUser };
      localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(merged));
      setAvatarPreview(updatedUser.avatar || avatarPreview);
      showToast('Profile photo updated!', 'success');
    },
    onError: (err: Error) => {
      showToast(err.message || 'Failed to upload avatar.', 'error');
    },
  });

  const passwordMutation = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      showToast('Password changed successfully!', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPassSection(false);
    },
    onError: (err: Error) => {
      showToast(err.message || 'Failed to change password.', 'error');
    },
  });

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim()) {
      showToast('First name cannot be empty.', 'error');
      return;
    }
    profileMutation.mutate({ firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim() });
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be under 5MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setAvatarPreview(reader.result as string);
    reader.readAsDataURL(file);
    avatarMutation.mutate(file);
  };

  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    passwordMutation.mutate({ currentPassword, newPassword });
  };

  const displayName = firstName || storedUser?.email || 'User';
  const email = storedUser?.email || '';
  const isGoogleUser = Boolean(storedUser?.googleId);
  const memberSince = storedUser?.createdAt
    ? new Date(storedUser.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : 'N/A';

  // ── Initials for avatar fallback ─────────────────────────────────────────

  const initials = [firstName[0], lastName[0]].filter(Boolean).join('').toUpperCase() || email[0]?.toUpperCase() || 'U';

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Page Header ────────────────────────────────────────────── */}
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-text-primary flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-accent-blue/10 text-accent-blue flex items-center justify-center font-bold text-lg">
              👤
            </span>
            Account & Profile
          </h1>
          <p className="text-text-secondary mt-1 text-sm">
            Manage your personal information, profile photo, and account security settings.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* ── Left Column: Avatar + Account Info ─────────────────── */}
          <div className="lg:col-span-1 space-y-6">

            {/* Avatar Card */}
            <div className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md flex flex-col items-center gap-4">
              {/* Avatar */}
              <div className="relative group">
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt={displayName}
                    className="w-24 h-24 rounded-full object-cover border-2 border-border-subtle shadow-lg"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-gradient-to-br from-accent-blue to-violet-600 flex items-center justify-center text-white font-extrabold text-2xl shadow-lg border-2 border-border-subtle">
                    {initials}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarMutation.isPending}
                  className="absolute inset-0 w-24 h-24 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold cursor-pointer"
                >
                  {avatarMutation.isPending ? '...' : '📷 Change'}
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarChange}
              />

              {/* Display Name */}
              <div className="text-center">
                <p className="text-lg font-bold text-text-primary">
                  {firstName} {lastName}
                </p>
                <p className="text-sm text-text-muted">{email}</p>
              </div>

              {/* Role Badge */}
              <span className={`px-3 py-1 rounded-full text-xs font-semibold border ${roleBadge.color}`}>
                {roleBadge.label}
              </span>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarMutation.isPending}
                className="w-full px-4 py-2 rounded-xl bg-bg-surface-2 hover:bg-bg-surface border border-border-subtle text-text-secondary hover:text-text-primary text-xs font-semibold transition-all"
              >
                {avatarMutation.isPending ? 'Uploading...' : '📷 Update Photo'}
              </button>
            </div>

            {/* Account Info Card */}
            <div className="p-5 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md space-y-3">
              <h3 className="text-sm font-bold text-text-primary">Account Details</h3>
              <div className="space-y-2 text-xs text-text-muted">
                <div className="flex items-center justify-between">
                  <span>Member Since</span>
                  <span className="font-semibold text-text-primary">{memberSince}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Login Method</span>
                  <span className={`font-semibold px-2 py-0.5 rounded-full border text-[10px] ${
                    isGoogleUser
                      ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                      : 'bg-bg-surface-2 text-text-secondary border-border-subtle'
                  }`}>
                    {isGoogleUser ? '🔵 Google SSO' : '🔑 Email + Password'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Email Verified</span>
                  <span className={`font-semibold ${storedUser?.isEmailVerified ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {storedUser?.isEmailVerified ? '✓ Verified' : '⚠ Unverified'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Account Status</span>
                  <span className={`font-semibold ${storedUser?.isBlocked ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {storedUser?.isBlocked ? '🚫 Blocked' : '✓ Active'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ── Right Column: Edit Forms ──────────────────────────────── */}
          <div className="lg:col-span-2 space-y-6">

            {/* Personal Information Form */}
            <motion.div
              layout
              className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md"
            >
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="text-lg font-bold text-text-primary">Personal Information</h2>
                  <p className="text-xs text-text-muted mt-0.5">
                    Update your name, phone number, and other basic details.
                  </p>
                </div>
                {!editingProfile && (
                  <button
                    type="button"
                    onClick={() => setEditingProfile(true)}
                    className="px-4 py-2 rounded-xl bg-accent-blue/10 text-accent-blue hover:bg-accent-blue/20 border border-accent-blue/20 text-xs font-semibold transition-all"
                  >
                    ✏ Edit
                  </button>
                )}
              </div>

              {editingProfile ? (
                <form onSubmit={handleProfileSave} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1.5">
                        First Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="First name"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-accent-blue transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1.5">
                        Last Name
                      </label>
                      <input
                        type="text"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Last name"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-accent-blue transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-primary mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      disabled
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2/50 border border-border-subtle text-text-muted text-sm cursor-not-allowed"
                    />
                    <p className="text-[10px] text-text-muted mt-1">Email address cannot be changed.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-primary mb-1.5">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 000-0000"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-accent-blue transition-all"
                    />
                  </div>

                  <div className="flex justify-end gap-3 pt-2 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={() => setEditingProfile(false)}
                      className="px-4 py-2 rounded-xl bg-bg-surface-2 text-text-secondary hover:text-text-primary text-xs font-medium transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={profileMutation.isPending}
                      className="px-5 py-2 rounded-xl bg-accent-blue hover:bg-accent-blue/90 text-white font-semibold text-xs transition-all shadow-md flex items-center gap-2 disabled:opacity-50"
                    >
                      {profileMutation.isPending ? 'Saving...' : '✓ Save Changes'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InfoRow label="First Name" value={firstName || '—'} />
                    <InfoRow label="Last Name"  value={lastName  || '—'} />
                  </div>
                  <InfoRow label="Email Address" value={email || '—'} />
                  <InfoRow label="Phone Number"  value={phone  || '—'} />
                </div>
              )}
            </motion.div>

            {/* Change Password Section */}
            {!isGoogleUser && (
              <div className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-lg font-bold text-text-primary">Security & Password</h2>
                    <p className="text-xs text-text-muted mt-0.5">
                      Change your login password. Must be at least 8 characters.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPassSection((v) => !v)}
                    className={`px-4 py-2 rounded-xl border text-xs font-semibold transition-all ${
                      showPassSection
                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/20 hover:bg-rose-500/20'
                        : 'bg-accent-blue/10 text-accent-blue border-accent-blue/20 hover:bg-accent-blue/20'
                    }`}
                  >
                    {showPassSection ? '✕ Cancel' : '🔑 Change Password'}
                  </button>
                </div>

                {showPassSection && (
                  <form onSubmit={handlePasswordChange} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1.5">
                        Current Password
                      </label>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Enter your current password"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-accent-blue transition-all"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-text-primary mb-1.5">
                          New Password
                        </label>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Minimum 8 characters"
                          required
                          minLength={8}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-accent-blue transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-text-primary mb-1.5">
                          Confirm New Password
                        </label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat new password"
                          required
                          className="w-full px-3.5 py-2.5 rounded-xl bg-bg-surface-2 border border-border-subtle text-text-primary text-sm focus:outline-none focus:border-accent-blue transition-all"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-2 border-t border-border-subtle">
                      <button
                        type="submit"
                        disabled={passwordMutation.isPending}
                        className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-all shadow-md flex items-center gap-2 disabled:opacity-50"
                      >
                        {passwordMutation.isPending ? 'Updating...' : '🔑 Update Password'}
                      </button>
                    </div>
                  </form>
                )}

                {!showPassSection && (
                  <div className="flex items-center gap-3 p-4 rounded-xl bg-bg-surface-2 border border-border-subtle">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center text-sm font-bold flex-shrink-0">
                      🔒
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-text-primary">Password Protected</p>
                      <p className="text-[10px] text-text-muted mt-0.5">
                        Your account is protected with a password. Click "Change Password" to update it.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {isGoogleUser && (
              <div className="p-6 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
                <h2 className="text-lg font-bold text-text-primary mb-2">Security & Login</h2>
                <div className="flex items-center gap-3 p-4 rounded-xl bg-blue-500/5 border border-blue-500/20">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center text-sm font-bold flex-shrink-0">
                    🔵
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-text-primary">Signed in via Google</p>
                    <p className="text-[10px] text-text-muted mt-0.5">
                      Your account uses Google Single Sign-On. Password management is handled through your Google account.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <NetworkCard />

            {/* Complaints Quick Link */}
            <div className="p-5 rounded-2xl bg-bg-surface-1 border border-border-subtle shadow-md">
              <h2 className="text-sm font-bold text-text-primary mb-3">Support & Dispute Resolution</h2>
              <div className="flex items-center gap-4">
                <div className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-400 flex items-center justify-center font-bold text-lg flex-shrink-0">
                  🛡
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-text-primary">Complaint & Dispute Resolution</p>
                  <p className="text-[10px] text-text-muted mt-0.5">
                    Report inappropriate accounts or submit a dispute for Admin review.
                  </p>
                </div>
                <a
                  href="/complaints"
                  className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 text-xs font-semibold transition-all whitespace-nowrap"
                >
                  View Complaints
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
};

// ─── Info Row (read-only display) ────────────────────────────────────────────

const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-1">{label}</p>
    <p className="text-sm font-medium text-text-primary">{value}</p>
  </div>
);

export default UserProfilePage;
