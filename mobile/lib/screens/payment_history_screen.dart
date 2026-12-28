import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'dart:convert';
import '../shared/widgets/load_error_view.dart';
import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';
import '../providers/chat_inbox_provider.dart';
import 'dart:async';
import 'booking_payments_screen.dart';
import '../services/chat_socket_service.dart';

// ══════════════════════════════════════════════════════════════════════════════
//  EasyKhata-Style Payment Ledger (FR-10)
//  Shows: To Receive / To Send summary  +  People & Payments list
//  Escrow Release: Payer can release funds to payee with real-time notification
// ══════════════════════════════════════════════════════════════════════════════

class PaymentHistoryScreen extends StatefulWidget {
  const PaymentHistoryScreen({super.key});

  @override
  State<PaymentHistoryScreen> createState() => _PaymentHistoryScreenState();
}

class _PaymentHistoryScreenState extends State<PaymentHistoryScreen>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  StreamSubscription? _bookingSub;
  Timer? _liveRefresh;
  List<dynamic> _payments = [];
  Map<String, dynamic> _summary = {'toReceive': 0, 'toSend': 0};
  bool _isLoading = true;
  bool _loadFailed = false;
  StreamSubscription? _paymentSub;

  @override
  void initState() {
    super.initState();
    _fetchPayments();
    
    // Live: payments change the totals and history; booking changes
    // (accepted, cancelled, completed) change what is still owed.
    final inboxProv = context.read<ChatInboxProvider>();
    _paymentSub = inboxProv.socketService.onPaymentUpdate.listen((_) => _scheduleLiveRefresh());
    _bookingSub = ChatSocketService.instance.onBookingUpdate.listen((_) => _scheduleLiveRefresh());
    WidgetsBinding.instance.addObserver(this);
  }

  /// Several events often arrive together; refresh once, quietly.
  void _scheduleLiveRefresh() {
    _liveRefresh?.cancel();
    _liveRefresh = Timer(const Duration(milliseconds: 400), () {
      if (mounted) _fetchPayments(silent: true);
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _scheduleLiveRefresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _liveRefresh?.cancel();
    _paymentSub?.cancel();
    _bookingSub?.cancel();
    super.dispose();
  }

  /// [silent] refreshes in the background, keeping the current list on screen.
  Future<void> _fetchPayments({bool silent = false}) async {
    if (!silent) setState(() => _isLoading = true);
    try {
      final res = await ApiClient.get('/payments/history');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        _loadFailed = false;
        _payments = data['data'] ?? [];
        _summary = {
          // Prefer the accurate money states; fall back for older servers.
          'toReceive': (data['summary']?['inEscrow'] ?? data['summary']?['toReceive'] ?? 0).toDouble(),
          'toSend': (data['summary']?['owed'] ?? data['summary']?['toSend'] ?? 0).toDouble(),
          'received': (data['summary']?['received'] ?? 0).toDouble(),
          'paid': (data['summary']?['paid'] ?? 0).toDouble(),
        };
      } else {
        _loadFailed = true;
      }
    } catch (e) {
      _loadFailed = true;
      debugPrint("Error fetching payments: $e");
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  String _formatAmount(dynamic amount) {
    final num val = amount is num ? amount : (num.tryParse(amount.toString()) ?? 0);
    return val.toStringAsFixed(val.truncateToDouble() == val ? 0 : 1);
  }

  String _formatDate(String? dateStr) {
    if (dateStr == null || dateStr.isEmpty) return '';
    try {
      final d = DateTime.parse(dateStr).toLocal();
      final now = DateTime.now();
      final diff = now.difference(d);
      if (diff.inDays == 0) return 'Today • ${_timeStr(d)}';
      if (diff.inDays == 1) return 'Yesterday • ${_timeStr(d)}';
      return '${_weekday(d.weekday)}, ${_monthStr(d.month)} ${d.day} • ${_timeStr(d)}';
    } catch (_) {
      return dateStr.split('T').first;
    }
  }

  String _timeStr(DateTime d) {
    final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
    final m = d.minute.toString().padLeft(2, '0');
    final ampm = d.hour < 12 ? 'AM' : 'PM';
    return '$h:$m $ampm';
  }

  String _weekday(int w) {
    const days = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return days[w];
  }

  String _monthStr(int m) {
    const months = [
      '',
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    return months[m];
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    final myId = auth.user?['id']?.toString() ??
        auth.user?['_id']?.toString() ??
        '';

    final toReceive = (_summary['toReceive'] ?? 0).toDouble();
    final toSend = (_summary['toSend'] ?? 0).toDouble();

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: Colors.white, size: 18),
          onPressed: () => Navigator.canPop(context) ? Navigator.pop(context) : null,
        ),
        title: Text(
          'Payments',
          style: GoogleFonts.outfit(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: Colors.white,
          ),
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: AppColors.textMuted),
            onPressed: _fetchPayments,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(
              child: CircularProgressIndicator(color: AppColors.primaryBlue))
          : RefreshIndicator(
              color: AppColors.primaryBlue,
              onRefresh: _fetchPayments,
              child: CustomScrollView(
                slivers: [
                  // ── Summary Cards (EasyKhata style) ──────────────────────
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                      child: Row(
                        children: [
                          Expanded(
                            child: _SummaryCard(
                              label: 'Coming to you',
                              amount: 'Rs ${_formatAmount(toReceive)}',
                              subLabel: 'In escrow · Rs ${_formatAmount(_summary['received'] ?? 0)} received',
                              amountColor: AppColors.greenPositive,
                              icon: Icons.arrow_downward_rounded,
                              iconBg: const Color(0xFF0D3B2E),
                              iconColor: AppColors.greenPositive,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: _SummaryCard(
                              label: 'You still owe',
                              amount: 'Rs ${_formatAmount(toSend)}',
                              subLabel: 'Rs ${_formatAmount(_summary['paid'] ?? 0)} paid so far',
                              amountColor: AppColors.redNegative,
                              icon: Icons.arrow_upward_rounded,
                              iconBg: const Color(0xFF3B1717),
                              iconColor: AppColors.redNegative,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                  // ── Escrow Info Banner ────────────────────────────────────
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 10),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: [
                              const Color(0xFF6366F1).withValues(alpha: 0.15),
                              const Color(0xFF8B5CF6).withValues(alpha: 0.08),
                            ],
                          ),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                              color:
                                  const Color(0xFF6366F1).withValues(alpha: 0.3)),
                        ),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                color: const Color(0xFF6366F1).withValues(alpha: 0.2),
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(Icons.shield_outlined,
                                  color: Color(0xFF818CF8), size: 16),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Escrow Protected',
                                      style: GoogleFonts.outfit(
                                          color: const Color(0xFFA5B4FC),
                                          fontSize: 12,
                                          fontWeight: FontWeight.bold)),
                                  Text(
                                    'Funds are held securely until you release them after service completion.',
                                    style: GoogleFonts.outfit(
                                        color: AppColors.textMuted,
                                        fontSize: 11),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),

                  // ── Section Header ────────────────────────────────────────
                  SliverToBoxAdapter(
                    child: Padding(
                      padding:
                          const EdgeInsets.fromLTRB(16, 20, 16, 4),
                      child: Text(
                        'People & Payments',
                        style: GoogleFonts.outfit(
                          color: Colors.white,
                          fontSize: 17,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),

                  // ── Payment List ──────────────────────────────────────────
                  _payments.isEmpty
                      ? SliverFillRemaining(
                          child: _loadFailed
                              ? LoadErrorView(title: "Couldn't load your payments", onRetry: _fetchPayments)
                              : _EmptyState(),
                        )
                      : SliverList(
                          delegate: SliverChildBuilderDelegate(
                            (context, index) {
                              final pay = _payments[index];
                              final payer = pay['payer'] ?? {};
                              final payee = pay['payee'] ?? {};
                              final booking = pay['booking'] ?? {};
                              final status = pay['status'] ?? 'unknown';
                              final amount =
                                  (pay['amount'] ?? 0).toDouble();

                              final amIPayer = (payer['_id']?.toString() ==
                                  myId);
                              final otherParty =
                                  amIPayer ? payee : payer;
                              final otherName =
                                  otherParty['fullName'] ??
                                      (amIPayer ? 'Photographer' : 'Client');
                              final otherAvatar =
                                  otherParty['avatar']?.toString() ?? '';
                              final eventType =
                                  booking['eventType'] ?? 'Photography Session';
                              final dateStr =
                                  pay['createdAt']?.toString() ?? '';

                              // Direction label & color
                              String dirLabel;
                              Color dirColor;

                              if (status == 'released' || status == 'paid' || status == 'held_in_escrow') {
                                dirLabel = amIPayer ? 'Paid' : 'Received';
                                dirColor = AppColors.textMuted;
                              } else if (status == 'unpaid') {
                                dirLabel = amIPayer
                                    ? "You'll Send"
                                    : "You'll Receive";
                                dirColor = amIPayer
                                    ? AppColors.redNegative
                                    : AppColors.greenPositive;
                              } else {
                                dirLabel = status.replaceAll('_', ' ');
                                dirColor = AppColors.textMuted;
                              }

                              return GestureDetector(
                                onTap: () {
                                  Navigator.push(
                                    context,
                                    MaterialPageRoute(
                                      builder: (_) => BookingPaymentsScreen(
                                        bookingId: booking['_id']?.toString() ?? '',
                                        agreedPrice: (booking['agreedPrice'] ?? booking['totalAmount'] ?? 0).toDouble(),
                                        otherPartyName: otherName,
                                        otherPartyId: otherParty['_id']?.toString() ?? '',
                                        isPayer: amIPayer,
                                      ),
                                    ),
                                  ).then((_) => _fetchPayments(silent: true));
                                },
                                child: _PaymentTile(
                                  key: ValueKey(pay['_id']),
                                  avatarUrl: otherAvatar,
                                  name: otherName,
                                  eventType: eventType,
                                  dateLabel: _formatDate(dateStr),
                                  amount: _formatAmount(amount),
                                  dirLabel: dirLabel,
                                  dirColor: dirColor,
                                  status: status,
                                ),
                              );
                            },
                            childCount: _payments.length,
                          ),
                        ),

                  const SliverToBoxAdapter(child: SizedBox(height: 32)),
                ],
              ),
            ),
    );
  }
}

// ═══════════════════════════════════════════════════════════
//  Summary Card Widget
// ═══════════════════════════════════════════════════════════
class _SummaryCard extends StatelessWidget {
  final String label;
  final String amount;
  final String subLabel;
  final Color amountColor;
  final IconData icon;
  final Color iconBg;
  final Color iconColor;

  const _SummaryCard({
    required this.label,
    required this.amount,
    required this.subLabel,
    required this.amountColor,
    required this.icon,
    required this.iconBg,
    required this.iconColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: iconBg,
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: iconColor, size: 16),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  label,
                  style: GoogleFonts.outfit(
                    color: AppColors.textMuted,
                    fontSize: 11,
                  ),
                  maxLines: 2,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            amount,
            style: GoogleFonts.outfit(
              color: amountColor,
              fontSize: 20,
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            subLabel,
            style:
                GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 11),
          ),
        ],
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════
//  Payment Tile Widget
// ═══════════════════════════════════════════════════════════
class _PaymentTile extends StatelessWidget {
  final String avatarUrl;
  final String name;
  final String eventType;
  final String dateLabel;
  final String amount;
  final String dirLabel;
  final Color dirColor;
  final String status;

  const _PaymentTile({
    super.key,
    required this.avatarUrl,
    required this.name,
    required this.eventType,
    required this.dateLabel,
    required this.amount,
    required this.dirLabel,
    required this.dirColor,
    required this.status,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 2),
      decoration: BoxDecoration(
        color: AppColors.surface1,
        border: Border(bottom: BorderSide(color: AppColors.border, width: 0.5)),
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 14),
            child: Row(
              children: [
                // Avatar
                CircleAvatar(
                  radius: 22,
                  backgroundColor: AppColors.surface2,
                  backgroundImage:
                      avatarUrl.isNotEmpty ? NetworkImage(avatarUrl) : null,
                  child: avatarUrl.isEmpty
                      ? Text(
                          name.isNotEmpty ? name[0].toUpperCase() : '?',
                          style: GoogleFonts.outfit(
                              color: Colors.white,
                              fontWeight: FontWeight.bold),
                        )
                      : null,
                ),
                const SizedBox(width: 12),
                // Details
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name,
                        style: GoogleFonts.outfit(
                            color: Colors.white,
                            fontSize: 15,
                            fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        eventType,
                        style: GoogleFonts.outfit(
                            color: AppColors.textMuted, fontSize: 12),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        dateLabel,
                        style: GoogleFonts.outfit(
                            color: AppColors.textMuted, fontSize: 11),
                      ),
                    ],
                  ),
                ),
                // Amount + Direction
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      'Rs $amount',
                      style: GoogleFonts.outfit(
                          color: dirColor,
                          fontSize: 15,
                          fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      dirLabel,
                      style: GoogleFonts.outfit(
                          color: dirColor, fontSize: 11),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════
//  Empty State Widget
// ═══════════════════════════════════════════════════════════
class _EmptyState extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: AppColors.surface1,
              shape: BoxShape.circle,
              border: Border.all(color: AppColors.border),
            ),
            child: const Icon(Icons.account_balance_wallet_outlined,
                size: 48, color: AppColors.textMuted),
          ),
          const SizedBox(height: 20),
          Text('No Payments Yet',
              style: GoogleFonts.outfit(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: AppColors.textPrimary)),
          const SizedBox(height: 8),
          Text(
            'Your payment ledger is empty.\nPayments appear here after a booking is confirmed.',
            textAlign: TextAlign.center,
            style:
                GoogleFonts.outfit(fontSize: 13, color: AppColors.textMuted),
          ),
        ],
      ),
    );
  }
}
