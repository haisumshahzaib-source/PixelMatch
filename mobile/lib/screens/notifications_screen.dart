import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'dart:async';
import 'dart:convert';
import '../services/chat_socket_service.dart';
import '../core/network/api_client.dart';
import 'bookings_screen.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Design System Constants (Matches Modern Dark Theme)
// ─────────────────────────────────────────────────────────────────────────────
class _NS {
  static const bg        = Color(0xFF0D0D11);
  static const card      = Color(0xFF16161E);
  static const cardUnread= Color(0xFF1E1E2C);
  static const border    = Color(0xFF262636);
  static const primary   = Color(0xFF7C3AED); // Deep vibrant purple accent
  static const secondary = Color(0xFF252536);
  static const text      = Color(0xFFF3F4F6);
  static const sub       = Color(0xFF9CA3AF);
}

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> with WidgetsBindingObserver {
  StreamSubscription? _notificationSub;
  List<dynamic> _notifications = [];
  int _unreadCount = 0;
  bool _isLoading = true;
  String _activeTab = 'All'; // 'All' or 'Unread'

  @override
  void initState() {
    super.initState();
    _fetchNotifications();
    // Live: new notifications appear at the top without pulling down.
    _notificationSub = ChatSocketService.instance.onNotification.listen((_) => _fetchNotifications(silent: true));
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _fetchNotifications(silent: true);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _notificationSub?.cancel();
    super.dispose();
  }

  /// [silent] refreshes in the background without the full-screen spinner.
  Future<void> _fetchNotifications({bool silent = false}) async {
    if (!mounted) return;
    if (!silent) setState(() => _isLoading = true);

    try {
      final res = await ApiClient.get('/notifications');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data['success'] == true) {
          setState(() {
            _notifications = data['data'] ?? [];
            _unreadCount = data['unreadCount'] ?? 0;
          });
        }
      }
    } catch (e) {
      debugPrint("Error fetching notifications: $e");
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  // ── CRUD Update: Mark Single as Read ───────────────────────────────────────
  Future<void> _markAsRead(String notifId) async {
    try {
      final res = await ApiClient.patch('/notifications/$notifId/read', {});
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        setState(() {
          _unreadCount = data['unreadCount'] ?? (_unreadCount > 0 ? _unreadCount - 1 : 0);
          final idx = _notifications.indexWhere((n) => (n['_id'] ?? n['id']) == notifId);
          if (idx != -1) {
            _notifications[idx]['isRead'] = true;
          }
        });
      }
    } catch (e) {
      debugPrint("Error marking notification read: $e");
    }
  }

  // ── CRUD Update: Mark All as Read ─────────────────────────────────────────
  Future<void> _markAllAsRead() async {
    try {
      final res = await ApiClient.patch('/notifications/read-all', {});
      if (res.statusCode == 200) {
        setState(() {
          _unreadCount = 0;
          for (var n in _notifications) {
            n['isRead'] = true;
          }
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('All notifications marked as read!'),
              backgroundColor: Colors.green,
            ),
          );
        }
      }
    } catch (e) {
      debugPrint("Error marking all read: $e");
    }
  }

  // ── CRUD Delete: Delete Single Notification ───────────────────────────────
  Future<void> _deleteNotification(String notifId) async {
    try {
      final res = await ApiClient.delete('/notifications/$notifId');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        setState(() {
          _notifications.removeWhere((n) => (n['_id'] ?? n['id']) == notifId);
          _unreadCount = data['unreadCount'] ?? _unreadCount;
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Notification deleted.'),
              backgroundColor: _NS.secondary,
              duration: Duration(seconds: 2),
            ),
          );
        }
      }
    } catch (e) {
      debugPrint("Error deleting notification: $e");
    }
  }

  // ── CRUD Delete: Clear All Notifications ─────────────────────────────────
  Future<void> _clearAllNotifications() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: _NS.card,
        title: Text('Clear All Notifications?',
            style: GoogleFonts.outfit(color: _NS.text, fontWeight: FontWeight.bold)),
        content: Text('This will permanently delete all notifications from your account.',
            style: GoogleFonts.outfit(color: _NS.sub)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text('Cancel', style: GoogleFonts.outfit(color: _NS.sub)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.redAccent),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text('Clear All', style: GoogleFonts.outfit(color: Colors.white)),
          ),
        ],
      ),
    );

    if (confirm != true) return;

    try {
      final res = await ApiClient.delete('/notifications/clear-all');
      if (res.statusCode == 200) {
        setState(() {
          _notifications.clear();
          _unreadCount = 0;
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('All notifications cleared from MongoDB!'),
              backgroundColor: Colors.redAccent,
            ),
          );
        }
      }
    } catch (e) {
      debugPrint("Error clearing notifications: $e");
    }
  }

  List<dynamic> get _displayedNotifications {
    if (_activeTab == 'Unread') {
      return _notifications.where((n) => n['isRead'] != true).toList();
    }
    return _notifications;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _NS.bg,
      appBar: AppBar(
        backgroundColor: _NS.bg,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: _NS.text, size: 20),
          onPressed: () => Navigator.pop(context),
        ),
        title: Row(
          children: [
            Text(
              'Notifications',
              style: GoogleFonts.outfit(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: _NS.text,
              ),
            ),
            if (_unreadCount > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: _NS.primary,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  '$_unreadCount',
                  style: GoogleFonts.outfit(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: Colors.white,
                  ),
                ),
              ),
            ],
          ],
        ),
        actions: [
          if (_notifications.isNotEmpty)
            PopupMenuButton<String>(
              icon: const Icon(Icons.more_vert, color: _NS.sub),
              color: _NS.card,
              onSelected: (val) {
                if (val == 'read_all') _markAllAsRead();
                if (val == 'clear_all') _clearAllNotifications();
              },
              itemBuilder: (ctx) => [
                PopupMenuItem(
                  value: 'read_all',
                  child: Row(
                    children: [
                      const Icon(Icons.done_all, color: Colors.greenAccent, size: 18),
                      const SizedBox(width: 10),
                      Text('Mark all as read',
                          style: GoogleFonts.outfit(color: _NS.text)),
                    ],
                  ),
                ),
                PopupMenuItem(
                  value: 'clear_all',
                  child: Row(
                    children: [
                      const Icon(Icons.delete_sweep, color: Colors.redAccent, size: 18),
                      const SizedBox(width: 10),
                      Text('Clear all notifications',
                          style: GoogleFonts.outfit(color: Colors.redAccent)),
                    ],
                  ),
                ),
              ],
            ),
        ],
      ),
      body: Column(
        children: [
          // Filter Tabs
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                _buildFilterChip('All', _notifications.length),
                const SizedBox(width: 8),
                _buildFilterChip('Unread', _unreadCount),
                const Spacer(),
                TextButton.icon(
                  icon: const Icon(Icons.refresh, size: 16, color: _NS.sub),
                  label: Text('Refresh',
                      style: GoogleFonts.outfit(color: _NS.sub, fontSize: 13)),
                  onPressed: _fetchNotifications,
                )
              ],
            ),
          ),
          const Divider(color: _NS.border, height: 1),

          // Main Notifications List
          Expanded(
            child: RefreshIndicator(
              color: _NS.primary,
              backgroundColor: _NS.card,
              onRefresh: _fetchNotifications,
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator(color: _NS.primary))
                  : _displayedNotifications.isEmpty
                      ? _buildEmptyState()
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _displayedNotifications.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 10),
                          itemBuilder: (context, idx) {
                            final notif = _displayedNotifications[idx];
                            return _buildNotificationCard(notif);
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFilterChip(String label, int count) {
    final isSelected = _activeTab == label;
    return GestureDetector(
      onTap: () => setState(() => _activeTab = label),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        decoration: BoxDecoration(
          color: isSelected ? _NS.primary : _NS.card,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: isSelected ? _NS.primary : _NS.border),
        ),
        child: Row(
          children: [
            Text(
              label,
              style: GoogleFonts.outfit(
                fontSize: 13,
                fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                color: isSelected ? Colors.white : _NS.sub,
              ),
            ),
            if (count > 0) ...[
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: isSelected ? Colors.white24 : _NS.secondary,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  '$count',
                  style: GoogleFonts.outfit(
                    fontSize: 11,
                    fontWeight: FontWeight.bold,
                    color: isSelected ? Colors.white : _NS.sub,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyState() {
    return SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      child: Container(
        height: MediaQuery.of(context).size.height * 0.55,
        alignment: Alignment.center,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: _NS.card,
                shape: BoxShape.circle,
                border: Border.all(color: _NS.border),
              ),
              child: const Icon(Icons.notifications_off_outlined,
                  size: 48, color: _NS.sub),
            ),
            const SizedBox(height: 16),
            Text(
              _activeTab == 'Unread' ? 'No Unread Notifications' : 'No Notifications Yet',
              style: GoogleFonts.outfit(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: _NS.text,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'Your booking requests, status updates, and messages will appear here.',
              textAlign: TextAlign.center,
              style: GoogleFonts.outfit(fontSize: 13, color: _NS.sub),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNotificationCard(Map<String, dynamic> notif) {
    final notifId = (notif['_id'] ?? notif['id']).toString();
    final isRead = notif['isRead'] == true;
    final title = notif['title'] ?? 'Notification';
    final body = notif['body'] ?? '';
    final type = notif['type'] ?? 'system';
    
    final sender = notif['sender'] as Map<String, dynamic>? ?? {};
    final senderName = sender['fullName'] ?? 'PixelMatch System';
    final senderAvatar = sender['avatar'] ?? '';

    DateTime? createdAt;
    if (notif['createdAt'] != null) {
      try {
        createdAt = DateTime.parse(notif['createdAt'].toString());
      } catch (_) {}
    }

    final timeAgo = createdAt != null
        ? DateFormat('MMM d • h:mm a').format(createdAt)
        : 'Recently';

    final subtitleText = senderName != 'PixelMatch System'
        ? '$senderName • $timeAgo'
        : timeAgo;

    return Dismissible(
      key: Key(notifId),
      direction: DismissDirection.endToStart,
      background: Container(
        alignment: Alignment.centerRight,
        padding: const EdgeInsets.only(right: 20),
        decoration: BoxDecoration(
          color: Colors.redAccent.shade400,
          borderRadius: BorderRadius.circular(14),
        ),
        child: const Icon(Icons.delete_outline, color: Colors.white, size: 24),
      ),
      onDismissed: (_) => _deleteNotification(notifId),
      child: GestureDetector(
        onTap: () {
          if (!isRead) _markAsRead(notifId);
          if (type.toString().startsWith('booking_')) {
            Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const BookingsScreen()),
            );
          }
        },
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: isRead ? _NS.card : _NS.cardUnread,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: isRead ? _NS.border : _NS.primary.withValues(alpha: 0.5),
              width: isRead ? 0.8 : 1.2,
            ),
            boxShadow: isRead
                ? []
                : [
                    BoxShadow(
                      color: _NS.primary.withValues(alpha: 0.15),
                      blurRadius: 10,
                      offset: const Offset(0, 4),
                    )
                  ],
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Sender avatar or Type icon
              CircleAvatar(
                radius: 20,
                backgroundColor: _NS.secondary,
                backgroundImage: senderAvatar.isNotEmpty
                    ? NetworkImage(senderAvatar)
                    : null,
                child: senderAvatar.isEmpty
                    ? _getNotificationIcon(type)
                    : null,
              ),
              const SizedBox(width: 12),

              // Title & Body
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.outfit(
                              fontSize: 14,
                              fontWeight: isRead ? FontWeight.w600 : FontWeight.bold,
                              color: _NS.text,
                            ),
                          ),
                        ),
                        if (!isRead)
                          Container(
                            width: 8,
                            height: 8,
                            margin: const EdgeInsets.only(left: 6),
                            decoration: const BoxDecoration(
                              color: _NS.primary,
                              shape: BoxShape.circle,
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      body,
                      style: GoogleFonts.outfit(
                        fontSize: 13,
                        color: isRead ? _NS.sub : Colors.grey.shade300,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      subtitleText,
                      style: GoogleFonts.outfit(fontSize: 11, color: _NS.sub),
                    ),
                  ],
                ),
              ),

              // Delete X Button
              IconButton(
                icon: const Icon(Icons.close, size: 16, color: _NS.sub),
                onPressed: () => _deleteNotification(notifId),
                tooltip: 'Delete Notification',
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _getNotificationIcon(String type) {
    IconData icon;
    Color color;

    switch (type) {
      case 'booking_request':
        icon = Icons.calendar_month;
        color = Colors.amber;
        break;
      case 'booking_accepted':
        icon = Icons.check_circle;
        color = Colors.green;
        break;
      case 'booking_rejected':
        icon = Icons.cancel;
        color = Colors.redAccent;
        break;
      case 'payment_escrow_held':
      case 'payment_released':
        icon = Icons.account_balance_wallet;
        color = Colors.blueAccent;
        break;
      case 'review_received':
        icon = Icons.star;
        color = Colors.amber;
        break;
      default:
        icon = Icons.notifications;
        color = _NS.primary;
        break;
    }

    return Icon(icon, size: 20, color: color);
  }
}
