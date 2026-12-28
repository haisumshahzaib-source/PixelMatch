import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'dart:async';
import 'dart:convert';
import '../services/chat_socket_service.dart';
import '../core/network/api_client.dart';
import '../providers/auth_provider.dart';
import 'booking_details_screen.dart';
import 'photographer_profile_screen.dart';
import '../shared/widgets/booking_time_picker.dart';
import 'complaint_screen.dart';
import '../shared/widgets/profile_setup_guide.dart';
import '../shared/widgets/load_error_view.dart';
import '../shared/booking_status.dart';
import '../shared/booking_days.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Design System Constants (Matches Dark Instagram Aesthetic)
// ─────────────────────────────────────────────────────────────────────────────
class _BS {
  static const bg        = Color(0xFF0D0D11);
  static const card      = Color(0xFF16161E);
  static const border    = Color(0xFF262636);
  static const primary   = Color(0xFF7C3AED); // Deep vibrant purple
  static const secondary = Color(0xFF252536);
  static const text      = Color(0xFFF3F4F6);
  static const sub       = Color(0xFF9CA3AF);

  // Status pill colours live in shared/booking_status.dart.
  static const rejectedTxt = Color(0xFFFCA5A5);
}

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  StreamSubscription? _bookingSub;
  StreamSubscription? _paymentSub;
  Timer? _liveRefresh;

  late TabController _tabController;
  List<dynamic> _bookings = [];
  List<dynamic> _invitations = [];
  bool _isLoading = true;
  bool _loadFailed = false;
  String _activeFilter = 'All';

  /// What the photographer still needs before they can accept bookings.
  ProfileCompleteness? _bookingReadiness;
  bool _guideOpen = false;

  final List<String> _filterCategories = [
    'All',
    'Pending',
    'Active',
    'Completed',
    'Cancelled',
  ];

  /// Which statuses each filter tab shows. Every status lands in exactly one
  /// tab, so a booking never "disappears" after it changes.
  static const Map<String, Set<String>> _filterStatuses = {
    'Pending': {'pending'},
    'Active': {'accepted', 'confirmed', 'team_forming', 'in_progress', 'delivered'},
    'Completed': {'completed'},
    'Cancelled': {'cancelled', 'rejected'},
  };

  /// Bookings with a status change in flight (prevents double taps).
  final Set<String> _busyIds = {};

  Map<String, dynamic> _asMap(dynamic value) {
    if (value is Map<String, dynamic>) return value;
    if (value is Map) return Map<String, dynamic>.from(value);
    return <String, dynamic>{};
  }

  String _normalizedStatus(dynamic value) => normalizeBookingStatus(value);

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) {
        _fetchBookings();
      }
    });
    _fetchBookings();
    final auth = Provider.of<AuthProvider>(context, listen: false);
    if (auth.isPhotographerMode) {
      _fetchInvitations();
      _loadBookingReadiness();
    }

    // Live: new requests, accept/reject/cancel, deliveries and payments
    // refresh the list on their own. Also refresh when the app comes back.
    final socket = ChatSocketService.instance;
    socket.connect();
    _bookingSub = socket.onBookingUpdate.listen((_) => _scheduleLiveRefresh());
    _paymentSub = socket.onPaymentUpdate.listen((_) => _scheduleLiveRefresh());
    WidgetsBinding.instance.addObserver(this);
  }

  /// Several events often arrive together (status + notification); refresh once.
  void _scheduleLiveRefresh() {
    _liveRefresh?.cancel();
    _liveRefresh = Timer(const Duration(milliseconds: 400), () {
      if (!mounted) return;
      _fetchBookings(silent: true);
      final auth = Provider.of<AuthProvider>(context, listen: false);
      if (auth.isPhotographerMode) _fetchInvitations();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _scheduleLiveRefresh();
  }

  Future<ProfileCompleteness?> _loadBookingReadiness() async {
    final mine = await ProfileCompleteness.fetchMine();
    final readiness = mine?.booking;
    if (mounted) setState(() => _bookingReadiness = readiness);
    return readiness;
  }

  /// Walks the photographer through what is missing, one step at a time.
  /// If [retryBookingId] is set, the booking is accepted automatically once
  /// everything is done, so they never have to find it again.
  Future<void> _openBookingGuide({String? retryBookingId}) async {
    if (_guideOpen || !mounted) return;
    final readiness = _bookingReadiness ?? await _loadBookingReadiness();
    if (readiness == null || !mounted) return;
    if (readiness.isComplete) {
      if (retryBookingId != null) _updateStatus(retryBookingId, 'accepted');
      return;
    }

    _guideOpen = true;
    final left = readiness.total - readiness.completed;
    final stepKey = await showProfileSetupGuide(
      context,
      readiness,
      title: 'Complete your profile to accept bookings',
      subtitle: retryBookingId != null
          ? '$left more ${left == 1 ? 'step' : 'steps'} and this booking is yours. '
              'Tap a step to fill it in, and we will accept the booking for you when you are done.'
          : 'Clients see these details before they book. '
              'Tap a step to fill it in.',
    );
    _guideOpen = false;
    if (stepKey == null || !mounted) return;

    await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => PhotographerProfileScreen(setupStep: stepKey)),
    );
    if (!mounted) return;

    final fresh = await _loadBookingReadiness();
    if (!mounted || fresh == null) return;
    if (fresh.isComplete) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(retryBookingId != null
            ? 'Profile complete. Accepting the booking now...'
            : 'Profile complete. You can accept bookings now!'),
        backgroundColor: Colors.green,
      ));
      if (retryBookingId != null) _updateStatus(retryBookingId, 'accepted');
    } else {
      _openBookingGuide(retryBookingId: retryBookingId); // keep guiding
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _liveRefresh?.cancel();
    _bookingSub?.cancel();
    _paymentSub?.cancel();
    _tabController.dispose();
    super.dispose();
  }

  /// [silent] refreshes in the background without the full-screen spinner.
  Future<void> _fetchBookings({bool silent = false}) async {
    if (!mounted) return;
    if (!silent) setState(() => _isLoading = true);

    try {
      final auth = Provider.of<AuthProvider>(context, listen: false);
      final isPhotographer = auth.isPhotographerMode;

      // A user can be both a client and a photographer/freelancer. The old
      // role-exclusive request hid client-created bookings whenever the app
      // was in photographer mode, even though admin could see those records.
      final endpoints = <String>{'/bookings/client'};
      if (isPhotographer) endpoints.add('/bookings/photographer');

      final responses = await Future.wait(
        endpoints.map((endpoint) => ApiClient.get(endpoint)),
      );
      final byId = <String, dynamic>{};
      var okCount = 0;

      for (final response in responses) {
        if (response.statusCode != 200) continue;
        okCount++;
        final data = jsonDecode(response.body);
        final records = data['success'] == true && data['data'] is List
            ? data['data'] as List<dynamic>
            : const <dynamic>[];
        for (final rawBooking in records) {
          final booking = _asMap(rawBooking);
          final id = booking['_id']?.toString() ?? booking['id']?.toString();
          if (id != null && id.isNotEmpty) byId[id] = booking;
        }
      }

      final merged = byId.values.toList()
        ..sort((a, b) => (b['createdAt']?.toString() ?? '')
            .compareTo(a['createdAt']?.toString() ?? ''));
      if (mounted) {
        setState(() {
          // Keep what we had if every request failed; say so instead.
          _loadFailed = okCount == 0;
          if (okCount > 0) _bookings = merged;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _loadFailed = true);
      debugPrint("Error fetching bookings: $e");
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  /// Ask before changes the other person can't undo.
  Future<bool> _confirmStatusChange(String newStatus) async {
    final String title;
    final String body;
    final String action;
    switch (newStatus) {
      case 'rejected':
        title = 'Decline this request?';
        body = "The client will be told you can't take this booking. This can't be undone.";
        action = 'Decline';
        break;
      case 'cancelled':
        title = 'Cancel this booking request?';
        body = "The photographer will be notified. This can't be undone.";
        action = 'Cancel request';
        break;
      default:
        return true;
    }
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: _BS.card,
        title: Text(title, style: GoogleFonts.outfit(color: _BS.text, fontWeight: FontWeight.bold)),
        content: Text(body, style: GoogleFonts.outfit(color: _BS.sub)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(action, style: const TextStyle(color: Colors.redAccent)),
          ),
        ],
      ),
    );
    return ok == true;
  }

  Future<void> _updateStatus(String bookingId, String newStatus) async {
    if (_busyIds.contains(bookingId)) return;
    if (!await _confirmStatusChange(newStatus)) return;
    if (!mounted) return;
    final byPhotographer = Provider.of<AuthProvider>(context, listen: false).isPhotographerMode;
    setState(() => _busyIds.add(bookingId));
    try {
      final res = await ApiClient.patch('/bookings/$bookingId/status', {
        'status': newStatus,
      });

      Map<String, dynamic> data = {};
      try {
        data = _asMap(jsonDecode(res.body));
      } catch (_) {/* non-JSON error page: fall back to a plain message */}

      if (!mounted) return;

      if (res.statusCode == 200 && data['success'] == true) {
        final positive = newStatus == 'accepted' || newStatus == 'completed';
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(bookingStatusChangedMessage(newStatus, byPhotographer: byPhotographer)),
            backgroundColor: positive ? Colors.green.shade700 : const Color(0xFF374151),
          ),
        );
        await _fetchBookings(silent: true);
      } else if (data['code'] == 'PROFILE_INCOMPLETE_FOR_BOOKING') {
        if (data['completeness'] is Map) {
          setState(() => _bookingReadiness = ProfileCompleteness.fromJson(
              Map<String, dynamic>.from(data['completeness'] as Map)));
        }
        _openBookingGuide(retryBookingId: bookingId);
      } else {
        final msg = (data['message'] ?? "Couldn't update the booking. Please try again.").toString();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(msg),
            backgroundColor: Colors.redAccent,
            duration: const Duration(seconds: 4),
          ),
        );
        // The booking may have changed on the other side; show its real state.
        _fetchBookings(silent: true);
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text("Couldn't reach the server. Check your connection and try again."),
          backgroundColor: Colors.redAccent,
        ),
      );
    } finally {
      if (mounted) setState(() => _busyIds.remove(bookingId));
    }
  }

  Future<void> _fetchInvitations() async {
    try {
      final res = await ApiClient.get('/freelancers/invitations');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (mounted && data['success'] == true) {
          setState(() => _invitations = data['data'] ?? []);
        }
      }
    } catch (e) {
      debugPrint("Error fetching invitations: $e");
    }
  }

  Future<void> _respondToInvitation(String invitationId, String status, void Function(void Function()) setModalState) async {
    try {
      final res = await ApiClient.patch('/freelancers/invitations/$invitationId', {'status': status});
      final data = jsonDecode(res.body);
      if (!mounted) return;
      if (res.statusCode == 200 && data['success'] == true) {
        setModalState(() {
          _invitations.removeWhere((inv) => (inv['_id'] ?? inv['id']) == invitationId);
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Invitation $status!'),
            backgroundColor: status == 'accepted' ? Colors.green : Colors.orange,
          ),
        );
        _fetchBookings();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(data['message'] ?? 'Failed to respond'), backgroundColor: Colors.redAccent),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error: $e'), backgroundColor: Colors.redAccent),
      );
    }
  }

  void _showInvitationsModal() {
    showModalBottomSheet(
      context: context,
      backgroundColor: _BS.card,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return Container(
              padding: const EdgeInsets.all(20),
              height: MediaQuery.of(ctx).size.height * 0.65,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Project Invitations',
                          style: GoogleFonts.outfit(
                              fontSize: 18, fontWeight: FontWeight.bold, color: _BS.text)),
                      IconButton(
                        icon: const Icon(Icons.close, color: _BS.sub),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const Divider(color: _BS.border),
                  const SizedBox(height: 10),
                  if (_invitations.isEmpty)
                    Expanded(
                      child: Center(
                        child: Text('No pending invitations.',
                            style: GoogleFonts.outfit(color: _BS.sub)),
                      ),
                    )
                  else
                    Expanded(
                      child: ListView.separated(
                        itemCount: _invitations.length,
                        separatorBuilder: (context, index) => const SizedBox(height: 10),
                        itemBuilder: (context, idx) {
                          final inv = _invitations[idx];
                          final invId = (inv['_id'] ?? inv['id']).toString();
                          final contractor = inv['contractor'] as Map<String, dynamic>? ?? {};
                          final booking = inv['booking'] as Map<String, dynamic>? ?? {};
                          final status = (inv['status'] ?? 'pending').toString();

                          return Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: _BS.secondary,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: _BS.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(contractor['fullName'] ?? 'Contractor',
                                    style: GoogleFonts.outfit(
                                        fontSize: 14, fontWeight: FontWeight.bold, color: _BS.text)),
                                const SizedBox(height: 4),
                                Text(booking['eventType'] ?? 'Photography Project',
                                    style: GoogleFonts.outfit(fontSize: 13, color: _BS.sub)),
                                if (booking['location'] != null)
                                  Text(booking['location'].toString(),
                                      style: GoogleFonts.outfit(fontSize: 12, color: _BS.sub)),
                                const SizedBox(height: 10),
                                if (status == 'pending')
                                  Row(
                                    children: [
                                      Expanded(
                                        child: OutlinedButton(
                                          style: OutlinedButton.styleFrom(foregroundColor: _BS.rejectedTxt),
                                          onPressed: () => _respondToInvitation(invId, 'rejected', setModalState),
                                          child: const Text('Reject'),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: ElevatedButton(
                                          style: ElevatedButton.styleFrom(backgroundColor: Colors.green),
                                          onPressed: () => _respondToInvitation(invId, 'accepted', setModalState),
                                          child: const Text('Accept'),
                                        ),
                                      ),
                                    ],
                                  )
                                else
                                  Text(status.toUpperCase(),
                                      style: GoogleFonts.outfit(
                                          fontSize: 12, fontWeight: FontWeight.bold, color: _BS.sub)),
                              ],
                            ),
                          );
                        },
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

  void _showInviteFreelancerModal(Map<String, dynamic> booking) async {
    // Fetch available freelancers from backend
    List<dynamic> freelancers = [];
    bool isFetching = true;
    bool fetchStarted = false;
    bool loadFailed = false;
    final searchCtrl = TextEditingController();
    String query = '';

    // Real-time search: matches name, city or any category, as you type.
    bool matches(dynamic f) {
      final q = query.trim().toLowerCase();
      if (q.isEmpty) return true;
      final u = (f is Map ? f['user'] : null) as Map? ?? const {};
      final hay = [
        u['fullName'],
        (f['location'] as Map?)?['city'],
        ...((f['categories'] as List?) ?? const []),
      ].whereType<Object>().map((e) => e.toString().toLowerCase()).join(' ');
      return q.split(RegExp(r'\s+')).every(hay.contains);
    }

    showModalBottomSheet(
      context: context,
      backgroundColor: _BS.card,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            void load() {
              final eventDate = booking['eventDate'] != null ? Uri.encodeComponent(booking['eventDate'].toString()) : '';
              // A multi-day event needs freelancers who are free on every day.
              final days = eventDaysOf(booking);
              final url = eventDate.isNotEmpty
                  ? '/freelancers/search?eventDate=$eventDate${days > 1 ? '&eventDays=$days' : ''}'
                  : '/freelancers/search';
              ApiClient.get(url).then((res) {
                if (!ctx.mounted) return;
                if (res.statusCode == 200) {
                  final data = jsonDecode(res.body);
                  setModalState(() {
                    freelancers = data['data'] ?? [];
                    isFetching = false;
                    loadFailed = false;
                  });
                } else {
                  setModalState(() { isFetching = false; loadFailed = true; });
                }
              }).catchError((_) {
                if (ctx.mounted) setModalState(() { isFetching = false; loadFailed = true; });
              });
            }

            if (isFetching && !fetchStarted) {
              fetchStarted = true;
              load(); // once; Retry calls it again
            }

            final media = MediaQuery.of(ctx);
            final keyboard = media.viewInsets.bottom;
            final shown = freelancers.where(matches).toList();

            return Container(
              padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + keyboard),
              // Room for the keyboard while searching.
              height: media.size.height * 0.65 + keyboard > media.size.height * 0.92
                  ? media.size.height * 0.92
                  : media.size.height * 0.65 + keyboard,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Invite Freelancers to Project',
                              style: GoogleFonts.outfit(
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                  color: _BS.text)),
                          Text('Contractor Collaboration (FR-5)',
                              style: GoogleFonts.outfit(
                                  fontSize: 12, color: _BS.sub)),
                        ],
                      ),
                      IconButton(
                        icon: const Icon(Icons.close, color: _BS.sub),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const Divider(color: _BS.border),
                  const SizedBox(height: 10),
                  if (!isFetching && !loadFailed && freelancers.isNotEmpty) ...[
                    TextField(
                      controller: searchCtrl,
                      onChanged: (v) => setModalState(() => query = v),
                      textInputAction: TextInputAction.search,
                      style: GoogleFonts.outfit(color: _BS.text),
                      decoration: InputDecoration(
                        hintText: 'Search by name, city or category',
                        hintStyle: GoogleFonts.outfit(color: _BS.sub),
                        prefixIcon: const Icon(Icons.search, color: _BS.sub),
                        suffixIcon: query.isEmpty
                            ? null
                            : IconButton(
                                tooltip: 'Clear search',
                                icon: const Icon(Icons.close, color: _BS.sub),
                                onPressed: () => setModalState(() {
                                  searchCtrl.clear();
                                  query = '';
                                }),
                              ),
                        filled: true,
                        fillColor: _BS.secondary,
                        contentPadding: const EdgeInsets.symmetric(vertical: 12),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: const BorderSide(color: _BS.border),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: const BorderSide(color: _BS.border),
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.only(top: 6, bottom: 8),
                      child: Text(
                        query.isEmpty
                            ? (eventDaysOf(booking) > 1
                                ? '${freelancers.length} available on all ${eventDaysOf(booking)} days'
                                : '${freelancers.length} available on the event date')
                            : '${shown.length} of ${freelancers.length} match',
                        style: GoogleFonts.outfit(fontSize: 12, color: _BS.sub),
                      ),
                    ),
                  ],
                  if (isFetching)
                    const Expanded(
                      child: Center(
                        child: CircularProgressIndicator(color: _BS.primary),
                      ),
                    )
                  else if (loadFailed)
                    Expanded(
                      child: LoadErrorView(
                        title: "Couldn't load freelancers",
                        onRetry: () {
                          setModalState(() { isFetching = true; loadFailed = false; });
                          load();
                        },
                      ),
                    )
                  else if (freelancers.isEmpty)
                    Expanded(
                      child: Center(
                        child: Text(
                          eventDaysOf(booking) > 1
                              ? 'No freelancers are free on all ${eventDaysOf(booking)} days of the event.'
                              : 'No freelancers are free on the event date.',
                          style: GoogleFonts.outfit(color: _BS.sub),
                        ),
                      ),
                    )
                  else if (shown.isEmpty)
                    Expanded(
                      child: Center(
                        child: Text(
                          'No freelancer matches "${query.trim()}".',
                          textAlign: TextAlign.center,
                          style: GoogleFonts.outfit(color: _BS.sub),
                        ),
                      ),
                    )
                  else
                    Expanded(
                      child: ListView.separated(
                        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                        itemCount: shown.length,
                        separatorBuilder: (context, index) =>
                            const SizedBox(height: 10),
                        itemBuilder: (context, idx) {
                          final f = shown[idx];
                          final fUser = f['user'] as Map<String, dynamic>? ?? {};
                          final fName = fUser['fullName'] ?? 'Freelancer';
                          final fAvatar = fUser['avatar'] ?? '';
                          final fCity = ((f['location'] as Map?)?['city'] ?? '').toString();
                          final fCats = ((f['categories'] as List?) ?? const []).map((e) => e.toString()).join(' · ');
                          final fSub = [fCity, fCats].where((e) => e.isNotEmpty).join(' · ');
                          final fId = fUser['_id'] ?? fUser['id'];

                          return GestureDetector(
                            onTap: () {
                              final bId = booking['_id'] ?? booking['id'];
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => PhotographerProfileScreen(photographerData: f, inviteBookingId: bId),
                                ),
                              );
                            },
                            child: Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: _BS.secondary,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: _BS.border),
                              ),
                              child: Row(
                              children: [
                                CircleAvatar(
                                  radius: 20,
                                  backgroundImage: NetworkImage(
                                    fAvatar.isNotEmpty
                                        ? fAvatar
                                        : 'https://api.dicebear.com/7.x/initials/png?seed=$fName',
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(fName,
                                          style: GoogleFonts.outfit(
                                              fontSize: 15,
                                              fontWeight: FontWeight.bold,
                                              color: _BS.text)),
                                      if (fSub.isNotEmpty)
                                        Text(fSub,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: GoogleFonts.outfit(
                                                fontSize: 12, color: _BS.sub)),
                                    ],
                                  ),
                                ),
                                ElevatedButton(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: _BS.primary,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                  ),
                                  onPressed: () async {
                                    final nav = Navigator.of(ctx);
                                    final scaf = ScaffoldMessenger.of(context);
                                    try {
                                      final bId = booking['_id'] ?? booking['id'];
                                      final res = await ApiClient.post(
                                        '/freelancers/invite',
                                        {'freelancerId': fId, 'bookingId': bId},
                                      );
                                      if (res.statusCode >= 200 && res.statusCode < 300) {
                                        nav.pop();
                                        scaf.showSnackBar(
                                          SnackBar(
                                            content: Text('Invitation sent to $fName!'),
                                            backgroundColor: Colors.green,
                                          ),
                                        );
                                        _fetchBookings();
                                      } else {
                                        final errData = jsonDecode(res.body);
                                        scaf.showSnackBar(
                                          SnackBar(
                                            content: Text(errData['message'] ?? 'Failed'),
                                            backgroundColor: Colors.redAccent,
                                          ),
                                        );
                                      }
                                    } catch (e) {
                                      scaf.showSnackBar(
                                        SnackBar(
                                          content: Text('Error: $e'),
                                          backgroundColor: Colors.redAccent,
                                        ),
                                      );
                                    }
                                  },
                                  child: Text('Invite',
                                      style: GoogleFonts.outfit(
                                          color: Colors.white,
                                          fontWeight: FontWeight.bold)),
                                )
                              ],
                            ),
                          ),
                        );
                      },
                      ),
                    ),
                ],
              ),
            );
          },
        );
      },
    ).whenComplete(searchCtrl.dispose);
  }

  List<dynamic> get _filteredBookings {
    if (_activeFilter == 'All') return _bookings;
    final allowed = _filterStatuses[_activeFilter] ?? const <String>{};
    return _bookings.where((b) => allowed.contains(_normalizedStatus(b['status']))).toList();
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    final role = auth.mode; // active mode, not primary role
    final isPhotographer = role == 'photographer';

    return Scaffold(
      backgroundColor: _BS.bg,
      appBar: AppBar(
        backgroundColor: _BS.bg,
        elevation: 0,
        automaticallyImplyLeading: false,
        leading: Navigator.canPop(context) ? IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: _BS.text, size: 18),
          onPressed: () => Navigator.maybePop(context),
        ) : null,
        title: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: _BS.primary.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.calendar_month, color: _BS.primary, size: 22),
            ),
            const SizedBox(width: 12),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Bookings & Appointments',
                  style: GoogleFonts.outfit(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: _BS.text,
                  ),
                ),
                Text(
                  isPhotographer ? 'Contractor Management' : 'My Shoot Requests',
                  style: GoogleFonts.outfit(fontSize: 12, color: _BS.sub),
                ),
              ],
            ),
          ],
        ),
        actions: [
          if (isPhotographer)
            Stack(
              alignment: Alignment.center,
              children: [
                IconButton(
                  icon: const Icon(Icons.mail_outline, color: _BS.sub),
                  onPressed: _showInvitationsModal,
                  tooltip: 'Project Invitations',
                ),
                if (_invitations.where((i) => (i['status'] ?? 'pending') == 'pending').isNotEmpty)
                  Positioned(
                    top: 8,
                    right: 8,
                    child: Container(
                      padding: const EdgeInsets.all(3),
                      decoration: const BoxDecoration(color: Colors.redAccent, shape: BoxShape.circle),
                      constraints: const BoxConstraints(minWidth: 14, minHeight: 14),
                      child: Text(
                        '${_invitations.where((i) => (i['status'] ?? 'pending') == 'pending').length}',
                        style: const TextStyle(color: Colors.white, fontSize: 9),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
              ],
            ),
          IconButton(
            icon: const Icon(Icons.refresh, color: _BS.sub),
            onPressed: () {
              _fetchBookings();
              if (isPhotographer) _fetchInvitations();
            },
            tooltip: 'Refresh Bookings',
          )
        ],
      ),
      body: Column(
        children: [
          // ── Filter Chips Row ────────────────────────────────────────────────
          Container(
            height: 46,
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              scrollDirection: Axis.horizontal,
              itemCount: _filterCategories.length,
              separatorBuilder: (context, index) => const SizedBox(width: 8),
              itemBuilder: (context, idx) {
                final category = _filterCategories[idx];
                final isSelected = _activeFilter == category;
                return GestureDetector(
                  onTap: () => setState(() => _activeFilter = category),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    padding:
                        const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                    decoration: BoxDecoration(
                      color: isSelected ? _BS.primary : _BS.card,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: isSelected ? _BS.primary : _BS.border,
                        width: 1,
                      ),
                    ),
                    child: Text(
                      category,
                      style: GoogleFonts.outfit(
                        fontSize: 13,
                        fontWeight:
                            isSelected ? FontWeight.bold : FontWeight.w500,
                        color: isSelected ? Colors.white : _BS.sub,
                      ),
                    ),
                  ),
                );
              },
            ),
          ),

          const SizedBox(height: 8),

          // Tell the photographer up front what stops them accepting bookings.
          if (isPhotographer &&
              _bookingReadiness != null &&
              !_bookingReadiness!.isComplete)
            ProfileProgressBanner(
              completeness: _bookingReadiness!,
              message: 'Finish your profile to accept bookings',
              onContinue: () => _openBookingGuide(),
            ),

          // ── Main Bookings Content ───────────────────────────────────────────
          Expanded(
            child: RefreshIndicator(
              color: _BS.primary,
              backgroundColor: _BS.card,
              onRefresh: _fetchBookings,
              child: _isLoading
                  ? const Center(child: CircularProgressIndicator(color: _BS.primary))
                  : _filteredBookings.isEmpty
                      ? (_loadFailed
                          ? LoadErrorView(title: "Couldn't load your bookings", onRetry: _fetchBookings)
                          : _buildEmptyState(isPhotographer))
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                          itemCount: _filteredBookings.length,
                          separatorBuilder: (context, index) => const SizedBox(height: 12),
                          itemBuilder: (context, idx) {
                            final booking = _filteredBookings[idx];
                            return _buildBookingCard(booking, isPhotographer);
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState(bool isPhotographer) {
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
                color: _BS.card,
                shape: BoxShape.circle,
                border: Border.all(color: _BS.border),
              ),
              child: const Icon(Icons.event_busy_outlined,
                  size: 48, color: _BS.sub),
            ),
            const SizedBox(height: 16),
            Text(
              _activeFilter == 'All'
                  ? 'No Bookings Found'
                  : 'No $_activeFilter Bookings',
              style: GoogleFonts.outfit(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: _BS.text,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              isPhotographer
                  ? 'You will receive booking requests from clients here.'
                  : 'Submit a booking request to a photographer to get started!',
              textAlign: TextAlign.center,
              style: GoogleFonts.outfit(fontSize: 13, color: _BS.sub),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBookingCard(Map<String, dynamic> booking, bool isPhotographer) {
    final status = _normalizedStatus(booking['status']);
    
    // Target display user: Photographer sees Client; Client sees Photographer (Contractor)
    final otherUser = isPhotographer
        ? _asMap(booking['client'])
        : _asMap(booking['contractor']);

    final name = otherUser['fullName']?.toString() ?? (isPhotographer ? 'Client User' : 'Photographer');
    final avatar = otherUser['avatar']?.toString() ?? '';
    final eventType = booking['eventType']?.toString() ?? 'Photo Shoot';
    final location = booking['location']?.toString() ?? 'Location not specified';
    final price = booking['agreedPrice'] ?? booking['totalAmount'] ?? 0;
    
    final formattedDate = describeBookingWhen(booking);
    final bookingId = (booking['_id'] ?? booking['id'])?.toString();
    final busy = bookingId != null && _busyIds.contains(bookingId);

    return GestureDetector(
      onTap: () {
        final bId = booking['_id'] ?? booking['id'];
        if (bId != null) {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => BookingDetailsScreen(bookingId: bId.toString()),
            ),
          ).then((_) => _fetchBookings(silent: true));
        }
      },
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: _BS.card,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: _BS.border, width: 0.8),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.2),
              blurRadius: 8,
              offset: const Offset(0, 4),
            )
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Top Row: User Avatar/Name + Status Pill
            Row(
              children: [
                CircleAvatar(
                  radius: 20,
                  backgroundColor: _BS.secondary,
                  backgroundImage: NetworkImage(
                    avatar.isNotEmpty
                        ? avatar
                        : 'https://api.dicebear.com/7.x/initials/png?seed=$name',
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name,
                        style: GoogleFonts.outfit(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                          color: _BS.text,
                        ),
                      ),
                      Text(
                        isPhotographer ? 'Client Request' : 'Contractor',
                        style: GoogleFonts.outfit(
                          fontSize: 11,
                          color: _BS.sub,
                        ),
                      ),
                    ],
                  ),
                ),
                _buildStatusPill(status),
                PopupMenuButton<String>(
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(),
                  icon: const Icon(Icons.more_vert, color: _BS.sub, size: 20),
                  color: _BS.card,
                  elevation: 6,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                    side: const BorderSide(color: _BS.border),
                  ),
                  onSelected: (val) {
                    if (val == 'dispute') {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => ComplaintScreen(
                            bookingId: booking['_id']?.toString(),
                          ),
                        ),
                      );
                    }
                  },
                  itemBuilder: (ctx) => [
                    PopupMenuItem(
                      value: 'dispute',
                      child: Row(
                        children: [
                          const Icon(Icons.report_problem_outlined, color: Colors.orangeAccent, size: 18),
                          const SizedBox(width: 10),
                          Text(
                            'Report / Dispute (FR-15)',
                            style: GoogleFonts.outfit(color: _BS.text, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),

            const SizedBox(height: 12),
            const Divider(color: _BS.border, height: 1),
            const SizedBox(height: 12),

            // Middle: Event Details
            Row(
              children: [
                const Icon(Icons.camera_alt_outlined, color: _BS.primary, size: 16),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    eventType,
                    style: GoogleFonts.outfit(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: _BS.text,
                    ),
                  ),
                ),
                Text(
                  'PKR $price',
                  style: GoogleFonts.outfit(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: const Color(0xFF34D399),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 6),

            Row(
              children: [
                const Icon(Icons.event_outlined, color: _BS.sub, size: 14),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    formattedDate,
                    style: GoogleFonts.outfit(fontSize: 12, color: _BS.sub),
                  ),
                ),
              ],
            ),
            if (_asMap(booking['rescheduleRequest'])['status'] == 'pending') ...[
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: const Color(0x2260A5FA),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.event_repeat_rounded, size: 13, color: Color(0xFF60A5FA)),
                  const SizedBox(width: 4),
                  Text('New time requested',
                      style: GoogleFonts.outfit(fontSize: 11.5, color: const Color(0xFF93C5FD), fontWeight: FontWeight.w600)),
                ]),
              ),
            ],

            const SizedBox(height: 4),

            Row(
              children: [
                const Icon(Icons.location_on_outlined, color: _BS.sub, size: 14),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    location.toString(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.outfit(fontSize: 12, color: _BS.sub),
                  ),
                ),
              ],
            ),

            // Action Buttons for Photographers (Pending Status -> Accept / Reject)
            if (isPhotographer && status == 'pending') ...[
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: SizedBox(
                      height: 44,
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.green.shade600,
                          foregroundColor: Colors.white,
                          elevation: 0,
                          padding: EdgeInsets.zero,
                          alignment: Alignment.center,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        onPressed: busy || bookingId == null ? null : () => _updateStatus(bookingId, 'accepted'),
                        child: const Center(
                          child: Text(
                            'Accept Request',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: SizedBox(
                      height: 44,
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          side: const BorderSide(color: Colors.redAccent),
                          foregroundColor: Colors.redAccent,
                          padding: EdgeInsets.zero,
                          alignment: Alignment.center,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        onPressed: busy || bookingId == null ? null : () => _updateStatus(bookingId, 'rejected'),
                        child: const Center(
                          child: Text(
                            'Decline',
                            maxLines: 1,
                            style: TextStyle(
                              color: Colors.redAccent,
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],

            // Action Buttons for Photographers (Accepted Status -> Invite Freelancers FR-5)
            if (isPhotographer && (status == 'accepted' || status == 'confirmed')) ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                height: 44,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _BS.secondary,
                    side: const BorderSide(color: _BS.primary, width: 0.8),
                    foregroundColor: _BS.primary,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                  ),
                  icon: const Icon(Icons.person_add_alt, size: 16, color: _BS.primary),
                  label: Flexible(
                    child: Text(
                      'Invite Freelancers to Project (FR-5)',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: GoogleFonts.outfit(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: _BS.primary,
                      ),
                    ),
                  ),
                  onPressed: () => _showInviteFreelancerModal(booking),
                ),
              ),
            ],

            // Action Buttons for Client (Pending Status -> Cancel Request B-74)
            if (!isPhotographer && status == 'pending') ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                height: 44,
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    side: const BorderSide(color: Colors.redAccent),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                  onPressed: busy || bookingId == null ? null : () => _updateStatus(bookingId, 'cancelled'),
                  child: Text(
                    'Cancel Booking Request',
                    style: GoogleFonts.outfit(
                      fontSize: 13,
                      fontWeight: FontWeight.bold,
                      color: Colors.redAccent,
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildStatusPill(String status) {
    final style = bookingStatusStyle(status);
    final bg = style.bg;
    final txt = style.fg;
    final label = style.label;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        label,
        style: GoogleFonts.outfit(
          fontSize: 11,
          fontWeight: FontWeight.bold,
          color: txt,
        ),
      ),
    );
  }
}
