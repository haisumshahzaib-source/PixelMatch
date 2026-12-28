/**
 * NotificationsPage — Notification Centre (FR-11)
 *
 * Features:
 * - Full list of all notifications (bookings, payments, messages, etc.)
 * - Mark as read individually or all at once
 * - Type-based icons and color coding
 * - Relative time display
 * - Unread count badge
 */

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '@/components/layout/AppShell';
import { getNotifications, markNotificationRead, markAllRead } from '@/api/notification.api';

// ─── Type Config ──────────────────────────────────────────────────────────────

const TYPE_CONFIG: Record<string, { icon: string; color: string; bg: string }> = {
  booking_request:     { icon: '📅', color: 'text-amber-400',   bg: 'bg-amber-400/10' },
  booking_accepted:    { icon: '✅', color: 'text-emerald-400', bg: 'bg-emerald-400/10' },
  booking_rejected:    { icon: '❌', color: 'text-red-400',     bg: 'bg-red-400/10' },
  booking_completed:   { icon: '🎉', color: 'text-accent-blue', bg: 'bg-accent-blue/10' },
  payment_received:    { icon: '💰', color: 'text-emerald-400', bg: 'bg-emerald-400/10' },
  escrow_released:     { icon: '🔓', color: 'text-accent-blue', bg: 'bg-accent-blue/10' },
  new_message:         { icon: '💬', color: 'text-violet-400',  bg: 'bg-violet-400/10' },
  review_received:     { icon: '⭐', color: 'text-amber-400',   bg: 'bg-amber-400/10' },
  freelancer_invite:   { icon: '👥', color: 'text-indigo-400',  bg: 'bg-indigo-400/10' },
  verification_update: { icon: '🛡️', color: 'text-accent-blue', bg: 'bg-accent-blue/10' },
  complaint_filed:     { icon: '⚠️', color: 'text-red-400',     bg: 'bg-red-400/10' },
};

const getTypeConfig = (type: string) =>
  TYPE_CONFIG[type] || { icon: '🔔', color: 'text-text-secondary', bg: 'bg-bg-surface-2' };

// ─── Relative time helper ─────────────────────────────────────────────────────

const relativeTime = (dateStr: string): string => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins  < 1)   return 'Just now';
  if (mins  < 60)  return `${mins}m ago`;
  if (hours < 24)  return `${hours}h ago`;
  if (days  < 7)   return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString('en-PK', { month: 'short', day: 'numeric' });
};

// ─── Demo Data ────────────────────────────────────────────────────────────────

/*
  { _id: 'n1', type: 'booking_request',   title: 'New Booking Request',    body: 'Ahmed Raza wants to book you for a Wedding Photography session on March 22.',   isRead: false, createdAt: new Date(Date.now() - 1800000).toISOString() },
  { _id: 'n2', type: 'payment_received',  title: 'Payment Received',       body: 'Rs. 45,000 has been deposited into escrow for your Commercial Product Shoot.',   isRead: false, createdAt: new Date(Date.now() - 3600000).toISOString() },
  { _id: 'n3', type: 'new_message',       title: 'New Message from Sara Khan', body: 'Hi! Can we discuss the mood board for the fashion shoot next week?',          isRead: false, createdAt: new Date(Date.now() - 7200000).toISOString() },
  { _id: 'n4', type: 'review_received',   title: 'New Review Posted',      body: 'Bilal Chaudhry left you a 5-star review: "Super professional commercial shoot!"', isRead: true,  createdAt: new Date(Date.now() - 86400000).toISOString() },
  { _id: 'n5', type: 'booking_completed', title: 'Booking Completed',      body: 'Your session "Corporate Event Photography" has been marked as completed.',         isRead: true,  createdAt: new Date(Date.now() - 172800000).toISOString() },
  { _id: 'n6', type: 'verification_update', title: 'Profile Verified! 🎉', body: 'Congratulations! Your photographer profile has been verified. You now appear in search results.', isRead: true, createdAt: new Date(Date.now() - 259200000).toISOString() },
  { _id: 'n7', type: 'freelancer_invite', title: 'Freelancer Accepted Invite', body: 'Hassan Mirza has accepted your invitation to assist on the Fashion Shoot.',   isRead: true,  createdAt: new Date(Date.now() - 345600000).toISOString() },
  { _id: 'n8', type: 'escrow_released',   title: 'Funds Released',         body: 'Rs. 120,000 has been released from escrow for Wedding Photography. Funds are now available.', isRead: true, createdAt: new Date(Date.now() - 432000000).toISOString() },
*/

// ─── Main Component ───────────────────────────────────────────────────────────

export const NotificationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: getNotifications,
  });

  const markReadMutation = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: markAllRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const filtered = filter === 'unread'
    ? notifications.filter((n) => !n.isRead)
    : notifications;

  return (
    <AppShell>
      <div className="w-full max-w-3xl mx-auto flex flex-col gap-6 pb-16">

        {/* ── Header ── */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-h1 font-bold text-text-primary">Notifications</h1>
            <p className="text-body-sm text-text-muted mt-1">
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up!'}
            </p>
          </div>
          {unreadCount > 0 && (
            <button
              onClick={() => markAllMutation.mutate()}
              disabled={markAllMutation.isPending}
              className="text-accent-blue text-body-sm font-semibold hover:underline disabled:opacity-60 transition-opacity"
            >
              Mark all as read
            </button>
          )}
        </div>

        {/* ── Filter Tabs ── */}
        <div className="flex items-center gap-2">
          {(['all', 'unread'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-body-sm font-semibold transition-all capitalize ${
                filter === f
                  ? 'bg-accent-blue text-white shadow-md shadow-accent-blue/30'
                  : 'bg-bg-surface border border-border-subtle text-text-muted hover:text-text-primary'
              }`}
            >
              {f}
              {f === 'unread' && unreadCount > 0 && (
                <span className={`px-2 py-0.5 rounded-full text-label font-bold ${filter === 'unread' ? 'bg-white/20' : 'bg-red-500 text-white'}`}>
                  {unreadCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Notification List ── */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-2 border-accent-blue border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-bg-surface border border-border-subtle rounded-2xl p-16 text-center"
          >
            <p className="text-4xl mb-3">🔔</p>
            <p className="text-body font-semibold text-text-primary">No notifications</p>
            <p className="text-caption text-text-muted mt-1">
              {filter === 'unread' ? 'All notifications have been read.' : "You're all caught up!"}
            </p>
          </motion.div>
        ) : (
          <div className="bg-bg-surface border border-border-subtle rounded-2xl overflow-hidden divide-y divide-border-subtle">
            <AnimatePresence>
              {filtered.map((notif, idx) => {
                const cfg = getTypeConfig(notif.type);
                return (
                  <motion.div
                    key={notif._id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    onClick={() => !notif.isRead && markReadMutation.mutate(notif._id)}
                    className={`flex items-start gap-4 p-5 transition-colors cursor-pointer ${
                      notif.isRead
                        ? 'hover:bg-bg-surface-2'
                        : 'bg-accent-blue/5 hover:bg-accent-blue/8 border-l-2 border-l-accent-blue'
                    }`}
                  >
                    {/* Icon */}
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 text-xl ${cfg.bg}`}>
                      {cfg.icon}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className={`text-body-sm font-semibold ${notif.isRead ? 'text-text-secondary' : 'text-text-primary'}`}>
                          {notif.title}
                        </p>
                        <span className="text-caption text-text-muted flex-shrink-0">
                          {relativeTime(notif.createdAt)}
                        </span>
                      </div>
                      <p className="text-caption text-text-muted mt-1 leading-relaxed line-clamp-2">
                        {notif.body}
                      </p>
                    </div>

                    {/* Unread dot */}
                    {!notif.isRead && (
                      <div className="w-2.5 h-2.5 rounded-full bg-accent-blue flex-shrink-0 mt-1.5" />
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

      </div>
    </AppShell>
  );
};

export default NotificationsPage;
