import 'main_navigation_screen.dart';
import 'package:flutter/material.dart';
import 'dart:convert';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import '../core/network/api_client.dart';
import '../core/utils/display_format.dart';
import '../providers/auth_provider.dart';
import '../shared/widgets/mode_switch_card.dart';
import '../shared/widgets/profile_setup_guide.dart';
import '../shared/widgets/booking_time_picker.dart';
import '../shared/booking_days.dart';
import 'auth_screen.dart';
import 'notifications_screen.dart';
import 'chat_screen.dart';
import 'create_post_screen.dart';
import 'post_detail_screen.dart';
import 'connections_screen.dart';
import 'saved_screen.dart';
import '../shared/share_profile.dart';
import '../shared/social_events.dart';
import '../services/saved_service.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Design System Constants (Matches Instagram Deep Dark Theme)
// ─────────────────────────────────────────────────────────────────────────────
class _S {
  static const bg       = Color(0xFF0D0D11);
  static const card     = Color(0xFF16161E);
  static const border   = Color(0xFF262636);
  static const primary  = Color(0xFF7C3AED); // Vibrant Purple accent
  static const secondary= Color(0xFF252536);
  static const text     = Color(0xFFF3F4F6);
  static const sub      = Color(0xFF9CA3AF);
  static const green    = Color(0xFF22C55E); // Booked status
  static const yellow   = Color(0xFFEAB308); // On Hold status
  static const greyDot  = Color(0xFF374151); // Free status
}

class PhotographerProfileScreen extends StatefulWidget {
  final Map<String, dynamic>? photographerData;
  final String? inviteBookingId;
  final String? photographerId;
  /// When set (e.g. from the chat setup guide), opens that setup step
  /// as soon as the profile has loaded. One of the completeness step keys.
  final String? setupStep;

  const PhotographerProfileScreen({
    super.key,
    this.photographerData,
    this.inviteBookingId,
    this.photographerId,
    this.setupStep,
  });

  @override
  State<PhotographerProfileScreen> createState() =>
      _PhotographerProfileScreenState();
}

class _PhotographerProfileScreenState extends State<PhotographerProfileScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  Map<String, dynamic> _fullProfile = {};
  List<dynamic> _reviews = [];
  Map<String, String> _availabilityMap = {}; // "YYYY-MM-DD" -> "booked" | "on-hold" | "available"
  bool _isLoading = true;
  List<dynamic> _posts = [];
  bool _isUploadingAvatar = false;
  String _selectedCategoryPill = 'All';
  ProfileCompleteness? _completeness;   // own profile only
  String? _highlightEquipmentId;        // briefly highlights a just-saved item
  bool _setupStepHandled = false;

  // Calendar State
  DateTime _currentMonth = DateTime(DateTime.now().year, DateTime.now().month, 1);
  DateTime _selectedDate = DateTime(DateTime.now().year, DateTime.now().month, DateTime.now().day);

  final List<String> _categoryPills = [
    'All',
    'Portraits',
    'Weddings',
    'Landscape',
    'Events',
    'Commercial'
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    if (widget.photographerData != null) {
      _fullProfile = widget.photographerData!;
    }
    _fetchProfileDetails();
    _seedDefaultCalendarData();
    SocialEvents.follows.addListener(_onFollowsChanged);
  }

  @override
  void dispose() {
    SocialEvents.follows.removeListener(_onFollowsChanged);
    _tabController.dispose();
    super.dispose();
  }

  bool _followBusy = false;

  /// A follow/unfollow happened somewhere in the app: refresh the counts
  /// quietly (this screen can stay alive as the Profile tab).
  Future<void> _onFollowsChanged() async {
    if (!mounted) return;
    final profileId = _fullProfile['_id']?.toString() ?? widget.photographerId;
    if (profileId == null) return;
    try {
      final res = await ApiClient.get('/photographers/profile/$profileId');
      if (res.statusCode != 200 || !mounted) return;
      final data = jsonDecode(res.body);
      final user = data['data']?['user'];
      if (data['success'] == true && user is Map) {
        setState(() => _fullProfile = {..._fullProfile, 'user': Map<String, dynamic>.from(user)});
      }
    } catch (_) {}
  }

  void _openConnections(int tab, {required bool own, String? userId, String? name}) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ConnectionsScreen(
          initialTab: tab,
          title: own ? 'Your network' : (name ?? 'Connections'),
          userId: own ? null : userId,
        ),
      ),
    );
  }

  void _openSaved() => Navigator.push(context, MaterialPageRoute(builder: (_) => const SavedScreen()));

  /// Follow / unfollow this photographer. Shows the server's message on failure.
  Future<void> _toggleFollow(String targetId, bool isFollowing, String name) async {
    if (_followBusy) return;
    setState(() => _followBusy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final res = isFollowing
          ? await ApiClient.delete('/users/$targetId/follow')
          : await ApiClient.post('/users/$targetId/follow', {});
      final body = jsonDecode(res.body);
      if (res.statusCode != 200 || body is! Map || body['success'] != true) {
        throw Exception(body is Map ? (body['message'] ?? 'Could not update follow.') : 'Could not update follow.');
      }
      SocialEvents.followChanged(); // refreshes this screen's counts and the Profile tab
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(SnackBar(
        behavior: SnackBarBehavior.floating,
        content: Text(isFollowing
            ? 'You unfollowed $name.'
            : 'You\'re following $name. See them in Profile › Following.'),
      ));
    } catch (e) {
      messenger.showSnackBar(SnackBar(
        content: Text(e.toString().replaceFirst('Exception: ', '')),
        backgroundColor: Colors.redAccent,
      ));
    } finally {
      if (mounted) setState(() => _followBusy = false);
    }
  }

  String _cleanAvatarUrl(String? url) {
    if (url == null || url.isEmpty) {
      return 'https://api.dicebear.com/7.x/initials/png?seed=PixelMatch';
    }
    return ApiClient.mediaUrl(url).replaceAll('/svg?', '/png?');
  }

  void _seedDefaultCalendarData() {
    // Availability is fetched live from backend in _fetchProfileDetails()
    _availabilityMap = {};
  }

  Future<void> _fetchProfileDetails() async {
    try {
      final auth = Provider.of<AuthProvider>(context, listen: false);
      final myUserId = auth.user?['_id']?.toString() ?? auth.user?['id']?.toString();

      String? profileId = widget.photographerId ??
          _fullProfile['_id']?.toString() ??
          _fullProfile['id']?.toString();
      
      // If we clicked the 'Profile' tab, we have no profileId. Try to use our own auth profileId.
      if (profileId == null && auth.user != null) {
        final pProfile = auth.user!['photographerProfile'];
        if (pProfile is Map) {
          profileId = pProfile['_id']?.toString() ?? pProfile['id']?.toString();
        } else {
          profileId = pProfile?.toString();
        }
      }

      if (profileId != null) {
        // Fetch full profile from backend
        final profileRes =
            await ApiClient.get('/photographers/profile/$profileId');
        if (profileRes.statusCode == 200) {
          final data = jsonDecode(profileRes.body);
          if (data['success'] == true && data['data'] != null) {
            setState(() {
              _fullProfile = data['data'];
            });
          }
        }

        // Fetch Availability
        final availRes =
            await ApiClient.get('/photographers/availability/$profileId');
        if (availRes.statusCode == 200) {
          final data = jsonDecode(availRes.body);
          if (data['success'] == true && data['data']?['dates'] != null) {
            final List dates = data['data']['dates'];
            for (var d in dates) {
              final dStr = d['date'].toString().split('T')[0];
              _availabilityMap[dStr] = d['status'] ?? 'available';
            }
          }
        }

        // Fetch Posts (Portfolio)
        final userObj = _fullProfile['user'];
        String? userId;
        if (userObj is Map) {
          userId = userObj['_id']?.toString() ?? userObj['id']?.toString();
        } else if (userObj is String && userObj.isNotEmpty) {
          userId = userObj;
        } else {
          userId = myUserId;
        }

        if (userId != null && userId.isNotEmpty) {
          final postsRes = await ApiClient.get('/posts/user/$userId');
          if (postsRes.statusCode == 200) {
            final data = jsonDecode(postsRes.body);
            if (data['success'] == true && data['data'] != null) {
              if (mounted) {
                setState(() {
                  _posts = data['data'];
                });
              }
            }
          }
        }

        // Fetch Reviews & Testimonials
        final List combinedReviews = [];
        final reviewRes = await ApiClient.get('/reviews/photographer/$profileId');
        if (reviewRes.statusCode == 200) {
          final data = jsonDecode(reviewRes.body);
          if (data['success'] == true && data['data'] != null) {
            combinedReviews.addAll(data['data']);
          }
        }

        final testiRes = await ApiClient.get('/testimonials/photographer/$profileId');
        if (testiRes.statusCode == 200) {
          final data = jsonDecode(testiRes.body);
          if (data['success'] == true && data['data'] != null) {
            combinedReviews.addAll(data['data']);
          }
        }

        // Newest first, booking reviews and testimonials together.
        combinedReviews.sort((a, b) => (b['createdAt'] ?? '').toString().compareTo((a['createdAt'] ?? '').toString()));
        setState(() {
          _reviews = combinedReviews;
        });
      }
    } catch (e) {
      debugPrint("Error fetching profile: $e");
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }

    await _refreshCompleteness();

    // Deep-link into a setup step (e.g. coming from the chat guide).
    if (!_setupStepHandled && widget.setupStep != null && mounted && _isViewingOwnProfile) {
      _setupStepHandled = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _runSetupStep(widget.setupStep!);
      });
    }
  }

  // Handle Logout action
  Future<void> _handleLogout() async {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    await auth.logout();
    if (mounted) {
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const AuthScreen()),
        (route) => false,
      );
    }
  }

  // Handle Share Profile action
  void _shareProfile() {
    final user = _fullProfile['user'] is Map ? _fullProfile['user'] as Map : const {};
    final name = user['fullName']?.toString() ?? 'Photographer';
    final profileId = _fullProfile['_id']?.toString() ?? widget.photographerId ?? '';
    showShareProfileSheet(context, name: name, id: profileId, own: _isViewingOwnProfile);
  }

  // Handle Profile Update (FR-2)
  static const int _minBioLength = 30; // mirrors backend profileCompleteness.js

  Future<List<String>> _loadPhotoCategories() async {
    const defaults = ['Wedding', 'Fashion', 'Corporate', 'Product', 'Landscape', 'Portrait'];
    try {
      final res = await ApiClient.get('/photographers/categories');
      final body = jsonDecode(res.body);
      if (res.statusCode == 200 && body['data'] is List && (body['data'] as List).isNotEmpty) {
        return (body['data'] as List).map((e) => e.toString()).toList();
      }
    } catch (_) {}
    return defaults;
  }

  Future<void> _openEditProfileDialog() async {
    final user = _fullProfile['user'] is Map ? Map<String, dynamic>.from(_fullProfile['user']) : <String, dynamic>{};
    final nameCtrl = TextEditingController(text: user['fullName']?.toString() ?? '');
    final bioCtrl = TextEditingController(text: _fullProfile['bio']?.toString() ?? '');
    final cityCtrl = TextEditingController(text: (_fullProfile['location'] as Map?)?['city']?.toString() ?? '');
    final phoneCtrl = TextEditingController(text: _fullProfile['phone']?.toString() ?? user['phone']?.toString() ?? '');
    final expCtrl = TextEditingController(
        text: (_fullProfile['experience'] ?? 0) == 0 ? '' : _fullProfile['experience'].toString());
    final priceCtrl = TextEditingController(
        text: (_fullProfile['basePrice'] ?? 0) == 0 ? '' : (_fullProfile['basePrice'] as num).toStringAsFixed(0));
    final websiteCtrl = TextEditingController(text: (_fullProfile['socialLinks'] as Map?)?['website']?.toString() ?? '');

    final selectedCategories =
        (_fullProfile['categories'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? <String>[];
    final availableCategories = await _loadPhotoCategories();
    for (final c in selectedCategories) {
      if (!availableCategories.contains(c)) availableCategories.add(c);
    }
    if (!mounted) return;
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          final bioLen = bioCtrl.text.trim().length;
          return Padding(
            padding: EdgeInsets.only(
              left: 20, right: 20, top: 20,
              bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _sheetHeader(ctx, 'Edit Photographer Profile'),
                  const SizedBox(height: 12),
                  _buildTextField('Full Name', nameCtrl),
                  const SizedBox(height: 10),
                  _buildTextField('City', cityCtrl),
                  const SizedBox(height: 10),
                  _liveTextField('Bio: what you shoot and your style', bioCtrl, () => setModalState(() {})),
                  Padding(
                    padding: const EdgeInsets.only(top: 4, left: 4),
                    child: Text(
                      bioLen >= _minBioLength
                          ? 'Looks good'
                          : '${_minBioLength - bioLen} more characters to complete this step',
                      style: GoogleFonts.outfit(
                          fontSize: 11, color: bioLen >= _minBioLength ? _S.green : _S.sub),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text('Specialties', style: GoogleFonts.outfit(color: _S.text, fontSize: 14)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: availableCategories.map((cat) {
                      final isSelected = selectedCategories.contains(cat);
                      return FilterChip(
                        label: Text(cat,
                            style: GoogleFonts.outfit(color: isSelected ? Colors.white : _S.text, fontSize: 13)),
                        selected: isSelected,
                        selectedColor: _S.primary,
                        checkmarkColor: Colors.white,
                        backgroundColor: _S.card,
                        side: BorderSide(color: isSelected ? _S.primary : _S.sub.withValues(alpha: 0.3)),
                        onSelected: (selected) => setModalState(() {
                          selected ? selectedCategories.add(cat) : selectedCategories.remove(cat);
                        }),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: _buildTextField('Experience (years)', expCtrl,
                            keyboardType: TextInputType.number,
                            inputFormatters: [FilteringTextInputFormatter.digitsOnly]),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _buildTextField('Starting price (PKR)', priceCtrl,
                            keyboardType: TextInputType.number,
                            inputFormatters: [FilteringTextInputFormatter.digitsOnly]),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  _buildTextField('Phone', phoneCtrl, keyboardType: TextInputType.phone),
                  const SizedBox(height: 10),
                  _buildTextField('Website', websiteCtrl, keyboardType: TextInputType.url),
                  const SizedBox(height: 16),
                  _primaryButton(
                    label: 'Save Changes',
                    isLoading: isSaving,
                    onPressed: () async {
                      if (nameCtrl.text.trim().isEmpty) {
                        _toast('Name cannot be empty', error: true);
                        return;
                      }
                      setModalState(() => isSaving = true);
                      final navigator = Navigator.of(ctx);
                      try {
                        final userRes = await ApiClient.put('/users/profile', {'fullName': nameCtrl.text.trim()});
                        final userBody = jsonDecode(userRes.body);
                        if (userRes.statusCode != 200 || userBody['success'] != true) {
                          throw Exception(userBody['message'] ?? 'Could not save your name');
                        }

                        final payload = <String, dynamic>{
                          'bio': bioCtrl.text.trim(),
                          'location': {'city': cityCtrl.text.trim(), 'country': 'Pakistan'},
                          'socialLinks': {'website': websiteCtrl.text.trim()},
                          'categories': selectedCategories,
                          'phone': phoneCtrl.text.trim(),
                          'experience': int.tryParse(expCtrl.text.trim()) ?? 0,
                          'basePrice': int.tryParse(priceCtrl.text.trim()) ?? 0,
                        };
                        final res = await ApiClient.put('/photographers/profile', payload);
                        final body = jsonDecode(res.body) as Map<String, dynamic>;
                        if (res.statusCode != 200 || body['success'] != true) {
                          throw Exception(body['message'] ?? 'Could not save profile');
                        }

                        if (mounted) {
                          setState(() {
                            final fresh = Map<String, dynamic>.from(body['data'] as Map);
                            // keep follower lists etc. from the richer existing user object
                            final mergedUser = Map<String, dynamic>.from(user)
                              ..['fullName'] = nameCtrl.text.trim();
                            fresh['user'] = mergedUser;
                            _fullProfile = {..._fullProfile, ...fresh};
                          });
                          _applyCompleteness(body['completeness']);
                        }
                        navigator.pop();
                        _toast('Profile saved');
                      } catch (e) {
                        setModalState(() => isSaving = false);
                        _toast(_errText(e), error: true);
                      }
                    },
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  // ── Open Booking Dialog (FR-5 Booking Management) ─────────────────────────
  void _openBookingDialog() {
    final user = _fullProfile['user'] as Map<String, dynamic>? ?? {};
    final photographerUserId = user['_id']?.toString() ?? user['id']?.toString() ?? _fullProfile['user']?.toString();
    final name = user['fullName'] ?? 'Photographer';

    DateTime selectedDate = DateTime.now().add(const Duration(days: 2));
    int selectedDays = 1; // multi-day event: same start time and hours each day
    String selectedSlot = 'evening';
    String selectedStart = '18:00';
    String selectedZone = defaultBookingTimeZone();
    String selectedEventType = 'Wedding / Portrait Shoot';
    final locationCtrl = TextEditingController(text: (_fullProfile['location'] as Map?)?['city'] ?? 'Lahore, Pakistan');
    final durationCtrl = TextEditingController(text: '4');
    final notesCtrl = TextEditingController();
    final priceCtrl = TextEditingController(text: '25000');

    final eventTypes = [
      'Wedding / Portrait Shoot',
      'Corporate Event',
      'Fashion / Commercial',
      'Landscape & Nature',
      'Personal Portrait'
    ];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        bool isSubmitting = false;
        String? inlineError;

        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.92),
              child: SingleChildScrollView(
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
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Book $name',
                              style: GoogleFonts.outfit(
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                  color: _S.text)),
                          Text('Pick a day, time of day and time zone',
                              style: GoogleFonts.outfit(fontSize: 12, color: _S.sub)),
                        ],
                      ),
                      IconButton(
                        icon: const Icon(Icons.close, color: _S.sub),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  // Date Picker Tile
                  GestureDetector(
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: selectedDate,
                        firstDate: DateTime.now(),
                        lastDate: DateTime.now().add(const Duration(days: 365)),
                      );
                      if (picked != null) {
                        setModalState(() => selectedDate = picked);
                      }
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        color: _S.secondary,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.calendar_month, color: _S.primary, size: 20),
                          const SizedBox(width: 10),
                          Text(
                            'Date: ${DateFormat('EEE, MMM d, yyyy').format(selectedDate)}',
                            style: GoogleFonts.outfit(color: _S.text, fontSize: 14),
                          ),
                          const Spacer(),
                          const Icon(Icons.arrow_drop_down, color: _S.sub),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),

                  EventDaysPicker(
                    value: selectedDays,
                    onChanged: (d) => setModalState(() => selectedDays = d),
                    accent: _S.primary,
                    text: _S.text,
                    muted: _S.sub,
                    border: _S.border,
                  ),
                  const SizedBox(height: 14),

                  BookingTimePicker(
                    date: selectedDate,
                    slotKey: selectedSlot,
                    startTime: selectedStart,
                    timeZone: selectedZone,
                    onSlotChanged: (k) => setModalState(() {
                      selectedSlot = k;
                      final times = bookingSlotByKey(k)!.startTimes;
                      if (!times.contains(selectedStart)) selectedStart = times.first;
                    }),
                    onTimeChanged: (t) => setModalState(() => selectedStart = t),
                    onZoneChanged: (z) => setModalState(() => selectedZone = z),
                  ),
                  const SizedBox(height: 12),

                  // Summary of what will be requested
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: _S.primary.withValues(alpha: 0.10),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: _S.primary.withValues(alpha: 0.35)),
                    ),
                    child: Row(children: [
                      const Icon(Icons.event_available_rounded, color: Color(0xFFC4B5FD), size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          '${selectedDays > 1 ? '$selectedDays days, ${eventDateRange(selectedDate, selectedDays)}' : DateFormat('EEE, d MMM').format(selectedDate)} · '
                          '${selectedDays > 1 ? 'daily at ' : ''}${formatHhmm(selectedStart)} '
                          '(${bookingSlotByKey(selectedSlot)!.label}) · ${bookingZoneById(selectedZone).gmt}',
                          style: GoogleFonts.outfit(color: _S.text, fontSize: 13, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ]),
                  ),
                  const SizedBox(height: 14),

                  // Event Type Dropdown
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    decoration: BoxDecoration(
                      color: _S.secondary,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<String>(
                        value: selectedEventType,
                        isExpanded: true,
                        dropdownColor: _S.secondary,
                        style: GoogleFonts.outfit(color: _S.text, fontSize: 14),
                        items: eventTypes.map((et) {
                          return DropdownMenuItem(value: et, child: Text(et));
                        }).toList(),
                        onChanged: (val) {
                          if (val != null) setModalState(() => selectedEventType = val);
                        },
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),

                  _buildTextField('Location', locationCtrl),
                  const SizedBox(height: 10),

                  Row(
                    children: [
                      Expanded(
                        child: _buildTextField(
                          selectedDays > 1 ? 'Hours per day' : 'Duration (Hours)', 
                          durationCtrl,
                          keyboardType: TextInputType.number,
                          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                        )
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _buildTextField(
                          selectedDays > 1 ? 'Total price, all days (PKR)' : 'Price (PKR)', 
                          priceCtrl,
                          keyboardType: TextInputType.number,
                          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                        )
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),

                  _buildTextField('Special Instructions / Notes', notesCtrl, maxLines: 2),
                  const SizedBox(height: 16),

                  if (inlineError != null) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      width: double.infinity,
                      decoration: BoxDecoration(
                        color: Colors.red.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.redAccent.withValues(alpha: 0.5)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.error_outline, color: Colors.redAccent, size: 18),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              inlineError!,
                              style: GoogleFonts.outfit(color: Colors.redAccent, fontSize: 13),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],

                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _S.primary,
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: isSubmitting
                          ? null
                          : () async {
                              setModalState(() => isSubmitting = true);
                              final nav = Navigator.of(ctx);
                              final scaf = ScaffoldMessenger.of(context);

                              try {
                                final loc = locationCtrl.text.trim();
                                final dur = int.tryParse(durationCtrl.text.trim());
                                final price = double.tryParse(priceCtrl.text.trim());

                                if (loc.isEmpty) {
                                  setModalState(() {
                                    inlineError = 'Location is required';
                                    isSubmitting = false;
                                  });
                                  return;
                                }
                                if (dur == null || dur <= 0) {
                                  setModalState(() {
                                    inlineError = 'Valid duration is required';
                                    isSubmitting = false;
                                  });
                                  return;
                                }
                                if (price == null || price <= 0) {
                                  setModalState(() {
                                    inlineError = 'Valid price is required';
                                    isSubmitting = false;
                                  });
                                  return;
                                }

                                setModalState(() => inlineError = null);

                                final payload = {
                                  'photographerId': photographerUserId,
                                  'contractorId': photographerUserId,
                                  // Calendar date + local start time + zone; server computes the exact UTC start
                                  'eventDate': DateFormat('yyyy-MM-dd').format(selectedDate),
                                  'startTime': selectedStart,
                                  'timeSlot': selectedSlot,
                                  'timeZone': selectedZone,
                                  'eventType': selectedEventType,
                                  'location': loc,
                                  'duration': dur,
                                  'eventDays': selectedDays,
                                  'notes': notesCtrl.text.trim(),
                                  'agreedPrice': price,
                                  'idempotencyKey': 'booking_${DateTime.now().millisecondsSinceEpoch}',
                                };

                                final res = await ApiClient.post('/bookings', payload);
                                final data = jsonDecode(res.body);

                                if (res.statusCode == 201 || res.statusCode == 200) {
                                  nav.pop();
                                  scaf.showSnackBar(
                                    SnackBar(
                                      content: Text(
                                          selectedDays > 1
                                              ? 'Booking requested: $selectedDays days, ${eventDateRange(selectedDate, selectedDays)}, daily at ${formatHhmm(selectedStart)}'
                                              : 'Booking requested for ${DateFormat('EEE, d MMM').format(selectedDate)} at ${formatHhmm(selectedStart)}'),
                                      backgroundColor: _S.green,
                                    ),
                                  );
                                } else {
                                  setModalState(() {
                                    isSubmitting = false;
                                    inlineError = data['message'] ?? 'Failed to submit booking';
                                  });
                                }
                              } catch (e) {
                                setModalState(() {
                                  isSubmitting = false;
                                  inlineError = 'Submit error: $e';
                                });
                              }
                            },
                      child: isSubmitting
                          ? const SizedBox(
                              width: 24,
                              height: 24,
                              child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                            )
                          : Text('Submit Booking Request',
                              style: GoogleFonts.outfit(
                                  fontSize: 16,
                                  fontWeight: FontWeight.bold,
                                  color: Colors.white)),
                    ),
                  ),
                ],
              ),
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildTextField(String label, TextEditingController controller,
      {int maxLines = 1, TextInputType? keyboardType, List<TextInputFormatter>? inputFormatters}) {
    return TextField(
      controller: controller,
      maxLines: maxLines,
      keyboardType: keyboardType,
      inputFormatters: inputFormatters,
      style: GoogleFonts.outfit(color: _S.text, fontSize: 14),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.outfit(color: _S.sub, fontSize: 12),
        filled: true,
        fillColor: _S.secondary,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide.none,
        ),
      ),
    );
  }

  // ── Avatar Upload (own profile only) ────────────────────────────────────
  Future<void> _pickAndUploadAvatar() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(source: ImageSource.gallery, imageQuality: 85);
    if (file == null) return;
    setState(() => _isUploadingAvatar = true);
    try {
      final bytes = await file.readAsBytes();
      final token = await ApiClient.getToken();
      final request = http.MultipartRequest(
        'POST', Uri.parse('${ApiClient.baseUrl}/users/avatar'),
      )
        ..headers['Authorization'] = 'Bearer $token'
        ..files.add(http.MultipartFile.fromBytes(
          'avatar', bytes,
          filename: file.name,
          contentType: MediaType('image', 'jpeg'),
        ));
      final streamed = await request.send();
      final response = await http.Response.fromStream(streamed);
      if (response.statusCode == 200) {
        await _fetchProfileDetails();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Avatar updated!'), backgroundColor: _S.green),
          );
        }
      } else {
        throw Exception(jsonDecode(response.body)['message'] ?? 'Upload failed');
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Avatar upload failed: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isUploadingAvatar = false);
    }
  }

  // ── Instagram-style flat button ───────────────────────────────────────────
  Widget _igBtn(String label, {VoidCallback? onTap, IconData? icon}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 32,
        decoration: BoxDecoration(
          color: _S.secondary,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: _S.border, width: 0.8),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 14, color: _S.text),
              const SizedBox(width: 4),
            ],
            Text(label,
                style: GoogleFonts.outfit(
                    fontSize: 13, fontWeight: FontWeight.w600, color: _S.text)),
          ],
        ),
      ),
    );
  }

  Widget _igSquareBtn(IconData icon, {VoidCallback? onTap, String? tooltip}) {
    return Tooltip(
      message: tooltip ?? '',
      child: Semantics(
        button: true,
        label: tooltip,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Container(
            width: 36, height: 32,
            decoration: BoxDecoration(
              color: _S.secondary,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: _S.border, width: 0.8),
            ),
            child: Icon(icon, size: 16, color: _S.text),
          ),
        ),
      ),
    );
  }

  Future<void> _startChat() async {
    final photographerUserId = widget.photographerData?['user']?['_id'] ?? widget.photographerData?['user']?.toString() ?? _fullProfile['user']?['_id'];
    if (photographerUserId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Cannot initialize chat without user ID')),
      );
      return;
    }

    try {
      final res = await ApiClient.post('/chat/conversations', {
        'recipientId': photographerUserId,
      });

      if (!mounted) return;

      if (res.statusCode == 200 || res.statusCode == 201) {
        final body = jsonDecode(res.body);
        if (body['success'] == true) {
          final convId = body['data']['_id'];
          final auth = Provider.of<AuthProvider>(context, listen: false);
          final rawUser = widget.photographerData?['user'] ?? _fullProfile['user'];
          final Map? partnerUser = rawUser is Map ? rawUser : null;

          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => ChatScreen(
                bookingId: convId,
                currentUserId: (auth.user?['_id'] ?? auth.user?['id'] ?? '').toString(),
                isConversation: true,
                chatTitle: partnerUser?['fullName'] ?? widget.photographerData?['fullName'] ?? 'Photographer',
                chatAvatar: partnerUser?['avatar'] ?? widget.photographerData?['avatar'],
                chatUserId: photographerUserId.toString(),
              ),
            ),
          );
        } else {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(body['message'] ?? 'Failed to initialize chat')),
          );
        }
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Failed to initialize chat')),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Error: $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Scaffold(
        backgroundColor: _S.bg,
        body: Center(child: CircularProgressIndicator(color: _S.primary)),
      );
    }
    
    if (_fullProfile.isEmpty) {
      return Scaffold(
        backgroundColor: _S.bg,
        appBar: AppBar(
          backgroundColor: _S.bg,
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back, color: _S.text),
            onPressed: () => MainNavigationScreen.goBack(context),
          ),
        ),
        body: Center(
          child: Text(
            "Photographer Profile Not Found.\n(If you are a Client, you do not have one yet!)",
            textAlign: TextAlign.center,
            style: GoogleFonts.outfit(color: _S.sub, fontSize: 16),
          ),
        ),
      );
    }

    final auth = Provider.of<AuthProvider>(context, listen: false);
    final user = _fullProfile['user'] as Map<String, dynamic>? ?? {};
    final authUserId = auth.user?['_id']?.toString() ?? auth.user?['id']?.toString();
    final profileUserId = user['_id']?.toString() ?? user['id']?.toString();
    final profileId = _fullProfile['_id']?.toString() ?? _fullProfile['id']?.toString();
    
    final authPhotographerProfile = auth.user?['photographerProfile'];
    final authPhotographerProfileId = (authPhotographerProfile is Map) 
        ? (authPhotographerProfile['_id']?.toString() ?? authPhotographerProfile['id']?.toString())
        : authPhotographerProfile?.toString();
    
    final isOwnProfile = (authUserId != null && authUserId == profileUserId) || 
                         (profileId != null && authPhotographerProfileId != null && profileId == authPhotographerProfileId);
    
    debugPrint('====== DEBUG =====');
    debugPrint('AuthUser: $authUserId');
    debugPrint('ProfileUser: $profileUserId');
    debugPrint('AuthPhotographerProfile: $authPhotographerProfileId');
    debugPrint('ProfileId: $profileId');
    debugPrint('isOwnProfile: $isOwnProfile');
    debugPrint('==================');
    
    final name = user['fullName'] as String? ?? 'Photographer';
    final avatar = user['avatar'] as String?;
    final city = (_fullProfile['location'] as Map?)?['city'] as String? ?? 'Pakistan';
    final bio = _fullProfile['bio'] as String? ?? '';
    final website = (_fullProfile['socialLinks'] as Map?)?['website'] as String? ?? '';
    final portfolio = _fullProfile['portfolio'] as List<dynamic>? ?? const [];
    final equipment = _fullProfile['equipment'] as List<dynamic>? ?? const [];
    final packages = _fullProfile['packages'] as List<dynamic>? ?? const [];

    final displayPosts = _posts.isNotEmpty ? _posts : portfolio;
    final postsCount = displayPosts.length;
    final followersList = user['followers'] as List? ?? [];
    final followingList = user['following'] as List? ?? [];
    final followersCount = followersList.length.toString();
    final followingCount = followingList.length.toString();
    final isFollowing = authUserId != null && followersList.contains(authUserId);

    return Scaffold(
      backgroundColor: _S.bg,
      appBar: AppBar(
        backgroundColor: _S.bg,
        elevation: 0,
        automaticallyImplyLeading: false,
        leading: Navigator.canPop(context)
            ? IconButton(
                icon: const Icon(Icons.arrow_back_ios_new, color: _S.text, size: 20),
                onPressed: () {
                  if (Navigator.canPop(context)) {
                    Navigator.pop(context);
                  }
                },
              )
            : null,
        title: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 220),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(
                child: Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.outfit(
                    fontSize: 17,
                    fontWeight: FontWeight.bold,
                    color: _S.text,
                  ),
                ),
              ),
              const SizedBox(width: 4),
              const Icon(Icons.verified, size: 16, color: _S.primary),
            ],
          ),
        ),
        centerTitle: true,
        actions: [
          IconButton(
            icon: const Icon(Icons.notifications_none, color: _S.text),
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => const NotificationsScreen(),
                ),
              );
            },
          ),
          PopupMenuButton<String>(
            icon: const Icon(Icons.more_vert, color: _S.text),
            color: _S.card,
            onSelected: (val) {
              if (val == 'edit') _openEditProfileDialog();
              if (val == 'logout') _handleLogout();
              if (val == 'share') _shareProfile();
              if (val == 'saved') _openSaved();
              if (val == 'people') _openConnections(ConnectionsScreen.discoverTab, own: true);
              if (val == 'report') {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(
                    content: Text('Report submitted. Our team will review this profile.'),
                    behavior: SnackBarBehavior.floating,
                  ),
                );
              }
            },
            itemBuilder: (context) => isOwnProfile
                ? [
                    PopupMenuItem(
                      value: 'edit',
                      child: Row(
                        children: [
                          const Icon(Icons.edit, color: _S.sub, size: 18),
                          const SizedBox(width: 10),
                          Text('Edit Profile',
                              style: GoogleFonts.outfit(color: _S.text)),
                        ],
                      ),
                    ),
                    PopupMenuItem(
                      value: 'share',
                      child: Row(
                        children: [
                          const Icon(Icons.share, color: _S.sub, size: 18),
                          const SizedBox(width: 10),
                          Text('Share Profile',
                              style: GoogleFonts.outfit(color: _S.text)),
                        ],
                      ),
                    ),
                    PopupMenuItem(
                      value: 'saved',
                      child: Row(
                        children: [
                          const Icon(Icons.bookmark_border_rounded, color: _S.sub, size: 18),
                          const SizedBox(width: 10),
                          Text('Saved', style: GoogleFonts.outfit(color: _S.text)),
                        ],
                      ),
                    ),
                    PopupMenuItem(
                      value: 'people',
                      child: Row(
                        children: [
                          const Icon(Icons.person_add_alt_1_outlined, color: _S.sub, size: 18),
                          const SizedBox(width: 10),
                          Text('Find people to follow', style: GoogleFonts.outfit(color: _S.text)),
                        ],
                      ),
                    ),
                    PopupMenuItem(
                      value: 'logout',
                      child: Row(
                        children: [
                          const Icon(Icons.logout, color: Colors.redAccent, size: 18),
                          const SizedBox(width: 10),
                          Text('Logout',
                              style: GoogleFonts.outfit(color: Colors.redAccent)),
                        ],
                      ),
                    ),
                  ]
                : [
                    PopupMenuItem(
                      value: 'share',
                      child: Row(
                        children: [
                          const Icon(Icons.share, color: _S.sub, size: 18),
                          const SizedBox(width: 10),
                          Text('Share Profile',
                              style: GoogleFonts.outfit(color: _S.text)),
                        ],
                      ),
                    ),
                    PopupMenuItem(
                      value: 'report',
                      child: Row(
                        children: [
                          const Icon(Icons.flag_outlined, color: Colors.orangeAccent, size: 18),
                          const SizedBox(width: 10),
                          Text('Report Profile',
                              style: GoogleFonts.outfit(color: Colors.orangeAccent)),
                        ],
                      ),
                    ),
                  ],
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: _S.primary))
          : NestedScrollView(
              headerSliverBuilder: (context, _) => [
                SliverToBoxAdapter(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // ── Profile Details Header ─────────────────────────────
                      Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 16, vertical: 8),
                        child: Row(
                          children: [
                            // Avatar (tappable on own profile)
                            GestureDetector(
                              onTap: isOwnProfile ? _pickAndUploadAvatar : null,
                              onLongPress: isOwnProfile ? _pickAndUploadAvatar : null,
                              child: Stack(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(3),
                                    decoration: const BoxDecoration(
                                      shape: BoxShape.circle,
                                      gradient: LinearGradient(
                                        colors: [_S.primary, Colors.purpleAccent],
                                      ),
                                    ),
                                    child: _isUploadingAvatar
                                        ? const SizedBox(
                                            width: 80, height: 80,
                                            child: CircularProgressIndicator(color: _S.primary, strokeWidth: 2),
                                          )
                                        : ClipOval(
                                            child: Image.network(
                                              _cleanAvatarUrl(avatar),
                                              width: 80,
                                              height: 80,
                                              fit: BoxFit.cover,
                                              errorBuilder: (_, __, ___) => Container(
                                                width: 80,
                                                height: 80,
                                                color: _S.secondary,
                                                child: const Icon(Icons.person, color: _S.sub, size: 36),
                                              ),
                                            ),
                                          ),
                                  ),
                                  if (isOwnProfile)
                                    Positioned(
                                      bottom: 2, right: 2,
                                      child: Container(
                                        width: 22, height: 22,
                                        decoration: const BoxDecoration(
                                          shape: BoxShape.circle,
                                          color: _S.primary,
                                        ),
                                        child: const Icon(Icons.add, color: Colors.white, size: 14),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 20),
                            // Stats Row
                            Expanded(
                              child: Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceAround,
                                children: [
                                  _buildStatCol(postsCount.toString(), 'Posts'),
                                  _buildStatCol(followersCount, 'Followers',
                                      onTap: () => _openConnections(0, own: isOwnProfile, userId: profileUserId, name: name)),
                                  _buildStatCol(followingCount, 'Following',
                                      onTap: () => _openConnections(1, own: isOwnProfile, userId: profileUserId, name: name)),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),

                      // Bio Details
                      Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 16, vertical: 4),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              style: GoogleFonts.outfit(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                                color: _S.text,
                              ),
                            ),
                            Text(
                              (_fullProfile['categories'] as List?)?.isNotEmpty == true
                                  ? (_fullProfile['categories'] as List).map((e) => e.toString()).join(' & ')
                                  : 'Photographer',
                              style: GoogleFonts.outfit(
                                  fontSize: 13, color: _S.primary),
                            ),
                            const SizedBox(height: 3),
                            Row(
                              children: [
                                const Icon(Icons.location_on_outlined,
                                    size: 14, color: _S.sub),
                                const SizedBox(width: 3),
                                Text(
                                  city,
                                  style: GoogleFonts.outfit(
                                      fontSize: 13, color: _S.sub),
                                ),
                              ],
                            ),
                            if (bio.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Text(
                                bio,
                                style: GoogleFonts.outfit(
                                    fontSize: 13, color: _S.text),
                              ),
                            ],
                            if (website.isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  const Icon(Icons.link, size: 14, color: _S.primary),
                                  const SizedBox(width: 4),
                                  Text(
                                    website,
                                    style: GoogleFonts.outfit(
                                      fontSize: 13,
                                      color: _S.primary,
                                      decoration: TextDecoration.underline,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),

                      // Action Buttons Row (Hidden if own profile)
                      if (!isOwnProfile)
                        Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            children: [
                              // Primary Book Now Button (FR-5 Booking Management)
                              SizedBox(
                                width: double.infinity,
                                height: 46,
                                child: ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: widget.inviteBookingId != null ? _S.green : _S.primary,
                                    elevation: 2,
                                    padding: const EdgeInsets.symmetric(horizontal: 16),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                  ),
                                  icon: Icon(
                                    widget.inviteBookingId != null ? Icons.group_add_outlined : Icons.calendar_month_outlined, 
                                    color: Colors.white, size: 18
                                  ),
                                  label: Text(
                                    widget.inviteBookingId != null ? 'Invite to Project' : 'Book Now',
                                    style: GoogleFonts.outfit(
                                      fontSize: 15,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.white,
                                    ),
                                  ),
                                  onPressed: () async {
                                    if (widget.inviteBookingId != null) {
                                      final targetId = profileUserId;
                                      if (targetId == null) return;
                                      final scaf = ScaffoldMessenger.of(context);
                                      final nav = Navigator.of(context);
                                      try {
                                        final res = await ApiClient.post(
                                          '/freelancers/invite',
                                          {'freelancerId': targetId, 'bookingId': widget.inviteBookingId},
                                        );
                                        if (res.statusCode >= 200 && res.statusCode < 300) {
                                          scaf.showSnackBar(
                                            const SnackBar(content: Text('Invitation sent!'), backgroundColor: Colors.green),
                                          );
                                          if (mounted) nav.pop(); // Go back to bookings screen
                                        } else {
                                          final errData = jsonDecode(res.body);
                                          scaf.showSnackBar(
                                            SnackBar(content: Text(errData['message'] ?? 'Failed'), backgroundColor: Colors.redAccent),
                                          );
                                        }
                                      } catch (e) {
                                        scaf.showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: Colors.redAccent));
                                      }
                                    } else {
                                      _openBookingDialog();
                                    }
                                  },
                                ),
                              ),
                              const SizedBox(height: 8),
                              Row(
                                children: [
                                  Expanded(
                                    child: SizedBox(
                                      height: 38,
                                      child: ElevatedButton(
                                        style: ElevatedButton.styleFrom(
                                          backgroundColor: _S.secondary,
                                          elevation: 0,
                                          padding: EdgeInsets.zero,
                                          shape: RoundedRectangleBorder(
                                            borderRadius: BorderRadius.circular(8),
                                          ),
                                        ),
                                        onPressed: (_followBusy || profileUserId == null)
                                            ? null
                                            : () => _toggleFollow(profileUserId, isFollowing, name),
                                        child: _followBusy
                                            ? const SizedBox(
                                                width: 16, height: 16,
                                                child: CircularProgressIndicator(strokeWidth: 2, color: _S.text))
                                            : Text(
                                          isFollowing ? 'Unfollow' : 'Follow',
                                          style: GoogleFonts.outfit(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                            color: _S.text,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: SizedBox(
                                      height: 38,
                                      child: ElevatedButton(
                                        style: ElevatedButton.styleFrom(
                                          backgroundColor: _S.secondary,
                                          elevation: 0,
                                          padding: EdgeInsets.zero,
                                          shape: RoundedRectangleBorder(
                                            borderRadius: BorderRadius.circular(8),
                                          ),
                                        ),
                                        onPressed: _startChat,
                                        child: Text(
                                          'Message',
                                          style: GoogleFonts.outfit(
                                            fontSize: 13,
                                            fontWeight: FontWeight.w600,
                                            color: _S.text,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      // Own-profile: setup progress until every step is done
                      if (isOwnProfile && _completeness != null && !_completeness!.isComplete)
                        ProfileProgressBanner(
                          completeness: _completeness!,
                          message: 'Finish your profile (${_completeness!.percent}%)',
                          onContinue: _openSetupGuide,
                        ),
                      // Own-profile: Edit Profile + Share Profile (Instagram-style)
                      if (isOwnProfile)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                          child: Row(
                            children: [
                              Expanded(
                                child: _igBtn('Edit profile', onTap: _openEditProfileDialog),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _igBtn('Share profile', icon: Icons.ios_share_outlined, onTap: _shareProfile),
                              ),
                              const SizedBox(width: 8),
                              _igSquareBtn(Icons.person_add_alt_1_outlined,
                                  tooltip: 'Find people to follow',
                                  onTap: () => _openConnections(ConnectionsScreen.discoverTab, own: true)),
                            ],
                          ),
                        ),
                      // Photographer <-> Client mode switch (Fiverr-style)
                      if (isOwnProfile) const ModeSwitchCard(),
                    ],
                  ),
                ),

                // ── 4 Main Icon Tabs ─────────────────────────────────────────
                SliverPersistentHeader(
                  delegate: _SliverAppBarDelegate(
                    TabBar(
                      controller: _tabController,
                      indicatorColor: _S.primary,
                      indicatorWeight: 2,
                      labelColor: _S.primary,
                      unselectedLabelColor: _S.sub,
                      labelStyle: GoogleFonts.outfit(fontSize: 11.5, fontWeight: FontWeight.w600),
                      unselectedLabelStyle: GoogleFonts.outfit(fontSize: 11.5),
                      // Icons with words: people recognise the tab instead of guessing.
                      tabs: const [
                        Tab(height: 56, iconMargin: EdgeInsets.only(bottom: 4), icon: Icon(Icons.grid_on, size: 20), text: 'Portfolio'),
                        Tab(height: 56, iconMargin: EdgeInsets.only(bottom: 4), icon: Icon(Icons.camera_alt_outlined, size: 20), text: 'Gear'),
                        Tab(height: 56, iconMargin: EdgeInsets.only(bottom: 4), icon: Icon(Icons.calendar_today_outlined, size: 20), text: 'Calendar'),
                        Tab(height: 56, iconMargin: EdgeInsets.only(bottom: 4), icon: Icon(Icons.reviews_outlined, size: 20), text: 'Reviews'),
                      ],
                    ),
                  ),
                  pinned: true,
                ),
              ],
              body: TabBarView(
                controller: _tabController,
                children: [
                  _buildPortfolioTab(portfolio, isOwnProfile: isOwnProfile),
                  _buildEquipmentTab(equipment, packages, isOwnProfile),
                  _buildSmartCalendarTab(isOwnProfile),
                  _buildTestimonialsTab(isOwnProfile: isOwnProfile, photographerId: profileId),
                ],
              ),
            ),
    );
  }

  /// Result from the post screen: an updated post (likes/comments) or
  /// `{_id, _deleted: true}` when the author deleted it.
  void _applyPostResult(Map<String, dynamic> result) {
    final id = result['_id']?.toString();
    if (id == null) return;
    setState(() {
      if (result['_deleted'] == true) {
        _posts = _posts.where((p) => p['_id']?.toString() != id).toList();
      } else {
        _posts = _posts.map((p) => p['_id']?.toString() == id ? result : p).toList();
      }
    });
  }

  /// Own profile: options for one photo (long-press a post, or tap a
  /// portfolio photo). Deleting removes only that photo.
  void _openPhotoOptions(Map<String, dynamic> item, {required bool isPost}) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 8),
            if (isPost)
              ListTile(
                leading: const Icon(Icons.open_in_full_rounded, color: _S.text),
                title: Text('Open post', style: GoogleFonts.outfit(color: _S.text)),
                onTap: () async {
                  Navigator.pop(ctx);
                  final updated = await Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => PostDetailScreen(post: item)),
                  );
                  if (updated is Map && mounted) _applyPostResult(Map<String, dynamic>.from(updated));
                },
              ),
            ListTile(
              leading: const Icon(Icons.delete_outline, color: Colors.redAccent),
              title: Text('Delete this photo', style: GoogleFonts.outfit(color: Colors.redAccent)),
              onTap: () {
                Navigator.pop(ctx);
                _deletePhoto(item, isPost: isPost);
              },
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Future<void> _deletePhoto(Map<String, dynamic> item, {required bool isPost}) async {
    final ok = await _confirm(
      title: 'Delete this photo?',
      message: isPost
          ? 'This post, its likes and comments will be removed for everyone. Your other photos stay.'
          : 'This photo will be removed from your portfolio. Your other photos stay.',
    );
    if (!ok) return;
    final id = item['_id']?.toString() ?? '';
    try {
      final res = await ApiClient.delete(isPost ? '/posts/$id' : '/photographers/portfolio/$id');
      final body = jsonDecode(res.body);
      if (res.statusCode != 200 || body is! Map || body['success'] != true) {
        throw Exception(body is Map ? (body['message'] ?? 'Delete failed') : 'Delete failed');
      }
      if (!mounted) return;
      setState(() {
        if (isPost) {
          _posts = _posts.where((p) => p['_id']?.toString() != id).toList();
        } else {
          _fullProfile = Map<String, dynamic>.from(_fullProfile);
          _fullProfile['portfolio'] = body['data'];
        }
      });
      if (isPost) SavedService.instance.forget(SavedKind.post, id);
      _toast('Photo deleted');
    } catch (e) {
      _toast(_errText(e), error: true);
    }
  }

  Widget _buildStatCol(String val, String label, {VoidCallback? onTap}) {
    final col = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(val,
            style: GoogleFonts.outfit(
                fontSize: 16, fontWeight: FontWeight.bold, color: _S.text)),
        const SizedBox(height: 2),
        Text(label,
            style: GoogleFonts.outfit(fontSize: 12, color: _S.sub)),
      ],
    );
    if (onTap == null) return col;
    return Semantics(
      button: true,
      label: '$val $label',
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 56, minHeight: 44),
          child: Center(child: col),
        ),
      ),
    );
  }

  // ── Tab 1: Portfolio Grid (Instagram Style) ────────────────────────────────
  Widget _buildPortfolioTab(List<dynamic> portfolio, {bool isOwnProfile = false}) {
    return Stack(
      children: [
        Column(
          children: [
            // Sub-Category Pills Bar
            Container(
              height: 44,
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                itemCount: _categoryPills.length,
                itemBuilder: (context, index) {
                  final cat = _categoryPills[index];
                  final isSelected = cat == _selectedCategoryPill;
                  return GestureDetector(
                    onTap: () => setState(() => _selectedCategoryPill = cat),
                    child: Container(
                      margin: const EdgeInsets.only(right: 8),
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                      decoration: BoxDecoration(
                        color: isSelected ? _S.primary : _S.secondary,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Center(
                        child: Text(
                          cat,
                          style: GoogleFonts.outfit(
                            fontSize: 12,
                            fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                            color: isSelected ? Colors.white : _S.sub,
                          ),
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
            // Photo Grid
            Expanded(
              child: (_posts.isEmpty && portfolio.isEmpty)
                  ? Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.photo_library_outlined, color: _S.sub, size: 52),
                          const SizedBox(height: 12),
                          Text('No posts yet',
                              style: GoogleFonts.outfit(color: _S.sub, fontSize: 15)),
                          if (isOwnProfile) ...[
                            const SizedBox(height: 6),
                            Text('Tap + to create your first post',
                                style: GoogleFonts.outfit(color: _S.sub, fontSize: 12)),
                          ],
                        ],
                      ),
                    )
                  : Builder(
                      builder: (context) {
                        final items = (_posts.isNotEmpty ? _posts : portfolio).where((item) {
                          if (_selectedCategoryPill == 'All') return true;
                          final category = (item['category'] ?? '').toString().toLowerCase();
                          final selected = _selectedCategoryPill.toLowerCase().replaceAll(RegExp(r's$'), '');
                          return category == selected || category == _selectedCategoryPill.toLowerCase();
                        }).toList();
                        return GridView.builder(
                          padding: const EdgeInsets.all(1),
                          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 3,
                            crossAxisSpacing: 2,
                            mainAxisSpacing: 2,
                          ),
                          itemCount: items.length,
                          itemBuilder: (context, index) {
                            final post = items[index];
                            final url = ApiClient.mediaUrl((post['imageUrl'] ?? post['url'])?.toString());
                            final isPost = _posts.isNotEmpty; // else: legacy portfolio item
                            return GestureDetector(
                              onTap: () async {
                                if (isPost) {
                                  final updatedPost = await Navigator.push(
                                    context,
                                    MaterialPageRoute(builder: (_) => PostDetailScreen(post: Map<String, dynamic>.from(post))),
                                  );
                                  if (updatedPost is Map && mounted) _applyPostResult(Map<String, dynamic>.from(updatedPost));
                                } else if (isOwnProfile) {
                                  _openPhotoOptions(Map<String, dynamic>.from(post), isPost: false);
                                }
                              },
                              onLongPress: isOwnProfile
                                  ? () => _openPhotoOptions(Map<String, dynamic>.from(post), isPost: isPost)
                                  : null,
                              child: Image.network(
                                url,
                                fit: BoxFit.cover,
                                loadingBuilder: (context, child, progress) => progress == null
                                    ? child
                                    : Container(color: _S.card, child: const Center(child: CircularProgressIndicator(strokeWidth: 2))),
                                errorBuilder: (context, error, stackTrace) => Container(
                                  color: _S.card,
                                  child: const Icon(Icons.photo, color: _S.sub),
                                ),
                              ),
                            );
                          },
                        );
                      },
                    ),
            ),
          ],
        ),
        // Upload FAB (own profile only)
        if (isOwnProfile)
          Positioned(
            bottom: 16, right: 16,
            child: GestureDetector(
              onTap: () async {
                final result = await Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const CreatePostScreen()),
                );
                if (result == true) {
                  _fetchProfileDetails();
                }
              },
              child: Container(
                width: 52, height: 52,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: _S.primary,
                  boxShadow: [
                    BoxShadow(
                      color: _S.primary.withValues(alpha: 0.5),
                      blurRadius: 14, spreadRadius: 2,
                    ),
                  ],
                ),
                child: const Icon(Icons.add, color: Colors.white, size: 28),
              ),
            ),
          ),
      ],
    );
  }

  // ── Tab 2: Equipment & Packages ────────────────────────────────────────────
  Widget _buildEquipmentTab(List<dynamic> equipment, List<dynamic> packages, bool isOwnProfile) {
    final pkgs = packages.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    final gear = equipment.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _sectionHeader('Packages & Rates', isOwnProfile ? () => _openPackageSheet() : null),
        const SizedBox(height: 10),
        if (pkgs.isEmpty)
          _emptyHint(
            isOwnProfile
                ? 'Add a package so clients know what they can book and for how much.'
                : 'No packages listed yet.',
            isOwnProfile ? 'Add package' : null,
            () => _openPackageSheet(),
          ),
        ...pkgs.map((pkg) => Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
              decoration: BoxDecoration(
                color: _S.card,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: _S.border, width: 0.5),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(pkg['title']?.toString() ?? 'Package',
                            style: GoogleFonts.outfit(color: _S.text, fontSize: 15, fontWeight: FontWeight.bold)),
                        const SizedBox(height: 2),
                        Text(
                          [
                            formatPkr(pkg['price']),
                            if (pkg['durationHours'] != null) '${pkg['durationHours']}h',
                          ].join('  ·  '),
                          style: GoogleFonts.outfit(color: _S.primary, fontSize: 14, fontWeight: FontWeight.w600),
                        ),
                        if ((pkg['description']?.toString() ?? '').isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(pkg['description'].toString(),
                              style: GoogleFonts.outfit(color: _S.sub, fontSize: 13)),
                        ],
                      ],
                    ),
                  ),
                  if (isOwnProfile)
                    _itemMenu(
                      onEdit: () => _openPackageSheet(existing: pkg),
                      onDelete: () => _deletePackage(pkg),
                    ),
                ],
              ),
            )),
        const SizedBox(height: 20),
        _sectionHeader('Gear & Equipment', isOwnProfile ? () => _openEquipmentSheet() : null),
        const SizedBox(height: 10),
        if (gear.isEmpty)
          _emptyHint(
            isOwnProfile
                ? 'Show clients the camera, lenses and lights you bring to a shoot.'
                : 'No equipment listed yet.',
            isOwnProfile ? 'Add your first gear' : null,
            () => _openEquipmentSheet(),
          ),
        ...gear.map((eq) {
          final imageUrl = (eq['image'] as Map?)?['url']?.toString();
          final specs = (eq['specs'] as List?)?.map((e) => e.toString()).where((s) => s.isNotEmpty).toList() ?? [];
          final brand = eq['brand']?.toString() ?? '';
          final highlighted = eq['_id']?.toString() == _highlightEquipmentId;
          return AnimatedContainer(
            duration: const Duration(milliseconds: 400),
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.fromLTRB(10, 10, 4, 10),
            decoration: BoxDecoration(
              color: highlighted ? _S.primary.withValues(alpha: 0.12) : _S.card,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: highlighted ? _S.primary : _S.border, width: highlighted ? 1.2 : 0.5),
            ),
            child: Row(
              children: [
                GestureDetector(
                  onTap: imageUrl != null ? () => _showImagePreview(imageUrl) : null,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Container(
                      width: 60, height: 60,
                      color: _S.secondary,
                      child: imageUrl != null
                          ? Image.network(imageUrl, fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) =>
                                  Icon(_equipmentIcon(eq['category']?.toString()), color: _S.primary))
                          : Icon(_equipmentIcon(eq['category']?.toString()), color: _S.primary, size: 26),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(eq['name']?.toString() ?? 'Equipment',
                          style: GoogleFonts.outfit(color: _S.text, fontSize: 14, fontWeight: FontWeight.w600)),
                      Text(
                        [if (brand.isNotEmpty) brand, eq['category']?.toString() ?? ''].where((s) => s.isNotEmpty).join(' · '),
                        style: GoogleFonts.outfit(color: _S.sub, fontSize: 12),
                      ),
                      if (specs.isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: specs
                              .map((s) => Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: _S.secondary,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(s, style: GoogleFonts.outfit(color: _S.text, fontSize: 11)),
                                  ))
                              .toList(),
                        ),
                      ],
                    ],
                  ),
                ),
                if (isOwnProfile)
                  _itemMenu(
                    onEdit: () => _openEquipmentSheet(existing: eq),
                    onDelete: () => _deleteEquipment(eq),
                  ),
              ],
            ),
          );
        }),
      ],
    );
  }

  Widget _sectionHeader(String title, VoidCallback? onAdd) => Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(title, style: GoogleFonts.outfit(color: _S.text, fontSize: 16, fontWeight: FontWeight.bold)),
          if (onAdd != null)
            IconButton(
              tooltip: 'Add',
              icon: const Icon(Icons.add_circle_outline, color: _S.primary),
              onPressed: onAdd,
            ),
        ],
      );

  Widget _emptyHint(String text, String? actionLabel, VoidCallback onAction) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: _S.card,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: _S.border, width: 0.5),
        ),
        child: Column(
          children: [
            Text(text, textAlign: TextAlign.center, style: GoogleFonts.outfit(color: _S.sub, fontSize: 13)),
            if (actionLabel != null) ...[
              const SizedBox(height: 10),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  side: const BorderSide(color: _S.primary),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                onPressed: onAction,
                icon: const Icon(Icons.add, color: _S.primary, size: 18),
                label: Text(actionLabel, style: GoogleFonts.outfit(color: _S.primary, fontWeight: FontWeight.w600)),
              ),
            ],
          ],
        ),
      );

  Widget _itemMenu({required VoidCallback onEdit, required VoidCallback onDelete}) => PopupMenuButton<String>(
        icon: const Icon(Icons.more_vert, color: _S.sub, size: 20),
        color: _S.card,
        onSelected: (v) => v == 'edit' ? onEdit() : onDelete(),
        itemBuilder: (_) => [
          PopupMenuItem(
            value: 'edit',
            child: Row(children: [
              const Icon(Icons.edit_outlined, color: _S.text, size: 18),
              const SizedBox(width: 10),
              Text('Edit', style: GoogleFonts.outfit(color: _S.text)),
            ]),
          ),
          PopupMenuItem(
            value: 'delete',
            child: Row(children: [
              const Icon(Icons.delete_outline, color: Colors.redAccent, size: 18),
              const SizedBox(width: 10),
              Text('Delete', style: GoogleFonts.outfit(color: Colors.redAccent)),
            ]),
          ),
        ],
      );

  void _showImagePreview(String url) {
    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.all(16),
        child: GestureDetector(
          onTap: () => Navigator.pop(ctx),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: InteractiveViewer(child: Image.network(url, fit: BoxFit.contain)),
          ),
        ),
      ),
    );
  }

  // ── Tab 3: Smart Availability Calendar (FR-3) — Matches Design Screenshot ──
  Widget _buildSmartCalendarTab(bool isOwnProfile) {
    final year = _currentMonth.year;
    final month = _currentMonth.month;
    final daysInMonth = DateTime(year, month + 1, 0).day;
    final firstWeekday = DateTime(year, month, 1).weekday; // 1 = Mon, 7 = Sun

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          // Month Selector Header: < May 2025 >
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              IconButton(
                icon: const Icon(Icons.chevron_left, color: _S.text),
                onPressed: () {
                  setState(() {
                    _currentMonth = DateTime(year, month - 1, 1);
                  });
                },
              ),
              Text(
                DateFormat('MMMM yyyy').format(_currentMonth),
                style: GoogleFonts.outfit(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: _S.text,
                ),
              ),
              IconButton(
                icon: const Icon(Icons.chevron_right, color: _S.text),
                onPressed: () {
                  setState(() {
                    _currentMonth = DateTime(year, month + 1, 1);
                  });
                },
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Days of Week Header
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
                .map((d) => SizedBox(
                      width: 40,
                      child: Text(
                        d,
                        textAlign: TextAlign.center,
                        style: GoogleFonts.outfit(
                            fontSize: 12, color: _S.sub),
                      ),
                    ))
                .toList(),
          ),
          const SizedBox(height: 12),

          // Days Grid (Circular Badges)
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 7,
              mainAxisSpacing: 10,
              crossAxisSpacing: 10,
            ),
            itemCount: (firstWeekday - 1) + daysInMonth,
            itemBuilder: (context, index) {
              if (index < (firstWeekday - 1)) {
                return const SizedBox.shrink(); // Empty offset
              }
              final dayNum = index - (firstWeekday - 1) + 1;
              final dateKey =
                  "$year-${month.toString().padLeft(2, '0')}-${dayNum.toString().padLeft(2, '0')}";
              final status = _availabilityMap[dateKey] ?? 'available';
              final isSelected = _selectedDate.day == dayNum &&
                  _selectedDate.month == month &&
                  _selectedDate.year == year;

              Color bg;
              Color textColor = Colors.white;

              if (status == 'booked') {
                bg = _S.green;
                textColor = Colors.black;
              } else if (status == 'on-hold' || status == 'hold') {
                bg = _S.yellow;
                textColor = Colors.black;
              } else {
                bg = _S.secondary; // Free / Available
                textColor = Colors.white;
              }

              return GestureDetector(
                onTap: () {
                  setState(() {
                    _selectedDate = DateTime(year, month, dayNum);
                  });
                },
                child: Container(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: bg,
                    border: isSelected
                        ? Border.all(color: Colors.white, width: 2)
                        : null,
                  ),
                  child: Center(
                    child: Text(
                      '$dayNum',
                      style: GoogleFonts.outfit(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: textColor,
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
          const SizedBox(height: 20),

          // Status Legend Row
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              _legendItem(_S.green, 'Booked'),
              const SizedBox(width: 20),
              _legendItem(_S.yellow, 'On Hold'),
              const SizedBox(width: 20),
              _legendItem(_S.greyDot, 'Free (Empty)'),
            ],
          ),
          const SizedBox(height: 24),

          // Selected Date Card (Matches Design)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: _S.card,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: _S.border, width: 0.5),
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: _S.secondary,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(Icons.calendar_month,
                      color: _S.primary, size: 24),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        DateFormat('EEEE, d MMMM yyyy').format(_selectedDate),
                        style: GoogleFonts.outfit(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                          color: _S.text,
                        ),
                      ),
                      const SizedBox(height: 4),
                      _buildSelectedDateStatusBadge(),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // Request Booking / Toggle Status Action Button
          SizedBox(
            width: double.infinity,
            height: 50,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: _S.primary,
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: () {
                if (!isOwnProfile) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text("Booking request sent to photographer!"),
                      backgroundColor: _S.green,
                    ),
                  );
                  return;
                }
                
                final now = DateTime.now();
                final todayKey = "${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}";
                final dateKey =
                    "${_selectedDate.year}-${_selectedDate.month.toString().padLeft(2, '0')}-${_selectedDate.day.toString().padLeft(2, '0')}";
                if (dateKey.compareTo(todayKey) < 0) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text("Cannot manage availability for past dates."),
                      backgroundColor: Colors.orange,
                    ),
                  );
                  return;
                }
                _openAvailabilityDialog(dateKey);
              },
              child: Text(
                isOwnProfile ? 'Manage Slot Availability' : 'Request Booking',
                style: GoogleFonts.outfit(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _openAvailabilityDialog(String dateKey) {
    String currentStatus = _availabilityMap[dateKey] ?? 'available';
    String selectedStatus = currentStatus;
    TextEditingController notesCtrl = TextEditingController();
    int expiryHours = 24;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        bool isSaving = false;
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
                      Text('Manage Time Slot',
                          style: GoogleFonts.outfit(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              color: _S.text)),
                      IconButton(
                        icon: const Icon(Icons.close, color: _S.sub),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text('Status', style: GoogleFonts.outfit(color: _S.sub, fontSize: 13)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 10,
                    children: ['available', 'booked', 'on-hold'].map((status) {
                      final isSelected = selectedStatus == status;
                      return ChoiceChip(
                        label: Text(status.toUpperCase()),
                        selected: isSelected,
                        selectedColor: _S.primary,
                        backgroundColor: _S.secondary,
                        labelStyle: GoogleFonts.outfit(
                          color: isSelected ? Colors.white : _S.sub,
                          fontWeight: FontWeight.bold,
                        ),
                        onSelected: (val) {
                          if (val) setModalState(() => selectedStatus = status);
                        },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                  if (selectedStatus == 'on-hold') ...[
                    Text('Auto-Release Expiry', style: GoogleFonts.outfit(color: _S.sub, fontSize: 13)),
                    const SizedBox(height: 8),
                    Slider(
                      value: expiryHours.toDouble(),
                      min: 1,
                      max: 72,
                      divisions: 71,
                      activeColor: _S.primary,
                      inactiveColor: _S.secondary,
                      label: '$expiryHours hours',
                      onChanged: (val) {
                        setModalState(() => expiryHours = val.toInt());
                      },
                    ),
                    Center(
                      child: Text(
                        'Slot will be auto-released in $expiryHours hours',
                        style: GoogleFonts.outfit(color: _S.yellow, fontSize: 12),
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],
                  _buildTextField('Additional Notes (Optional)', notesCtrl, maxLines: 2),
                  const SizedBox(height: 20),
                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _S.primary,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: isSaving
                          ? null
                          : () async {
                              setModalState(() => isSaving = true);
                              final nav = Navigator.of(ctx);
                              final scaffold = ScaffoldMessenger.of(context);
                              try {
                                  final payload = <String, dynamic>{
                                    'date': dateKey,
                                    'status': selectedStatus,
                                  };
                                  if (selectedStatus == 'on-hold') {
                                    payload['autoReleaseHours'] = expiryHours;
                                  }
                                  final note = notesCtrl.text.trim();
                                  if (note.isNotEmpty) {
                                    payload['notes'] = note;
                                  }
                                  
                                  final res = await ApiClient.post('/photographers/availability', payload);
                                  if (res.statusCode == 200 || res.statusCode == 201) {
                                  if (mounted) {
                                    setState(() {
                                      _availabilityMap[dateKey] = selectedStatus;
                                    });
                                  }
                                  nav.pop();
                                  scaffold.showSnackBar(
                                    SnackBar(
                                      content: Text("Slot updated to ${selectedStatus.toUpperCase()}!"),
                                      backgroundColor: _S.green,
                                    ),
                                  );
                                } else {
                                  String errMsg = 'Failed to update availability';
                                  try {
                                    final errJson = jsonDecode(res.body);
                                    if (errJson['message'] != null) {
                                      errMsg = errJson['message'];
                                    }
                                  } catch (_) {}
                                  throw Exception(errMsg);
                                }
                              } catch (e) {
                                setModalState(() => isSaving = false);
                                scaffold.showSnackBar(
                                  SnackBar(content: Text("Error: $e"), backgroundColor: Colors.red),
                                );
                              }
                            },
                      child: isSaving
                          ? const SizedBox(
                              width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                          : Text('Save Configuration',
                              style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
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

  Widget _legendItem(Color color, String label) {
    return Row(
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(shape: BoxShape.circle, color: color),
        ),
        const SizedBox(width: 6),
        Text(label, style: GoogleFonts.outfit(fontSize: 12, color: _S.sub)),
      ],
    );
  }

  Widget _buildSelectedDateStatusBadge() {
    final dateKey =
        "${_selectedDate.year}-${_selectedDate.month.toString().padLeft(2, '0')}-${_selectedDate.day.toString().padLeft(2, '0')}";
    final status = _availabilityMap[dateKey] ?? 'available';

    if (status == 'available') {
      return Row(
        children: [
          Container(
              width: 8,
              height: 8,
              decoration:
                  const BoxDecoration(shape: BoxShape.circle, color: _S.green)),
          const SizedBox(width: 6),
          Text('Available',
              style: GoogleFonts.outfit(fontSize: 13, color: _S.green)),
        ],
      );
    } else if (status == 'on-hold') {
      return Row(
        children: [
          Container(
              width: 8,
              height: 8,
              decoration:
                  const BoxDecoration(shape: BoxShape.circle, color: _S.yellow)),
          const SizedBox(width: 6),
          Text('On Hold',
              style: GoogleFonts.outfit(fontSize: 13, color: _S.yellow)),
        ],
      );
    }

    return Row(
      children: [
        Container(
            width: 8,
            height: 8,
            decoration:
                const BoxDecoration(shape: BoxShape.circle, color: Color(0xFF333333))),
        const SizedBox(width: 6),
        Text('Booked / Unavailable',
            style: GoogleFonts.outfit(fontSize: 13, color: _S.sub)),
      ],
    );
  }

  // ── Tab 4: Reviews (FR-9 booking reviews + FR-12 testimonials) ───────────
  /// Who wrote a review/testimonial, whatever shape the API returned.
  Map<String, dynamic> _reviewAuthor(dynamic r) {
    Map<String, dynamic> asMap(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
    final m = asMap(r['reviewer']).isNotEmpty
        ? asMap(r['reviewer'])
        : asMap(r['client']).isNotEmpty
            ? asMap(r['client'])
            : asMap(r['user']);
    final name = (m['fullName'] ??
            (m['firstName'] != null ? '${m['firstName']} ${m['lastName'] ?? ''}'.trim() : null) ??
            r['author'] ??
            'PixelMatch user')
        .toString();
    final avatar = (m['avatar'] ?? 'https://api.dicebear.com/7.x/initials/png?seed=${Uri.encodeComponent(name)}')
        .toString()
        .replaceAll('/svg?', '/png?');
    return {'id': (m['_id'] ?? m['id'])?.toString(), 'name': name, 'avatar': avatar};
  }

  String _reviewAge(dynamic raw) {
    final d = DateTime.tryParse(raw?.toString() ?? '');
    if (d == null) return '';
    final days = DateTime.now().difference(d).inDays;
    if (days < 1) return 'Today';
    if (days < 2) return 'Yesterday';
    if (days < 7) return '$days days ago';
    if (days < 30) return '${days ~/ 7} ${days ~/ 7 == 1 ? 'week' : 'weeks'} ago';
    if (days < 365) return '${days ~/ 30} ${days ~/ 30 == 1 ? 'month' : 'months'} ago';
    return DateFormat('MMM yyyy').format(d);
  }

  Widget _starsRow(double rating, {double size = 14}) => Row(
        mainAxisSize: MainAxisSize.min,
        children: List.generate(5, (i) {
          final icon = rating >= i + 1
              ? Icons.star_rounded
              : rating > i
                  ? Icons.star_half_rounded
                  : Icons.star_border_rounded;
          return Icon(icon, color: _S.yellow, size: size);
        }),
      );

  Widget _buildTestimonialsTab({bool isOwnProfile = false, String? photographerId}) {
    final reviews = _reviews;
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final myId = (auth.user?['_id'] ?? auth.user?['id'])?.toString();
    // Anyone signed in can review a photographer, except on their own profile.
    final canWrite = !isOwnProfile && auth.isAuthenticated && photographerId != null;
    Map? myExisting;
    for (final r in reviews) {
      if (r is Map && r['reviewer'] == null && _reviewAuthor(r)['id'] == myId) myExisting = r;
    }
    final writeLabel = myExisting != null ? 'Edit your review' : 'Write a review';

    if (reviews.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.reviews_outlined, size: 48, color: _S.sub),
              const SizedBox(height: 12),
              Text('No reviews yet',
                  style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: _S.text)),
              const SizedBox(height: 4),
              Text(
                isOwnProfile
                    ? 'Reviews from your clients will show up here.'
                    : 'Worked with this photographer? Your review helps others choose.',
                textAlign: TextAlign.center,
                style: GoogleFonts.outfit(fontSize: 13, color: _S.sub),
              ),
              if (canWrite) ...[
                const SizedBox(height: 20),
                ElevatedButton.icon(
                  onPressed: () => _openTestimonialSheet(photographerId),
                  icon: const Icon(Icons.rate_review_outlined, size: 18),
                  label: const Text('Write the first review'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _S.primary,
                    foregroundColor: Colors.white,
                    minimumSize: const Size(200, 48),
                  ),
                ),
              ],
            ],
          ),
        ),
      );
    }

    // Summary: average, count and how the stars are spread.
    final ratings = [
      for (final r in reviews)
        if (r is Map && r['rating'] is num) (r['rating'] as num).toDouble(),
    ];
    final avg = ratings.isEmpty ? 0.0 : ratings.reduce((a, b) => a + b) / ratings.length;
    final counts = {for (var s = 1; s <= 5; s++) s: ratings.where((r) => r.round() == s).length};

    Widget summary() => Container(
          margin: const EdgeInsets.only(bottom: 14),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: _S.card,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: _S.border, width: 0.5),
          ),
          child: Row(
            children: [
              Column(
                children: [
                  Text(avg.toStringAsFixed(1),
                      style: GoogleFonts.outfit(color: _S.text, fontSize: 34, fontWeight: FontWeight.w800)),
                  _starsRow(avg, size: 16),
                  const SizedBox(height: 4),
                  Text('${ratings.length} ${ratings.length == 1 ? 'review' : 'reviews'}',
                      style: GoogleFonts.outfit(color: _S.sub, fontSize: 12)),
                ],
              ),
              const SizedBox(width: 18),
              Expanded(
                child: Column(
                  children: [
                    for (var s = 5; s >= 1; s--)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 2),
                        child: Row(children: [
                          SizedBox(
                            width: 14,
                            child: Text('$s', style: GoogleFonts.outfit(color: _S.sub, fontSize: 12)),
                          ),
                          const Icon(Icons.star_rounded, size: 12, color: _S.yellow),
                          const SizedBox(width: 6),
                          Expanded(
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(4),
                              child: LinearProgressIndicator(
                                value: ratings.isEmpty ? 0 : counts[s]! / ratings.length,
                                minHeight: 6,
                                backgroundColor: _S.secondary,
                                valueColor: const AlwaysStoppedAnimation(_S.yellow),
                              ),
                            ),
                          ),
                          const SizedBox(width: 6),
                          SizedBox(
                            width: 22,
                            child: Text('${counts[s]}',
                                textAlign: TextAlign.right,
                                style: GoogleFonts.outfit(color: _S.sub, fontSize: 11.5)),
                          ),
                        ]),
                      ),
                  ],
                ),
              ),
            ],
          ),
        );

    return Stack(
      children: [
        ListView.builder(
          padding: EdgeInsets.fromLTRB(16, 16, 16, canWrite ? 88 : 16),
          itemCount: reviews.length + 1,
          itemBuilder: (context, index) {
            if (index == 0) return summary();
            final r = reviews[index - 1];
            final author = _reviewAuthor(r);
            final comment = (r['content'] ?? r['comment'] ?? '').toString();
            final rating = (r['rating'] as num?)?.toDouble() ?? 0.0;
            final fromBooking = r['reviewer'] != null; // FR-9: written after a completed booking
            final booking = r['booking'] is Map ? r['booking'] as Map : null;
            final isMine = myId != null && author['id'] == myId;

            return Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: _S.card,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: isMine ? _S.primary.withValues(alpha: 0.6) : _S.border, width: isMine ? 1 : 0.5),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      CircleAvatar(radius: 18, backgroundColor: _S.secondary, backgroundImage: NetworkImage(author['avatar']!)),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(isMine ? '${author['name']} (you)' : author['name']!,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: GoogleFonts.outfit(color: _S.text, fontSize: 14, fontWeight: FontWeight.bold)),
                            const SizedBox(height: 2),
                            Row(children: [
                              _starsRow(rating),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(_reviewAge(r['createdAt']),
                                    overflow: TextOverflow.ellipsis,
                                    style: GoogleFonts.outfit(color: _S.sub, fontSize: 11.5)),
                              ),
                            ]),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (fromBooking) ...[
                    const SizedBox(height: 8),
                    Row(children: [
                      const Icon(Icons.verified_rounded, size: 14, color: _S.green),
                      const SizedBox(width: 4),
                      Text(
                        booking?['eventType'] != null ? 'Verified booking · ${booking!['eventType']}' : 'Verified booking',
                        style: GoogleFonts.outfit(color: _S.green, fontSize: 11.5, fontWeight: FontWeight.w600),
                      ),
                    ]),
                  ],
                  if (comment.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(comment, style: GoogleFonts.outfit(color: _S.text.withValues(alpha: 0.85), fontSize: 13.5, height: 1.4)),
                  ],
                ],
              ),
            );
          },
        ),
        if (canWrite)
          Positioned(
            bottom: 16,
            left: 16,
            right: 16,
            child: ElevatedButton.icon(
              onPressed: () => _openTestimonialSheet(photographerId, existing: myExisting),
              icon: Icon(myExisting != null ? Icons.edit_outlined : Icons.rate_review_outlined, size: 20),
              label: Text(writeLabel, style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold)),
              style: ElevatedButton.styleFrom(
                backgroundColor: _S.primary,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(52),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                elevation: 4,
              ),
            ),
          ),
      ],
    );
  }

  // ── Write / edit a review (FR-12 testimonial) ─────────────────────────────
  void _openTestimonialSheet(String photographerId, {Map? existing}) {
    const ratingWords = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
    int starRating = (existing?['rating'] as num?)?.round().clamp(1, 5) ?? 0;
    final commentCtrl = TextEditingController(text: (existing?['content'] ?? existing?['comment'] ?? '').toString());
    bool isSubmitting = false;
    String? error;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            final textLen = commentCtrl.text.trim().length;
            final ready = starRating > 0 && textLen >= 10;
            return Padding(
              padding: EdgeInsets.only(
                left: 20,
                right: 20,
                top: 12,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 40, height: 4,
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(color: _S.border, borderRadius: BorderRadius.circular(2)),
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(existing != null ? 'Edit your review' : 'Write a review',
                          style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: _S.text)),
                      IconButton(
                        tooltip: 'Close',
                        icon: const Icon(Icons.close, color: _S.sub),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  Text('Your name and photo appear with the review.',
                      style: GoogleFonts.outfit(color: _S.sub, fontSize: 13)),
                  const SizedBox(height: 18),
                  Text('How was it?',
                      style: GoogleFonts.outfit(color: _S.sub, fontSize: 13, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      ...List.generate(5, (i) {
                        return Semantics(
                          button: true,
                          label: '${i + 1} star${i == 0 ? '' : 's'}',
                          child: InkResponse(
                            radius: 26,
                            onTap: () => setModalState(() { starRating = i + 1; error = null; }),
                            child: Padding(
                              padding: const EdgeInsets.all(4),
                              child: Icon(
                                i < starRating ? Icons.star_rounded : Icons.star_border_rounded,
                                color: _S.yellow,
                                size: 38,
                              ),
                            ),
                          ),
                        );
                      }),
                      const SizedBox(width: 8),
                      Text(starRating == 0 ? 'Tap a star' : ratingWords[starRating],
                          style: GoogleFonts.outfit(
                              color: starRating == 0 ? _S.sub : _S.text, fontSize: 14, fontWeight: FontWeight.w600)),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text('Tell others about it',
                      style: GoogleFonts.outfit(color: _S.sub, fontSize: 13, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  TextField(
                    controller: commentCtrl,
                    maxLines: 4,
                    maxLength: 500,
                    onChanged: (_) => setModalState(() => error = null),
                    style: GoogleFonts.outfit(color: _S.text, fontSize: 14),
                    decoration: InputDecoration(
                      hintText: 'What went well? Was anything missing?',
                      hintStyle: GoogleFonts.outfit(color: _S.sub, fontSize: 13),
                      helperText: textLen < 10 ? 'At least 10 characters' : null,
                      helperStyle: GoogleFonts.outfit(color: _S.sub, fontSize: 11.5),
                      filled: true,
                      fillColor: _S.secondary,
                      counterStyle: GoogleFonts.outfit(color: _S.sub, fontSize: 11),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide.none,
                      ),
                    ),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 6),
                    Row(children: [
                      const Icon(Icons.error_outline_rounded, color: Colors.redAccent, size: 16),
                      const SizedBox(width: 6),
                      Expanded(child: Text(error!, style: GoogleFonts.outfit(color: Colors.redAccent, fontSize: 12.5))),
                    ]),
                  ],
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    height: 52,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _S.primary,
                        disabledBackgroundColor: _S.primary.withValues(alpha: 0.3),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                      onPressed: isSubmitting || !ready
                          ? null
                          : () async {
                              setModalState(() { isSubmitting = true; error = null; });
                              final nav = Navigator.of(ctx);
                              final scaffold = ScaffoldMessenger.of(context);
                              try {
                                final res = await ApiClient.post('/testimonials', {
                                  'photographerId': photographerId,
                                  'rating': starRating,
                                  'comment': commentCtrl.text.trim(),
                                });
                                Map<String, dynamic> body = {};
                                try { body = Map<String, dynamic>.from(jsonDecode(res.body) as Map); } catch (_) {}
                                if ((res.statusCode == 201 || res.statusCode == 200) && body['success'] == true) {
                                  nav.pop();
                                  scaffold.showSnackBar(SnackBar(
                                    content: Text((body['message'] ?? 'Thanks for your review!').toString()),
                                    backgroundColor: _S.green,
                                  ));
                                  await _fetchProfileDetails();
                                } else {
                                  setModalState(() {
                                    isSubmitting = false;
                                    error = (body['message'] ?? "Couldn't post your review. Please try again.").toString();
                                  });
                                }
                              } catch (_) {
                                setModalState(() {
                                  isSubmitting = false;
                                  error = "Couldn't reach the server. Check your connection and try again.";
                                });
                              }
                            },
                      child: isSubmitting
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                            )
                          : Text(existing != null ? 'Update review' : 'Post review',
                              style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
                    ),
                  ),
                  if (!ready && !isSubmitting)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(
                        starRating == 0 ? 'Pick a star rating to continue.' : 'Write a few more words to continue.',
                        style: GoogleFonts.outfit(color: _S.sub, fontSize: 12),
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

  // ── Package create / edit sheet (FR-3) ────────────────────────────────────
  void _openPackageSheet({Map<String, dynamic>? existing}) {
    final isEdit = existing != null;
    final titleCtrl = TextEditingController(text: existing?['title']?.toString() ?? '');
    final priceCtrl = TextEditingController(
        text: existing?['price'] != null ? (existing!['price'] as num).toStringAsFixed(0) : '');
    final hoursCtrl = TextEditingController(text: existing?['durationHours']?.toString() ?? '');
    final descCtrl = TextEditingController(text: existing?['description']?.toString() ?? '');
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.only(
            left: 20, right: 20, top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _sheetHeader(ctx, isEdit ? 'Edit Package' : 'Add Package'),
                const SizedBox(height: 12),
                _buildTextField('Package Title (e.g., Full Wedding Day)', titleCtrl),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: _buildTextField('Price (PKR)', priceCtrl,
                          keyboardType: TextInputType.number,
                          inputFormatters: [FilteringTextInputFormatter.digitsOnly]),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _buildTextField('Duration (hours)', hoursCtrl,
                          keyboardType: TextInputType.number,
                          inputFormatters: [FilteringTextInputFormatter.digitsOnly]),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                _buildTextField("What's included", descCtrl, maxLines: 3),
                const SizedBox(height: 16),
                _primaryButton(
                  label: isEdit ? 'Save Changes' : 'Save Package',
                  isLoading: isSaving,
                  onPressed: () async {
                    final title = titleCtrl.text.trim();
                    final price = int.tryParse(priceCtrl.text.trim());
                    if (title.isEmpty || price == null) {
                      _toast('Add a title and a price to continue', error: true);
                      return;
                    }
                    setModalState(() => isSaving = true);
                    final navigator = Navigator.of(ctx);
                    try {
                      final payload = {
                        'title': title,
                        'price': price,
                        'description': descCtrl.text.trim(),
                        if (int.tryParse(hoursCtrl.text.trim()) != null)
                          'durationHours': int.parse(hoursCtrl.text.trim()),
                      };
                      final res = isEdit
                          ? await ApiClient.put('/photographers/packages/${existing['_id']}', payload)
                          : await ApiClient.post('/photographers/packages', payload);
                      final body = jsonDecode(res.body) as Map<String, dynamic>;
                      if (res.statusCode != 200 || body['success'] != true) {
                        throw Exception(body['message'] ?? 'Could not save package');
                      }
                      if (mounted) {
                        setState(() {
                          _fullProfile = Map<String, dynamic>.from(_fullProfile);
                          _fullProfile['packages'] = body['data'];
                        });
                        _applyCompleteness(body['completeness']);
                      }
                      navigator.pop();
                      _toast(isEdit ? 'Package updated' : 'Package added');
                    } catch (e) {
                      setModalState(() => isSaving = false);
                      _toast(_errText(e), error: true);
                    }
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _deletePackage(Map<String, dynamic> pkg) async {
    final ok = await _confirm(
      title: 'Delete package?',
      message: '"${pkg['title'] ?? 'This package'}" will be removed from your profile.',
    );
    if (!ok) return;
    try {
      final res = await ApiClient.delete('/photographers/packages/${pkg['_id']}');
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200 || body['success'] != true) {
        throw Exception(body['message'] ?? 'Delete failed');
      }
      setState(() {
        _fullProfile = Map<String, dynamic>.from(_fullProfile);
        _fullProfile['packages'] = body['data'];
      });
      _applyCompleteness(body['completeness']);
      _toast('Package deleted');
    } catch (e) {
      _toast(_errText(e), error: true);
    }
  }

  // ── Equipment create / edit sheet ─────────────────────────────────────────
  // The card at the top previews the item live: photo, name, brand and
  // category update as the photographer types or picks a new image.
  Future<void> _openEquipmentSheet({Map<String, dynamic>? existing}) async {
    final isEdit = existing != null;
    final categories = await _loadEquipmentCategories();
    if (!mounted) return;

    final nameCtrl = TextEditingController(text: existing?['name']?.toString() ?? '');
    final brandCtrl = TextEditingController(text: existing?['brand']?.toString() ?? '');
    final specsCtrl = TextEditingController(
        text: (existing?['specs'] as List?)?.map((e) => e.toString()).join(', ') ?? '');
    final notesCtrl = TextEditingController(text: existing?['notes']?.toString() ?? '');
    String? category = existing?['category']?.toString();
    if (category != null && !categories.contains(category)) {
      // Legacy free-text category from before the dropdown existed.
      categories.insert(0, category);
    }
    Uint8List? pickedBytes;
    String? pickedName;
    String? existingImageUrl = (existing?['image'] as Map?)?['url']?.toString();
    bool removeImage = false;
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          void rebuild() => setModalState(() {});
          Future<void> pickImage() async {
            final file = await ImagePicker().pickImage(
                source: ImageSource.gallery, imageQuality: 85, maxWidth: 1600);
            if (file == null) return;
            final bytes = await file.readAsBytes();
            setModalState(() {
              pickedBytes = bytes;
              pickedName = file.name;
              removeImage = false;
            });
          }

          final hasImage = pickedBytes != null || (existingImageUrl != null && !removeImage);

          return Padding(
            padding: EdgeInsets.only(
              left: 20, right: 20, top: 20,
              bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _sheetHeader(ctx, isEdit ? 'Edit Equipment' : 'Add Equipment'),
                  const SizedBox(height: 12),

                  // ── Live preview (updates as you type / pick) ──────────
                  GestureDetector(
                    onTap: pickImage,
                    child: Container(
                      height: 190,
                      width: double.infinity,
                      clipBehavior: Clip.antiAlias,
                      decoration: BoxDecoration(
                        color: _S.secondary,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: _S.border),
                      ),
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          if (pickedBytes != null)
                            Image.memory(pickedBytes!, fit: BoxFit.cover)
                          else if (existingImageUrl != null && !removeImage)
                            Image.network(existingImageUrl, fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => const SizedBox())
                          else
                            Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                const Icon(Icons.add_a_photo_outlined, color: _S.primary, size: 34),
                                const SizedBox(height: 8),
                                Text('Tap to add a photo of your gear',
                                    style: GoogleFonts.outfit(color: _S.sub, fontSize: 13)),
                              ],
                            ),
                          // Name / brand / category overlay
                          Positioned(
                            left: 0, right: 0, bottom: 0,
                            child: Container(
                              padding: const EdgeInsets.fromLTRB(14, 24, 14, 12),
                              decoration: BoxDecoration(
                                gradient: LinearGradient(
                                  begin: Alignment.topCenter,
                                  end: Alignment.bottomCenter,
                                  colors: [Colors.transparent, Colors.black.withValues(alpha: 0.75)],
                                ),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Text(
                                          nameCtrl.text.trim().isEmpty ? 'Equipment name' : nameCtrl.text.trim(),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: GoogleFonts.outfit(
                                            color: nameCtrl.text.trim().isEmpty ? Colors.white54 : Colors.white,
                                            fontSize: 17, fontWeight: FontWeight.bold),
                                        ),
                                        if (brandCtrl.text.trim().isNotEmpty)
                                          Text(brandCtrl.text.trim(),
                                              style: GoogleFonts.outfit(color: Colors.white70, fontSize: 12)),
                                      ],
                                    ),
                                  ),
                                  if (category != null)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: _S.primary,
                                        borderRadius: BorderRadius.circular(20),
                                      ),
                                      child: Text(category!,
                                          style: GoogleFonts.outfit(
                                              color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600)),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          if (hasImage)
                            Positioned(
                              top: 8, right: 8,
                              child: Row(
                                children: [
                                  _previewIconBtn(Icons.edit, pickImage),
                                  const SizedBox(width: 6),
                                  _previewIconBtn(Icons.delete_outline, () => setModalState(() {
                                    pickedBytes = null;
                                    pickedName = null;
                                    if (existingImageUrl != null) removeImage = true;
                                  })),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),

                  // ── Category dropdown ─────────────────────────────────
                  DropdownButtonFormField<String>(
                    value: category,
                    isExpanded: true,
                    dropdownColor: _S.card,
                    iconEnabledColor: _S.sub,
                    style: GoogleFonts.outfit(color: _S.text, fontSize: 14),
                    decoration: InputDecoration(
                      labelText: 'Category',
                      labelStyle: GoogleFonts.outfit(color: _S.sub, fontSize: 12),
                      filled: true,
                      fillColor: _S.secondary,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(10),
                        borderSide: BorderSide.none,
                      ),
                    ),
                    hint: Text('Select a category', style: GoogleFonts.outfit(color: _S.sub, fontSize: 14)),
                    items: categories
                        .map((c) => DropdownMenuItem(
                              value: c,
                              child: Row(children: [
                                Icon(_equipmentIcon(c), size: 18, color: _S.primary),
                                const SizedBox(width: 10),
                                Text(c),
                              ]),
                            ))
                        .toList(),
                    onChanged: (v) => setModalState(() => category = v),
                  ),
                  const SizedBox(height: 10),
                  _liveTextField('Equipment Name (e.g., Sony A7 IV)', nameCtrl, rebuild),
                  const SizedBox(height: 10),
                  _liveTextField('Brand (optional)', brandCtrl, rebuild),
                  const SizedBox(height: 10),
                  _buildTextField('Specs, comma separated (e.g., 33MP, 4K60)', specsCtrl),
                  const SizedBox(height: 10),
                  _buildTextField('Notes (optional)', notesCtrl, maxLines: 2),
                  const SizedBox(height: 16),
                  _primaryButton(
                    label: isEdit ? 'Save Changes' : 'Save Equipment',
                    isLoading: isSaving,
                    onPressed: () async {
                      final name = nameCtrl.text.trim();
                      if (category == null) {
                        _toast('Pick a category from the list', error: true);
                        return;
                      }
                      if (name.isEmpty) {
                        _toast('Give your equipment a name', error: true);
                        return;
                      }
                      setModalState(() => isSaving = true);
                      final navigator = Navigator.of(ctx);
                      try {
                        final fields = <String, String>{
                          'name': name,
                          'category': category!,
                          'brand': brandCtrl.text.trim(),
                          'specs': specsCtrl.text.trim(),
                          'notes': notesCtrl.text.trim(),
                          if (removeImage && pickedBytes == null) 'removeImage': 'true',
                        };
                        final res = await ApiClient.multipart(
                          isEdit ? 'PUT' : 'POST',
                          isEdit ? '/photographers/equipment/${existing['_id']}' : '/photographers/equipment',
                          fields: fields,
                          fileBytes: pickedBytes,
                          fileName: pickedName,
                        );
                        final body = jsonDecode(res.body) as Map<String, dynamic>;
                        if ((res.statusCode != 200 && res.statusCode != 201) || body['success'] != true) {
                          throw Exception(body['message'] ?? 'Could not save equipment');
                        }
                        if (mounted) {
                          setState(() {
                            _fullProfile = Map<String, dynamic>.from(_fullProfile);
                            _fullProfile['equipment'] = body['equipment'];
                            _highlightEquipmentId = (body['data'] as Map?)?['_id']?.toString();
                          });
                          _applyCompleteness(body['completeness']);
                          _tabController.animateTo(1);
                          Future.delayed(const Duration(seconds: 3), () {
                            if (mounted) setState(() => _highlightEquipmentId = null);
                          });
                        }
                        navigator.pop();
                        _toast(isEdit ? 'Equipment updated' : 'Equipment added');
                      } catch (e) {
                        setModalState(() => isSaving = false);
                        _toast(_errText(e), error: true);
                      }
                    },
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _deleteEquipment(Map<String, dynamic> eq) async {
    final ok = await _confirm(
      title: 'Remove equipment?',
      message: '"${eq['name'] ?? 'This item'}" will be removed from your gear list.',
    );
    if (!ok) return;
    try {
      final res = await ApiClient.delete('/photographers/equipment/${eq['_id']}');
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200 || body['success'] != true) {
        throw Exception(body['message'] ?? 'Delete failed');
      }
      setState(() {
        _fullProfile = Map<String, dynamic>.from(_fullProfile);
        _fullProfile['equipment'] = body['equipment'];
      });
      _applyCompleteness(body['completeness']);
      _toast('Equipment removed');
    } catch (e) {
      _toast(_errText(e), error: true);
    }
  }

  static const List<String> _fallbackEquipmentCategories = [
    'Camera Body', 'Lens', 'Lighting', 'Drone', 'Gimbal & Stabilizer',
    'Tripod & Support', 'Audio', 'Video', 'Storage & Accessories', 'Other',
  ];
  List<String>? _equipmentCategories;

  Future<List<String>> _loadEquipmentCategories() async {
    if (_equipmentCategories != null) return List<String>.from(_equipmentCategories!);
    try {
      final res = await ApiClient.get('/photographers/equipment-categories');
      final body = jsonDecode(res.body);
      if (res.statusCode == 200 && body['data'] is List) {
        _equipmentCategories = (body['data'] as List).map((e) => e.toString()).toList();
      }
    } catch (_) {}
    _equipmentCategories ??= List<String>.from(_fallbackEquipmentCategories);
    return List<String>.from(_equipmentCategories!);
  }

  IconData _equipmentIcon(String? category) {
    switch (category) {
      case 'Camera Body':           return Icons.photo_camera_outlined;
      case 'Lens':                  return Icons.camera_outlined;
      case 'Lighting':              return Icons.wb_incandescent_outlined;
      case 'Drone':                 return Icons.flight_outlined;
      case 'Gimbal & Stabilizer':   return Icons.threesixty_outlined;
      case 'Tripod & Support':      return Icons.change_history_outlined;
      case 'Audio':                 return Icons.mic_none_outlined;
      case 'Video':                 return Icons.videocam_outlined;
      case 'Storage & Accessories': return Icons.sd_card_outlined;
      default:                      return Icons.camera;
    }
  }

  // ── Small shared sheet helpers ────────────────────────────────────────────
  Widget _sheetHeader(BuildContext ctx, String title) => Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(title, style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: _S.text)),
          IconButton(icon: const Icon(Icons.close, color: _S.sub), onPressed: () => Navigator.pop(ctx)),
        ],
      );

  Widget _liveTextField(String label, TextEditingController ctrl, VoidCallback onChanged) {
    return TextField(
      controller: ctrl,
      onChanged: (_) => onChanged(),
      style: GoogleFonts.outfit(color: _S.text, fontSize: 14),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: GoogleFonts.outfit(color: _S.sub, fontSize: 12),
        filled: true,
        fillColor: _S.secondary,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
      ),
    );
  }

  Widget _previewIconBtn(IconData icon, VoidCallback onTap) => Material(
        color: Colors.black54,
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: Padding(padding: const EdgeInsets.all(7), child: Icon(icon, size: 17, color: Colors.white)),
        ),
      );

  Widget _primaryButton({required String label, required bool isLoading, required VoidCallback onPressed}) {
    return SizedBox(
      width: double.infinity,
      height: 48,
      child: ElevatedButton(
        style: ElevatedButton.styleFrom(
          backgroundColor: _S.primary,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        ),
        onPressed: isLoading ? null : onPressed,
        child: isLoading
            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
            : Text(label, style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
      ),
    );
  }

  Future<bool> _confirm({required String title, required String message}) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: _S.card,
        title: Text(title, style: GoogleFonts.outfit(color: _S.text, fontWeight: FontWeight.bold)),
        content: Text(message, style: GoogleFonts.outfit(color: _S.sub)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false),
              child: Text('Cancel', style: GoogleFonts.outfit(color: _S.text))),
          TextButton(onPressed: () => Navigator.pop(ctx, true),
              child: Text('Delete', style: GoogleFonts.outfit(color: Colors.redAccent, fontWeight: FontWeight.w600))),
        ],
      ),
    );
    return result == true;
  }

  void _toast(String msg, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: error ? Colors.redAccent : _S.green,
    ));
  }

  String _errText(Object e) => e.toString().replaceFirst('Exception: ', '');

  // ── Profile completeness (setup guide) ────────────────────────────────────
  bool get _isViewingOwnProfile {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final authUserId = auth.user?['_id']?.toString() ?? auth.user?['id']?.toString();
    final user = _fullProfile['user'];
    final profileUserId = user is Map ? (user['_id']?.toString() ?? user['id']?.toString()) : user?.toString();
    final authProfile = auth.user?['photographerProfile'];
    final authProfileId = authProfile is Map
        ? (authProfile['_id']?.toString() ?? authProfile['id']?.toString())
        : authProfile?.toString();
    final profileId = _fullProfile['_id']?.toString() ?? _fullProfile['id']?.toString();
    return (authUserId != null && authUserId == profileUserId) ||
        (profileId != null && authProfileId != null && profileId == authProfileId);
  }

  Future<void> _refreshCompleteness() async {
    if (!_isViewingOwnProfile) return;
    final c = await ProfileCompleteness.fetchMine();
    if (mounted) setState(() => _completeness = c);
  }

  void _applyCompleteness(dynamic json) {
    if (json is Map && mounted) {
      final wasComplete = _completeness?.isComplete ?? false;
      setState(() => _completeness = ProfileCompleteness.fromJson(Map<String, dynamic>.from(json)));
      if (!wasComplete && _completeness!.isComplete) {
        _toast("Profile complete! You're ready to message clients.");
      }
    }
  }

  Future<void> _openSetupGuide() async {
    var c = _completeness ?? await ProfileCompleteness.fetchMine();
    if (c == null || !mounted) return;
    final key = await showProfileSetupGuide(context, c,
        subtitle: 'Complete these steps so clients can find, trust and message you.');
    if (key != null) await _runSetupStep(key);
  }

  Future<void> _runSetupStep(String key) async {
    switch (key) {
      case 'avatar':
        await _pickAndUploadAvatar();
        break;
      case 'bio':
      case 'categories':
      case 'location':
      case 'phone':
        _openEditProfileDialog();
        break;
      case 'packages':
      case 'pricing':
        _tabController.animateTo(1);
        _openPackageSheet();
        break;
      case 'equipment':
        _tabController.animateTo(1);
        await _openEquipmentSheet();
        break;
      case 'portfolio':
        _tabController.animateTo(0);
        await _pickAndUploadPortfolioImage();
        break;
    }
  }

  /// Adds one photo to the portfolio (setup-guide "portfolio" step).
  Future<void> _pickAndUploadPortfolioImage() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, imageQuality: 85);
    if (file == null) return;
    try {
      final bytes = await file.readAsBytes();
      final res = await ApiClient.multipart('POST', '/photographers/portfolio',
          fileField: 'image', fileBytes: bytes, fileName: file.name);
      if (res.statusCode != 200 && res.statusCode != 201) {
        throw Exception(jsonDecode(res.body)['message'] ?? 'Upload failed');
      }
      await _fetchProfileDetails();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Photo added to portfolio!'), backgroundColor: _S.green),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Upload failed: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }
}

class _SliverAppBarDelegate extends SliverPersistentHeaderDelegate {
  _SliverAppBarDelegate(this._tabBar);

  final TabBar _tabBar;

  @override
  double get minExtent => _tabBar.preferredSize.height;
  @override
  double get maxExtent => _tabBar.preferredSize.height;

  @override
  Widget build(
      BuildContext context, double shrinkOffset, bool overlapsContent) {
    return Container(
      color: _S.bg,
      child: _tabBar,
    );
  }

  @override
  bool shouldRebuild(covariant _SliverAppBarDelegate oldDelegate) {
    return false;
  }
}
