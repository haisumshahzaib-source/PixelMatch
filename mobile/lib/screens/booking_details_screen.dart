import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'dart:async';
import 'dart:convert';
import '../services/chat_socket_service.dart';
import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import '../providers/auth_provider.dart';
import 'mood_board_screen.dart';
import 'album_delivery_screen.dart';
import 'album_gallery_screen.dart';
import 'booking_payments_screen.dart';
import '../shared/widgets/booking_time_picker.dart';
import 'complaint_screen.dart';
import '../shared/booking_status.dart';
import '../shared/booking_days.dart';
import '../shared/widgets/load_error_view.dart';
import 'reschedule_booking_screen.dart';

class BookingDetailsScreen extends StatefulWidget {
  final String bookingId;
  const BookingDetailsScreen({super.key, required this.bookingId});

  @override
  State<BookingDetailsScreen> createState() => _BookingDetailsScreenState();
}

class _BookingDetailsScreenState extends State<BookingDetailsScreen> {
  Map<String, dynamic>? _booking;
  Map<String, dynamic>? _review;
  bool _isLoading = true;
  bool _loadFailed = false;
  bool _isChangingStatus = false;
  bool _isAnsweringReschedule = false;
  bool _isSubmittingReview = false;
  int _rating = 5;
  final TextEditingController _commentCtrl = TextEditingController();
  StreamSubscription? _bookingSub;
  StreamSubscription? _paymentSub;

  Map<String, dynamic> _asMap(dynamic value) {
    if (value is Map<String, dynamic>) return value;
    if (value is Map) return Map<String, dynamic>.from(value);
    return <String, dynamic>{};
  }

  @override
  void initState() {
    super.initState();
    _fetchBookingDetails();
    // Live: status and payment changes from the other side show up on their own.
    final socket = ChatSocketService.instance;
    _bookingSub = socket.onBookingUpdate.listen((e) {
      if (mounted && e['bookingId']?.toString() == widget.bookingId) _fetchBookingDetails(silent: true);
    });
    _paymentSub = socket.onPaymentUpdate.listen((_) {
      if (mounted) _fetchBookingDetails(silent: true);
    });
  }

  @override
  void dispose() {
    _bookingSub?.cancel();
    _paymentSub?.cancel();
    _commentCtrl.dispose();
    super.dispose();
  }

  Future<void> _fetchBookingDetails({bool silent = false}) async {
    if (!silent) setState(() { _isLoading = true; _loadFailed = false; });
    try {
      final res = await ApiClient.get('/bookings/${widget.bookingId}');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final booking = _asMap(data['data']);
        if (booking.isNotEmpty) _booking = booking;
      } else if (res.statusCode >= 500 && !silent) {
        _loadFailed = true;
      }

      final reviewRes = await ApiClient.get(
        '/reviews/booking/${widget.bookingId}',
      );
      if (reviewRes.statusCode == 200) {
        final reviewData = jsonDecode(reviewRes.body);
        _review = reviewData['data'];
      }
    } catch (e) {
      debugPrint("Error fetching booking details: $e");
      if (!silent) _loadFailed = true;
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _submitReview() async {
    if (_commentCtrl.text.trim().isEmpty) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Please enter a comment')));
      return;
    }
    setState(() => _isSubmittingReview = true);
    try {
      final payload = {
        'bookingId': widget.bookingId,
        'rating': _rating,
        'comment': _commentCtrl.text.trim(),
      };
      final res = await ApiClient.post('/reviews', payload);
      Map<String, dynamic> data = {};
      try { data = _asMap(jsonDecode(res.body)); } catch (_) {}
      if (!mounted) return;
      if (res.statusCode == 201) {
        _commentCtrl.clear();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Thanks! Your review is now on the photographer\'s profile.'),
            backgroundColor: Colors.green.shade700,
          ),
        );
        // Re-read so the card shows the saved review with your name on it.
        await _fetchBookingDetails(silent: true);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text((data['message'] ?? 'Couldn\'t submit your review. Please try again.').toString()),
            backgroundColor: Colors.redAccent,
          ),
        );
        // e.g. "already submitted": show the review that exists.
        if (res.statusCode == 400) _fetchBookingDetails(silent: true);
      }
    } catch (e) {
      debugPrint("Error submitting review: $e");
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Couldn\'t reach the server. Check your connection and try again.'),
          backgroundColor: Colors.redAccent,
        ));
      }
    } finally {
      if (mounted) setState(() => _isSubmittingReview = false);
    }
  }

  Future<bool> _confirm(String title, String body, String action, {bool destructive = false}) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.surface1,
        title: Text(title, style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
        content: Text(body, style: GoogleFonts.outfit(color: AppColors.textMuted)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Not now')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(action, style: TextStyle(color: destructive ? Colors.redAccent : Colors.greenAccent)),
          ),
        ],
      ),
    );
    return ok == true;
  }

  /// Change the booking's status, asking first and reporting the result.
  Future<void> _changeStatus(String newStatus, {required bool byPhotographer}) async {
    if (_isChangingStatus) return;
    switch (newStatus) {
      case 'rejected':
        if (!await _confirm('Decline this request?',
            'The client will be told you can\'t take this booking. This can\'t be undone.', 'Decline',
            destructive: true)) { return; }
        break;
      case 'cancelled':
        if (!await _confirm('Cancel this booking?',
            'The other side will be notified. This can\'t be undone.', 'Cancel booking',
            destructive: true)) { return; }
        break;
      case 'completed':
        if (!await _confirm(
            byPhotographer ? 'Mark this booking as completed?' : 'Confirm the delivery?',
            byPhotographer
                ? 'Do this once the shoot is done. The client can then leave a review.'
                : 'This closes the booking and lets you leave a review.',
            byPhotographer ? 'Mark completed' : 'Confirm & complete')) { return; }
        break;
    }
    if (!mounted) return;
    setState(() => _isChangingStatus = true);
    try {
      final res = await ApiClient.patch('/bookings/${widget.bookingId}/status', {'status': newStatus});
      Map<String, dynamic> data = {};
      try { data = _asMap(jsonDecode(res.body)); } catch (_) {}
      if (!mounted) return;
      final ok = res.statusCode == 200 && data['success'] == true;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(ok
            ? bookingStatusChangedMessage(newStatus, byPhotographer: byPhotographer)
            : (data['message'] ?? 'Couldn\'t update the booking. Please try again.').toString()),
        backgroundColor: ok
            ? (newStatus == 'accepted' || newStatus == 'completed' ? Colors.green.shade700 : const Color(0xFF374151))
            : Colors.redAccent,
        duration: Duration(seconds: ok ? 3 : 5),
      ));
      // Either way, show the booking as it really is now.
      await _fetchBookingDetails(silent: true);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Couldn\'t reach the server. Check your connection and try again.'),
          backgroundColor: Colors.redAccent,
        ));
      }
    } finally {
      if (mounted) setState(() => _isChangingStatus = false);
    }
  }

  /// The buttons this person may use right now, matching the server's rules.
  List<Widget> _statusActions({required bool isClientView, required bool isContractorView}) {
    final status = normalizeBookingStatus(_booking!['status']);
    final buttons = <Widget>[];
    Widget btn(String label, IconData icon, Color color, String next, {bool filled = false}) {
      final onPressed = _isChangingStatus ? null : () => _changeStatus(next, byPhotographer: isContractorView);
      final child = _isChangingStatus
          ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
          : Text(label);
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: SizedBox(
          width: double.infinity,
          child: filled
              ? ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(backgroundColor: color, foregroundColor: Colors.white),
                  onPressed: onPressed, icon: Icon(icon, size: 18), label: child)
              : OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(foregroundColor: color, side: BorderSide(color: color)),
                  onPressed: onPressed, icon: Icon(icon, size: 18), label: child),
        ),
      );
    }

    if (isContractorView && status == 'pending') {
      buttons.add(btn('Accept request', Icons.check_rounded, Colors.green.shade600, 'accepted', filled: true));
      buttons.add(btn('Decline', Icons.close_rounded, Colors.redAccent, 'rejected'));
    } else if (isClientView && status == 'pending') {
      buttons.add(btn('Cancel booking request', Icons.close_rounded, Colors.redAccent, 'cancelled'));
    } else if (isContractorView &&
        const {'accepted', 'confirmed', 'team_forming', 'in_progress', 'delivered'}.contains(status)) {
      buttons.add(btn('Mark as completed', Icons.task_alt_rounded, Colors.green.shade600, 'completed', filled: true));
    } else if (isClientView && status == 'delivered') {
      buttons.add(btn('Confirm delivery & complete', Icons.task_alt_rounded, Colors.green.shade600, 'completed',
          filled: true));
    }
    return buttons;
  }

  // ── Reschedule ────────────────────────────────────────────────────────────
  static const _reschedulable = {'pending', 'accepted', 'confirmed', 'team_forming', 'in_progress'};

  String _describeProposal(Map<String, dynamic> rr) {
    final proposal = <String, dynamic>{
      'eventDate': rr['proposedDate'],
      'startTime': rr['proposedStartTime'] ?? _booking!['startTime'],
      'timeZone': _booking!['timeZone'],
      'eventDays': _booking!['eventDays'], // a moved event keeps its number of days
    };
    final hours = rr['proposedDuration'] ?? _booking!['duration'];
    return '${describeBookingWhen(proposal)}${hours != null ? ' · ${hours}h' : ''}';
  }

  Future<void> _openReschedule(String otherName) async {
    final sent = await Navigator.of(context).push<bool>(MaterialPageRoute(
      builder: (_) => RescheduleBookingScreen(booking: _booking!, otherPartyName: otherName),
    ));
    if (sent == true && mounted) _fetchBookingDetails(silent: true);
  }

  Future<void> _answerReschedule(bool accept, Map<String, dynamic> rr) async {
    if (_isAnsweringReschedule) return;
    if (accept) {
      final ok = await _confirm(
        'Move the booking?',
        'From: ${describeBookingWhen(_booking!)}\nTo:     ${_describeProposal(rr)}',
        'Accept new time',
      );
      if (!ok) return;
    }
    if (!mounted) return;
    setState(() => _isAnsweringReschedule = true);
    try {
      final res = await ApiClient.patch('/bookings/${widget.bookingId}/reschedule/respond',
          {'action': accept ? 'accept' : 'reject'});
      Map<String, dynamic> data = {};
      try { data = _asMap(jsonDecode(res.body)); } catch (_) {}
      if (!mounted) return;
      final ok = res.statusCode == 200 && data['success'] == true;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text((data['message'] ??
                (ok ? 'Done.' : "Couldn't answer the request. Please try again."))
            .toString()),
        backgroundColor: ok ? (accept ? Colors.green.shade700 : const Color(0xFF374151)) : Colors.redAccent,
      ));
      await _fetchBookingDetails(silent: true);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text("Couldn't reach the server. Check your connection and try again."),
          backgroundColor: Colors.redAccent,
        ));
      }
    } finally {
      if (mounted) setState(() => _isAnsweringReschedule = false);
    }
  }

  List<Widget> _rescheduleSection({required String? myId, required String otherName}) {
    final status = normalizeBookingStatus(_booking!['status']);
    final rr = _asMap(_booking!['rescheduleRequest']);
    final rrStatus = rr['status']?.toString();
    final proposedBy = (_asMap(rr['proposedBy'])['_id'] ?? rr['proposedBy'])?.toString();
    final mine = myId != null && proposedBy == myId;
    final reason = (rr['reason'] ?? '').toString().trim();
    const blue = Color(0xFF60A5FA);
    const amber = Color(0xFFFBBF24);

    Widget card({required Color color, required IconData icon, required String title, required List<Widget> children}) {
      return Container(
        margin: const EdgeInsets.only(top: 14),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: color.withValues(alpha: 0.45)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(icon, color: color, size: 18),
            const SizedBox(width: 8),
            Expanded(
              child: Text(title,
                  style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14.5)),
            ),
          ]),
          const SizedBox(height: 8),
          ...children,
        ]),
      );
    }

    Widget line(String label, String value) => Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: RichText(
            text: TextSpan(style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 13), children: [
              TextSpan(text: '$label  '),
              TextSpan(text: value, style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.w600)),
            ]),
          ),
        );

    if (rrStatus == 'pending' && _reschedulable.contains(status)) {
      if (mine) {
        return [
          card(color: amber, icon: Icons.hourglass_top_rounded, title: 'Waiting for $otherName to reply', children: [
            line('You asked to move it to', _describeProposal(rr)),
            if (reason.isNotEmpty) line('Reason', reason),
            Text('The booking keeps its current time until they accept.',
                style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 12)),
          ]),
        ];
      }
      return [
        card(color: blue, icon: Icons.event_repeat_rounded, title: '$otherName asked for a new time', children: [
          line('Now', describeBookingWhen(_booking!)),
          line('Proposed', _describeProposal(rr)),
          if (reason.isNotEmpty) line('Reason', reason),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.redAccent,
                  side: const BorderSide(color: Colors.redAccent),
                  minimumSize: const Size.fromHeight(44),
                ),
                onPressed: _isAnsweringReschedule ? null : () => _answerReschedule(false, rr),
                child: const Text('Decline'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.green.shade600,
                  foregroundColor: Colors.white,
                  minimumSize: const Size.fromHeight(44),
                ),
                onPressed: _isAnsweringReschedule ? null : () => _answerReschedule(true, rr),
                child: _isAnsweringReschedule
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Accept new time'),
              ),
            ),
          ]),
        ]),
      ];
    }

    final widgets = <Widget>[];
    if (rrStatus == 'rejected' && mine && _reschedulable.contains(status)) {
      widgets.add(Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Row(children: [
          const Icon(Icons.info_outline_rounded, size: 16, color: AppColors.textMuted),
          const SizedBox(width: 6),
          Expanded(
            child: Text('$otherName declined your request to move it to ${_describeProposal(rr)}.',
                style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 12.5)),
          ),
        ]),
      ));
    }
    if (_reschedulable.contains(status)) {
      widgets.add(Padding(
        padding: const EdgeInsets.only(top: 12),
        child: SizedBox(
          width: double.infinity,
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFFC4B5FD),
              side: const BorderSide(color: Color(0xFF7C3AED)),
              minimumSize: const Size.fromHeight(44),
            ),
            onPressed: () => _openReschedule(otherName),
            icon: const Icon(Icons.event_repeat_rounded, size: 18),
            label: const Text('Request a new date or time'),
          ),
        ),
      ));
    }
    return widgets;
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Scaffold(
        backgroundColor: AppColors.background,
        body: Center(
          child: CircularProgressIndicator(color: AppColors.primaryBlue),
        ),
      );
    }
    if (_booking == null && _loadFailed) {
      return Scaffold(
        backgroundColor: AppColors.background,
        appBar: AppBar(backgroundColor: AppColors.background),
        body: LoadErrorView(title: 'Couldn\'t load this booking', onRetry: _fetchBookingDetails),
      );
    }
    if (_booking == null) {
      return Scaffold(
        backgroundColor: AppColors.background,
        appBar: AppBar(backgroundColor: AppColors.background),
        body: Center(
          child: Text(
            'Booking not found',
            style: GoogleFonts.outfit(color: Colors.white),
          ),
        ),
      );
    }

    final isCompleted = _booking!['status'] == 'completed';
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final myId = (auth.user?['_id'] ?? auth.user?['id'])?.toString();
    final clientMap = _asMap(_booking!['client']);
    final clientId = (clientMap['_id'] ?? clientMap['id'])?.toString();
    final isClientView = myId != null && clientId != null && myId == clientId;
    final contractorMap = _asMap(_booking!['contractor']);
    final contractorId =
        (contractorMap['_id'] ?? contractorMap['id'] ?? _booking!['contractor'])?.toString();
    final isContractorView = myId != null && contractorId != null && myId == contractorId;
    final isDelivered = ['delivered', 'completed'].contains(_booking!['status']);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        title: Text(
          'Booking Details',
          style: GoogleFonts.outfit(
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.surface1,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Event: ${_booking!['eventType']?.toString() ?? 'Photo Shoot'}',
                    style: GoogleFonts.outfit(
                      color: Colors.white,
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Builder(builder: (_) {
                    final st = bookingStatusStyle(_booking!['status']);
                    return Row(children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(color: st.bg, borderRadius: BorderRadius.circular(12)),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Icon(st.icon, size: 14, color: st.fg),
                          const SizedBox(width: 4),
                          Text(st.label,
                              style: GoogleFonts.outfit(color: st.fg, fontSize: 11, fontWeight: FontWeight.bold)),
                        ]),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(st.headline,
                            style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 13)),
                      ),
                    ]);
                  }),
                  const SizedBox(height: 8),
                  Text(
                    'Location: ${_booking!['location']?.toString() ?? 'Location not specified'}',
                    style: GoogleFonts.outfit(
                      color: AppColors.textMuted,
                      fontSize: 14,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(children: [
                    const Icon(Icons.schedule_rounded, size: 16, color: Color(0xFFC4B5FD)),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '${describeBookingWhen(_booking!)}${_booking!['duration'] != null ? ' · ${_booking!['duration']}h${eventDaysOf(_booking) > 1 ? ' per day' : ''}' : ''}',
                        style: GoogleFonts.outfit(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w500),
                      ),
                    ),
                  ]),
                  ..._rescheduleSection(
                    myId: myId,
                    otherName: isClientView
                        ? (contractorMap['fullName']?.toString() ?? 'The photographer')
                        : (clientMap['fullName']?.toString() ?? 'The client'),
                  ),
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => MoodBoardScreen(
                            bookingId: widget.bookingId,
                            isClient: isClientView,
                            isContractor: !isClientView,
                          ),
                        ),
                      );
                    },
                    icon: const Icon(
                      Icons.dashboard_customize_outlined,
                      size: 18,
                    ),
                    label: const Text('Mood Board'),
                  ),
                  if (isContractorView || (isClientView && isDelivered)) ...[
                    const SizedBox(height: 16),
                    OutlinedButton.icon(
                      key: const Key('albumButton'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                      ),
                      onPressed: () async {
                        await Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => isContractorView
                                ? AlbumDeliveryScreen(bookingId: widget.bookingId)
                                : AlbumGalleryScreen(bookingId: widget.bookingId),
                          ),
                        );
                        if (mounted) _fetchBookingDetails();
                      },
                      icon: const Icon(
                        Icons.photo_library_outlined,
                        size: 18,
                      ),
                      label: Text(isContractorView ? 'Deliver Photos' : 'View Photos'),
                    ),
                  ],
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.white,
                      side: const BorderSide(color: Colors.amber),
                    ),
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => BookingPaymentsScreen(
                            bookingId: widget.bookingId,
                            agreedPrice: ((_booking!['agreedPrice'] ??
                                        _booking!['totalAmount'] ??
                                        0) as num)
                                    .toDouble(),
                            otherPartyName: isClientView
                                ? (_asMap(_booking!['contractor'])['fullName'] ?? 'Photographer')
                                : (_asMap(_booking!['client'])['fullName'] ?? 'Client'),
                            otherPartyId: isClientView
                                ? (_asMap(_booking!['contractor'])['_id'] ?? '')
                                : (_asMap(_booking!['client'])['_id'] ?? ''),
                            isPayer:
                                isClientView, // Client is payer for parent booking. If contractor pays freelancer, they are the payer.
                          ),
                        ),
                      );
                    },
                    icon: const Icon(
                      Icons.account_balance_wallet_outlined,
                      size: 18,
                      color: Colors.amber,
                    ),
                    label: const Text(
                      'Payment Ledger',
                      style: TextStyle(color: Colors.amber),
                    ),
                  ),
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.redAccent,
                      side: const BorderSide(color: Colors.redAccent),
                    ),
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => ComplaintScreen(
                            bookingId: widget.bookingId,
                          ),
                        ),
                      );
                    },
                    icon: const Icon(
                      Icons.report_problem_outlined,
                      size: 18,
                      color: Colors.redAccent,
                    ),
                    label: const Text(
                      'Report Issue / Dispute (FR-15)',
                      style: TextStyle(color: Colors.redAccent),
                    ),
                  ),
                  ..._statusActions(isClientView: isClientView, isContractorView: isContractorView),
                ],
              ),
            ),
            const SizedBox(height: 24),
            if (isCompleted) _buildReviewSection(isClientView, myId),
          ],
        ),
      ),
    );
  }

  Widget _buildReviewSection(bool isClientView, String? myId) {
    if (_review == null && !isClientView) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: AppColors.surface1, borderRadius: BorderRadius.circular(16)),
        child: Row(children: [
          const Icon(Icons.star_outline_rounded, color: Colors.amber),
          const SizedBox(width: 10),
          Expanded(
            child: Text('The client hasn\'t left a review yet. It will show here when they do.',
                style: GoogleFonts.outfit(color: AppColors.textMuted)),
          ),
        ]),
      );
    }
    if (_review != null) {
      final reviewer = _asMap(_review!['reviewer']);
      final reviewerId = (reviewer['_id'] ?? reviewer['id'] ?? _review!['reviewer'])?.toString();
      final isMine = myId != null && reviewerId == myId;
      final rating = (_review!['rating'] is num) ? (_review!['rating'] as num).round() : 0;
      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppColors.surface2,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              isMine ? 'Your review' : 'Review from ${reviewer['fullName'] ?? 'the client'}',
              style: GoogleFonts.outfit(
                color: Colors.white,
                fontSize: 16,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: List.generate(5, (index) {
                return Icon(
                  index < rating
                      ? Icons.star
                      : Icons.star_border,
                  color: Colors.amber,
                  size: 20,
                );
              }),
            ),
            const SizedBox(height: 8),
            Text(
              _review!['comment'] ?? '',
              style: GoogleFonts.outfit(color: AppColors.textMuted),
            ),
          ],
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface1,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Leave a Review',
            style: GoogleFonts.outfit(
              color: Colors.white,
              fontSize: 16,
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: List.generate(5, (index) {
              return IconButton(
                icon: Icon(
                  index < _rating ? Icons.star : Icons.star_border,
                  color: Colors.amber,
                  size: 32,
                ),
                onPressed: () => setState(() => _rating = index + 1),
              );
            }),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _commentCtrl,
            style: GoogleFonts.outfit(color: Colors.white),
            maxLines: 3,
            decoration: InputDecoration(
              hintText: 'Describe your experience...',
              hintStyle: GoogleFonts.outfit(color: AppColors.textMuted),
              filled: true,
              fillColor: AppColors.surface2,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: BorderSide.none,
              ),
            ),
          ),
          const SizedBox(height: 16),
          SizedBox(
            width: double.infinity,
            height: 48,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.amber.shade700,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              onPressed: _isSubmittingReview ? null : _submitReview,
              child: _isSubmittingReview
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        color: Colors.white,
                        strokeWidth: 2,
                      ),
                    )
                  : Text(
                      'Submit Review',
                      style: GoogleFonts.outfit(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 16,
                      ),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}
