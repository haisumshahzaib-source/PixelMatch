import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'dart:convert';
import 'dart:async';
import 'package:provider/provider.dart';
import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/display_format.dart';
import '../providers/chat_inbox_provider.dart';
import '../services/stripe_payment_service.dart';
import '../services/chat_socket_service.dart';
import '../shared/widgets/load_error_view.dart';

/// Money summary for one booking, as computed by the server
/// (GET /payments/booking/:id -> balance).
class BookingBalance {
  final double agreed, paid, inEscrow, released, refunded, remaining;
  final bool isFullyPaid;
  final int percentPaid;

  const BookingBalance({
    required this.agreed,
    required this.paid,
    required this.inEscrow,
    required this.released,
    required this.refunded,
    required this.remaining,
    required this.isFullyPaid,
    required this.percentPaid,
  });

  static double _d(dynamic v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;

  factory BookingBalance.fromJson(Map<String, dynamic> j) => BookingBalance(
        agreed: _d(j['agreed']),
        paid: _d(j['paid']),
        inEscrow: _d(j['inEscrow']),
        released: _d(j['released']),
        refunded: _d(j['refunded']),
        remaining: _d(j['remaining']),
        isFullyPaid: j['isFullyPaid'] == true,
        percentPaid: (j['percentPaid'] as num?)?.toInt() ?? 0,
      );

  /// Fallback for older servers that don't send `balance`.
  factory BookingBalance.fromPayments(double agreed, List<dynamic> payments) {
    double sum(Set<String> statuses) => payments
        .where((p) => statuses.contains('${p['status']}'.toLowerCase()))
        .fold(0.0, (a, p) => a + _d(p['amount']));
    final paid = sum({'held_in_escrow', 'released', 'paid'});
    final remaining = agreed > 0 ? (agreed - paid).clamp(0, double.infinity).toDouble() : 0.0;
    return BookingBalance(
      agreed: agreed,
      paid: paid,
      inEscrow: sum({'held_in_escrow'}),
      released: sum({'released', 'paid'}),
      refunded: sum({'refunded'}),
      remaining: remaining,
      isFullyPaid: agreed > 0 && remaining <= 0,
      percentPaid: agreed > 0 ? ((paid / agreed) * 100).clamp(0, 100).round() : 0,
    );
  }
}

/// Plain-language label and colour for a payment status.
({String label, Color color}) paymentStatusStyle(String status) {
  switch (status.toLowerCase()) {
    case 'held_in_escrow':
      return (label: 'Held in escrow', color: AppColors.warning);
    case 'released':
    case 'paid':
      return (label: 'Released to photographer', color: AppColors.success);
    case 'refunded':
      return (label: 'Refunded', color: AppColors.info);
    case 'pending':
    case 'unpaid':
      return (label: 'Not paid yet', color: AppColors.textSecondary);
    case 'processing':
      return (label: 'Receipt under review', color: AppColors.info);
    case 'failed':
    case 'cancelled':
      return (label: 'Failed', color: AppColors.error);
    default:
      return (label: status, color: AppColors.textSecondary);
  }
}

class BookingPaymentsScreen extends StatefulWidget {
  final String bookingId;
  final double agreedPrice;
  final String otherPartyName;
  final String otherPartyId;
  final bool isPayer;

  const BookingPaymentsScreen({
    super.key,
    required this.bookingId,
    required this.agreedPrice,
    required this.otherPartyName,
    required this.otherPartyId,
    required this.isPayer,
  });

  @override
  State<BookingPaymentsScreen> createState() => _BookingPaymentsScreenState();
}

class _BookingPaymentsScreenState extends State<BookingPaymentsScreen> with WidgetsBindingObserver {
  StreamSubscription? _bookingSub;
  List<dynamic> _payments = [];
  BookingBalance? _balance;
  bool _isLoading = true;
  bool _loadFailed = false;
  final Set<String> _busy = {};
  StreamSubscription? _paymentSub;

  @override
  void initState() {
    super.initState();
    _fetchPayments();

    // Live: any payment change for this user reloads the ledger.
    final inboxProv = context.read<ChatInboxProvider>();
    _paymentSub = inboxProv.socketService.onPaymentUpdate.listen((_) {
      if (mounted) _fetchPayments(silent: true);
    });
    _bookingSub = ChatSocketService.instance.onBookingUpdate.listen((e) {
      if (mounted && e['bookingId']?.toString() == widget.bookingId) _fetchPayments(silent: true);
    });
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) _fetchPayments(silent: true);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _paymentSub?.cancel();
    _bookingSub?.cancel();
    super.dispose();
  }

  Future<void> _fetchPayments({bool silent = false}) async {
    if (!silent) setState(() => _isLoading = true);
    try {
      final res = await ApiClient.get('/payments/booking/${widget.bookingId}');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        _payments = data['data'] ?? [];
        _balance = data['balance'] is Map
            ? BookingBalance.fromJson(Map<String, dynamic>.from(data['balance'] as Map))
            : BookingBalance.fromPayments(widget.agreedPrice, _payments);
        _loadFailed = false;
      } else {
        _loadFailed = true;
      }
    } catch (e) {
      _loadFailed = true;
      debugPrint("Error fetching booking payments: $e");
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  String _msg(String body, String fallback) {
    try {
      final j = jsonDecode(body);
      if (j is Map && j['message'] != null) return j['message'].toString();
    } catch (_) {}
    return fallback;
  }

  void _snack(String text, {Color color = AppColors.success}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text), backgroundColor: color));
  }

  // ── Pay ───────────────────────────────────────────────────────────────────
  void _showPaySheet() {
    final b = _balance;
    if (b == null || b.isFullyPaid) return;
    final minPart = (b.agreed * 0.1).ceilToDouble().clamp(0, b.remaining).toDouble();
    final amountCtrl = TextEditingController(text: b.remaining.toStringAsFixed(0));
    String? error;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface1,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) {
          final entered = double.tryParse(amountCtrl.text.trim()) ?? 0;
          final isFull = entered >= b.remaining;
          final after = (b.remaining - entered).clamp(0, b.remaining).toDouble();
          return Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Make a payment',
                        style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.white)),
                    IconButton(
                      icon: const Icon(Icons.close, color: AppColors.textMuted),
                      onPressed: () => Navigator.pop(ctx),
                    ),
                  ],
                ),
                Text('Still owed: ${formatPkr(b.remaining)}',
                    style: GoogleFonts.outfit(color: AppColors.textSecondary)),
                const SizedBox(height: 14),
                Wrap(spacing: 8, children: [
                  ChoiceChip(
                    label: Text('Full ${formatPkr(b.remaining)}'),
                    selected: isFull,
                    onSelected: (_) => setModal(() {
                      amountCtrl.text = b.remaining.toStringAsFixed(0);
                      error = null;
                    }),
                  ),
                  if (b.remaining > minPart * 2)
                    ChoiceChip(
                      label: const Text('Half'),
                      selected: !isFull && entered == (b.remaining / 2).roundToDouble(),
                      onSelected: (_) => setModal(() {
                        amountCtrl.text = (b.remaining / 2).roundToDouble().toStringAsFixed(0);
                        error = null;
                      }),
                    ),
                ]),
                const SizedBox(height: 12),
                TextField(
                  controller: amountCtrl,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  style: GoogleFonts.outfit(color: Colors.white),
                  onChanged: (_) => setModal(() => error = null),
                  decoration: InputDecoration(
                    labelText: 'Amount (PKR)',
                    labelStyle: GoogleFonts.outfit(color: AppColors.textMuted),
                    prefixText: 'Rs. ',
                    prefixStyle: GoogleFonts.outfit(color: Colors.white),
                    helperText: 'Pay it all, or part of it (at least ${formatPkr(minPart)}).',
                    helperStyle: GoogleFonts.outfit(color: AppColors.textMuted),
                    errorText: error,
                    filled: true,
                    fillColor: AppColors.surface2,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                  ),
                ),
                const SizedBox(height: 10),
                if (entered > 0)
                  Text(
                    isFull
                        ? 'This pays the booking in full.'
                        : 'After this payment, ${formatPkr(after)} will still be owed.',
                    style: GoogleFonts.outfit(color: AppColors.textSecondary, fontSize: 13),
                  ),
                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primaryBlue,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    onPressed: () async {
                      final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
                      if (amt <= 0) {
                        setModal(() => error = 'Enter an amount');
                        return;
                      }
                      if (amt < b.remaining && amt < minPart) {
                        setModal(() => error = 'A part payment must be at least ${formatPkr(minPart)}');
                        return;
                      }
                      Navigator.pop(ctx);
                      await StripePaymentService().presentPaymentSheet(
                        context,
                        bookingId: widget.bookingId,
                        currency: 'PKR',
                        eventTitle: 'Booking with ${widget.otherPartyName}',
                        // Full balance needs no flag; the server charges what is owed.
                        installmentAmount: amt >= b.remaining ? null : amt,
                        onComplete: () => _fetchPayments(silent: true),
                      );
                      if (mounted) _fetchPayments(silent: true);
                    },
                    child: Text(
                      entered >= b.remaining ? 'Pay ${formatPkr(b.remaining)}' : 'Pay ${formatPkr(entered)}',
                      style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  // ── Release / refund ────────────────────────────────────────────────────
  Future<bool> _confirm({required String title, required String body, required String action, required Color color}) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.surface1,
        title: Text(title, style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
        content: Text(body, style: GoogleFonts.outfit(color: AppColors.textSecondary, height: 1.4)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: color),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(action, style: const TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    return ok == true;
  }

  Future<void> _release(Map<String, dynamic> p) async {
    final id = '${p['_id']}';
    final amount = formatPkr(p['amount']);
    final ok = await _confirm(
      title: 'Release $amount?',
      body: '$amount goes to ${widget.otherPartyName} now. Release only when you are happy with the work. '
          'This cannot be undone.',
      action: 'Release',
      color: AppColors.success,
    );
    if (!ok) return;
    setState(() => _busy.add(id));
    try {
      final res = await ApiClient.post('/payments/$id/release', {});
      if (res.statusCode == 200) {
        _snack('$amount released to ${widget.otherPartyName}.');
      } else {
        _snack(_msg(res.body, 'Could not release the payment.'), color: AppColors.error);
      }
    } catch (_) {
      _snack('Could not reach the server. Try again.', color: AppColors.error);
    } finally {
      if (mounted) setState(() => _busy.remove(id));
      _fetchPayments(silent: true);
    }
  }

  Future<void> _refund(Map<String, dynamic> p) async {
    final id = '${p['_id']}';
    final amount = formatPkr(p['amount']);
    final ok = await _confirm(
      title: 'Refund $amount?',
      body: '$amount comes back to you and ${widget.otherPartyName} will not receive it. '
          'If this leaves nothing paid on the booking, the booking is cancelled. This cannot be undone.',
      action: 'Refund',
      color: AppColors.error,
    );
    if (!ok) return;
    setState(() => _busy.add(id));
    try {
      final res = await ApiClient.post('/payments/$id/refund', {});
      if (res.statusCode == 200) {
        _snack('$amount refunded to you.');
      } else {
        _snack(_msg(res.body, 'Could not refund the payment.'), color: AppColors.error);
      }
    } catch (_) {
      _snack('Could not reach the server. Try again.', color: AppColors.error);
    } finally {
      if (mounted) setState(() => _busy.remove(id));
      _fetchPayments(silent: true);
    }
  }

  void _showProofUploadModal(Map<String, dynamic> payment) {
    if (!widget.isPayer) return; // Only payer can upload their payment proof
    
    final paymentId = payment['_id'];
    final status = payment['status'] ?? 'unpaid';
    if (status != 'unpaid' && status != 'pending' && status != 'processing') {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Payment is already $status.')),
      );
      return;
    }

    final proofUrlCtrl = TextEditingController(text: payment['proofUrl'] ?? '');
    final notesCtrl = TextEditingController(text: payment['notes'] ?? '');
    bool isSubmitting = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface1,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                left: 20,
                right: 20,
                top: 20,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Upload Payment Proof',
                        style: GoogleFonts.outfit(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: Colors.white),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close, color: AppColors.textMuted),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: proofUrlCtrl,
                    style: GoogleFonts.outfit(color: Colors.white),
                    decoration: InputDecoration(
                      labelText: 'Proof Image URL / Reference',
                      labelStyle: GoogleFonts.outfit(color: AppColors.textMuted),
                      hintText: 'https://...',
                      hintStyle: GoogleFonts.outfit(color: AppColors.textMuted),
                      filled: true,
                      fillColor: AppColors.surface2,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: notesCtrl,
                    style: GoogleFonts.outfit(color: Colors.white),
                    decoration: InputDecoration(
                      labelText: 'Transfer Notes',
                      labelStyle: GoogleFonts.outfit(color: AppColors.textMuted),
                      filled: true,
                      fillColor: AppColors.surface2,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                    ),
                  ),
                  const SizedBox(height: 24),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primaryBlue,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: isSubmitting
                          ? null
                          : () async {
                              final proofUrl = proofUrlCtrl.text.trim();
                              if (proofUrl.isEmpty) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Please enter proof image URL or reference')),
                                );
                                return;
                              }
                              setModalState(() => isSubmitting = true);
                              try {
                                final res = await ApiClient.post('/payments/$paymentId/proof', {
                                  'proofUrl': proofUrl,
                                  'notes': notesCtrl.text.trim(),
                                });
                                if (res.statusCode == 200) {
                                  if (ctx.mounted) Navigator.pop(ctx);
                                  _fetchPayments();
                                } else {
                                  String msg = 'Upload failed';
                                  try {
                                    final errData = jsonDecode(res.body);
                                    if (errData is Map && errData['message'] != null) {
                                      msg = errData['message'].toString();
                                    }
                                  } catch (_) {}
                                  if (ctx.mounted) {
                                    ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text(msg)));
                                  }
                                }
                              } catch (e) {
                                debugPrint('Err: $e');
                              } finally {
                                if (mounted) setModalState(() => isSubmitting = false);
                              }
                            },
                      child: isSubmitting
                          ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                          : Text('Submit Proof', style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: Colors.white)),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  // ── UI ────────────────────────────────────────────────────────────────────
  Widget _row(String label, double value, {Color color = Colors.white, bool bold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: GoogleFonts.outfit(color: AppColors.textSecondary, fontWeight: bold ? FontWeight.bold : null)),
          Text(value > 0 ? formatPkr(value) : 'PKR 0',
              style: GoogleFonts.outfit(color: color, fontWeight: bold ? FontWeight.bold : FontWeight.w600, fontSize: bold ? 16 : 14)),
        ],
      ),
    );
  }

  Widget _summary(BookingBalance b) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: AppColors.surface1, borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(widget.isPayer ? 'You have paid' : '${widget.otherPartyName} has paid',
                  style: GoogleFonts.outfit(color: AppColors.textSecondary)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: (b.isFullyPaid ? AppColors.success : AppColors.warning).withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(b.isFullyPaid ? 'Fully paid' : '${b.percentPaid}% paid',
                    style: GoogleFonts.outfit(
                        color: b.isFullyPaid ? AppColors.success : AppColors.warning,
                        fontSize: 12,
                        fontWeight: FontWeight.bold)),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text('${b.paid > 0 ? formatPkr(b.paid) : 'PKR 0'} of ${formatPkr(b.agreed)}',
              style: GoogleFonts.outfit(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
              value: b.percentPaid / 100,
              minHeight: 8,
              backgroundColor: AppColors.surface3,
              valueColor: AlwaysStoppedAnimation(b.isFullyPaid ? AppColors.success : AppColors.primaryBlue),
            ),
          ),
          const Divider(color: AppColors.border, height: 24),
          _row('Held in escrow', b.inEscrow, color: AppColors.warning),
          _row('Released to photographer', b.released, color: AppColors.success),
          if (b.refunded > 0) _row('Refunded to client', b.refunded, color: AppColors.info),
          const Divider(color: AppColors.border, height: 20),
          _row('Still owed', b.remaining, bold: true, color: b.remaining > 0 ? Colors.white : AppColors.success),
        ],
      ),
    );
  }

  Widget _paymentTile(Map<String, dynamic> p) {
    final id = '${p['_id']}';
    final st = '${p['status'] ?? 'unknown'}';
    final style = paymentStatusStyle(st);
    final notes = '${p['notes'] ?? 'Payment'}';
    final date = '${p['paidAt'] ?? p['createdAt'] ?? ''}'.split('T').first;
    final last4 = p['cardLast4'];
    final busy = _busy.contains(id);
    final canAct = widget.isPayer && st == 'held_in_escrow';
    final canUploadProof = widget.isPayer && (st == 'unpaid' || st == 'pending');

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.surface2,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(notes, style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 2),
                    Text([date, if (last4 != null) 'Card •••• $last4'].where((s) => s.isNotEmpty).join(' · '),
                        style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 12)),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(formatPkr(p['amount']),
                      style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 2),
                  Text(style.label, style: GoogleFonts.outfit(color: style.color, fontSize: 11, fontWeight: FontWeight.w600)),
                ],
              ),
            ],
          ),
          if (canAct) ...[
            const SizedBox(height: 10),
            busy
                ? const Center(
                    child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)))
                : Row(children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.success,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                        onPressed: () => _release(p),
                        icon: const Icon(Icons.check_circle_outline, size: 18),
                        label: const Text('Release'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppColors.error,
                          side: const BorderSide(color: AppColors.error),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                        onPressed: () => _refund(p),
                        icon: const Icon(Icons.undo_rounded, size: 18),
                        label: const Text('Refund'),
                      ),
                    ),
                  ]),
          ],
          if (!widget.isPayer && st == 'held_in_escrow') ...[
            const SizedBox(height: 8),
            Text('The client releases this to you after the shoot.',
                style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 12)),
          ],
          if (canUploadProof) ...[
            const SizedBox(height: 6),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => _showProofUploadModal(p),
                icon: const Icon(Icons.receipt_long_outlined, size: 18),
                label: const Text('Paid by bank transfer? Add receipt'),
              ),
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final b = _balance;
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        elevation: 0,
        title: Text('Booking Payments', style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded, color: Colors.white),
            onPressed: () => _fetchPayments(),
          ),
        ],
      ),
      body: _isLoading && b == null
          ? const Center(child: CircularProgressIndicator(color: AppColors.primaryBlue))
          : (_loadFailed && b == null)
              ? LoadErrorView(title: "Couldn't load this booking's payments", onRetry: _fetchPayments)
              : RefreshIndicator(
                  onRefresh: () => _fetchPayments(silent: true),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.only(bottom: 96),
                    children: [
                      if (b != null) _summary(b),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 12, 20, 4),
                        child: Text('History',
                            style: GoogleFonts.outfit(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                      ),
                      if (_payments.isEmpty)
                        Padding(
                          padding: const EdgeInsets.all(24),
                          child: Text(
                            widget.isPayer
                                ? 'No payments yet. Tap "Pay" to pay all or part of the booking.'
                                : 'No payments yet. You will see them here the moment the client pays.',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.outfit(color: AppColors.textSecondary),
                          ),
                        )
                      else
                        ..._payments.map((p) => _paymentTile(Map<String, dynamic>.from(p as Map))),
                    ],
                  ),
                ),
      floatingActionButton: widget.isPayer && b != null && !b.isFullyPaid
          ? FloatingActionButton.extended(
              onPressed: _showPaySheet,
              backgroundColor: AppColors.primaryBlue,
              icon: const Icon(Icons.payments_outlined, color: Colors.white),
              label: Text(b.paid > 0 ? 'Pay remaining' : 'Pay',
                  style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
            )
          : null,
    );
  }
}
