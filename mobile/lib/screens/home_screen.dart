import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/display_format.dart';
import '../core/network/api_client.dart';
import 'search_filter_dialog.dart';
import 'photographer_profile_screen.dart';
import 'payment_history_screen.dart';
import 'notifications_screen.dart';
import 'chat_inbox_screen.dart';
import '../providers/chat_inbox_provider.dart';
import '../services/location_service.dart';
import '../services/chat_socket_service.dart';
import '../services/saved_service.dart';
import '../shared/saved_actions.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  final TextEditingController _searchController = TextEditingController();
  List<dynamic> _photographers = [];
  bool _isLoading = true;
  String _selectedCategory = 'All';
  Map<String, dynamic>? _appliedFilters;
  int _unreadNotifications = 0;
  StreamSubscription? _notificationSub;

  // Live feed: refetch quietly when a photographer's public profile changes.
  StreamSubscription? _feedSub;
  StreamSubscription? _connectionSub;
  Timer? _feedRefresh;
  int _feedRequestSeq = 0; // only the newest feed response is applied

  // Live device location shown in the header
  String _locationLabel = 'Locating…';
  bool _locationNeedsSettings = false;
  StreamSubscription? _locationSub;

  List<Map<String, dynamic>> _categories = [
    {'name': 'All', 'icon': Icons.grid_view_rounded},
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _fetchCategories();
    _fetchPhotographers();
    _fetchUnreadNotifications();
    _fetchLiveLocation();
    SavedService.instance.ensureLoaded(); // bookmark icons on the cards

    // Live notification badge: bump on every new notification.
    _notificationSub = ChatSocketService.instance.onNotification.listen((_) => _fetchUnreadNotifications());

    // Live feed: profile edits, verifications and new ratings show up on
    // their own. Reconnecting also refetches, in case events were missed.
    final socket = ChatSocketService.instance;
    _feedSub = socket.onFeedUpdate.listen((_) => _scheduleFeedRefresh());
    _connectionSub = socket.onConnectionChanged.listen((connected) {
      if (connected) _scheduleFeedRefresh();
    });
  }

  /// Coalesce bursts of feed events into one quiet refetch.
  void _scheduleFeedRefresh() {
    _feedRefresh?.cancel();
    _feedRefresh = Timer(const Duration(milliseconds: 500), () {
      if (mounted) _fetchPhotographers(silent: true);
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.detached) {
      // Release location stream and GPS resources when the app is backgrounded
      _locationSub?.cancel();
      _locationSub = null;
    } else if (state == AppLifecycleState.resumed) {
      // Re-establish live location stream on resume
      _fetchLiveLocation();
      _fetchUnreadNotifications();
      _scheduleFeedRefresh();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _feedSub?.cancel();
    _connectionSub?.cancel();
    _feedRefresh?.cancel();
    _notificationSub?.cancel();
    _locationSub?.cancel();
    _locationSub = null;
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _fetchLiveLocation() async {
    // Prevent multiple concurrent location streams
    _locationSub?.cancel();
    _locationSub = null;

    if (mounted) {
      setState(() {
        _locationLabel = 'Locating…';
        _locationNeedsSettings = false;
      });
    }

    try {
      final live = await LocationService.currentLiveLocation();
      if (!mounted) return;
      setState(() => _locationLabel = live.city);

      // Send initial throttled location update over socket if connected
      ChatSocketService.instance.sendLocationUpdate(
        latitude: live.position.latitude,
        longitude: live.position.longitude,
        city: live.city,
      );

      // Subscribe to live position updates while screen is active
      _locationSub = LocationService.liveUpdates().listen(
        (data) {
          if (mounted) setState(() => _locationLabel = data.city);
          ChatSocketService.instance.sendLocationUpdate(
            latitude: data.position.latitude,
            longitude: data.position.longitude,
            city: data.city,
          );
        },
        onError: (_) {}, // keep the last good city
      );
    } on LocationException catch (e) {
      if (!mounted) return;
      setState(() {
        _locationLabel = e.label;
        _locationNeedsSettings = e.canOpenSettings;
      });
    } catch (_) {
      if (mounted) setState(() => _locationLabel = 'Location unavailable');
    }
  }

  Future<void> _onLocationTap() async {
    if (_locationNeedsSettings) await LocationService.openSettings();
    await _fetchLiveLocation();
  }

  Future<void> _fetchUnreadNotifications() async {
    try {
      final res = await ApiClient.get('/notifications');
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final unread = (body['data'] as List).where((n) => n['isRead'] == false).length;
        if (mounted) setState(() => _unreadNotifications = unread);
      }
    } catch (_) {}
  }

  Widget _buildHeaderIconButton({required IconData icon, required VoidCallback onTap, int badgeCount = 0}) {
    final String badgeText = badgeCount > 99 ? '99+' : badgeCount.toString();
    
    return GestureDetector(
      onTap: onTap,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: const Color(0xFF16161F),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFF2B2B36), width: 0.8),
            ),
            child: Icon(icon, color: Colors.white, size: 20),
          ),
          if (badgeCount > 0)
            Positioned(
              right: -4,
              top: -4,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                decoration: BoxDecoration(
                  color: AppColors.brandBlue,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFF0D0D12), width: 1.5),
                ),
                constraints: const BoxConstraints(minWidth: 18, minHeight: 18),
                child: Center(
                  child: Text(
                    badgeText,
                    style: GoogleFonts.outfit(
                      color: Colors.white,
                      fontSize: 10,
                      fontWeight: FontWeight.bold,
                    ),
                    textAlign: TextAlign.center,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  String _cleanAvatarUrl(String? url, [String name = 'User']) {
    if (url == null || url.isEmpty) return initialsAvatarUrl(name);
    return url.replaceAll('/svg?', '/png?');
  }

  Future<void> _fetchCategories() async {
    try {
      final res = await ApiClient.get('/photographers/categories');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data['success'] == true && data['data'] is List) {
          final List<String> fetched = List<String>.from(data['data']);
          final List<Map<String, dynamic>> newCats = [{'name': 'All', 'icon': Icons.grid_view_rounded}];
          for (var cat in fetched) {
            if (cat == 'All') continue;
            newCats.add({'name': cat, 'icon': _getIconForCategory(cat)});
          }
          if (mounted) setState(() => _categories = newCats);
        }
      }
    } catch (e) {
      debugPrint("Error fetching categories: $e");
    }
  }

  IconData _getIconForCategory(String cat) {
    final lower = cat.toLowerCase();
    if (lower.contains('wedding')) return Icons.favorite_rounded;
    if (lower.contains('fashion')) return Icons.checkroom_rounded;
    if (lower.contains('corporate')) return Icons.business_center_rounded;
    if (lower.contains('product')) return Icons.shopping_bag_rounded;
    if (lower.contains('landscape')) return Icons.landscape_rounded;
    if (lower.contains('portrait')) return Icons.person_rounded;
    if (lower.contains('event')) return Icons.event_rounded;
    return Icons.camera_alt_rounded;
  }

  /// [silent] refetches in the background (live updates): no spinner, and a
  /// failure keeps the list already on screen.
  Future<void> _fetchPhotographers({Map<String, dynamic>? filters, bool silent = false}) async {
    final seq = ++_feedRequestSeq;
    if (!silent || filters != null) {
      setState(() {
        if (!silent) _isLoading = true;
        if (filters != null) _appliedFilters = filters;
      });
    }

    try {
      String endpoint = '/photographers';
      List<String> queryParams = [];

      if (_searchController.text.trim().isNotEmpty) {
        queryParams.add('search=${Uri.encodeComponent(_searchController.text.trim())}');
      }
      if (_selectedCategory != 'All') {
        queryParams.add('category=${Uri.encodeComponent(_selectedCategory)}');
      }
      if (_appliedFilters != null) {
        if (_appliedFilters!['city'] != null && _appliedFilters!['city'] != 'All') {
          queryParams.add('city=${Uri.encodeComponent(_appliedFilters!['city'])}');
        }
        if (_appliedFilters!['minRating'] != null) {
          queryParams.add('minRating=${_appliedFilters!['minRating']}');
        }
        if (_appliedFilters!['minPrice'] != null) {
          queryParams.add('minPrice=${_appliedFilters!['minPrice']}');
        }
        if (_appliedFilters!['maxPrice'] != null) {
          queryParams.add('maxPrice=${_appliedFilters!['maxPrice']}');
        }
      }

      if (queryParams.isNotEmpty) {
        endpoint += '?${queryParams.join('&')}';
      }

      final res = await ApiClient.get(endpoint);
      // A newer search/filter/refresh started meanwhile: its result wins.
      if (!mounted || seq != _feedRequestSeq) return;
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        setState(() {
          final List rawList = body['data'] ?? [];
          _photographers = List<dynamic>.from(rawList);
          _isLoading = false;
        });
      } else if (_isLoading) {
        setState(() => _isLoading = false);
      }
    } catch (_) {
      // Never leave a spinner behind, even if a quiet refresh superseded it.
      if (mounted && _isLoading && seq == _feedRequestSeq) setState(() => _isLoading = false);
    }
  }

  void _openFilterDialog() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => SearchFilterDialog(
        onApply: (filters) {
          _fetchPhotographers(filters: filters);
        },
      ),
    );
  }

  bool get _hasActiveFilters =>
      _appliedFilters != null &&
      (_appliedFilters!['city'] != 'All' ||
          _appliedFilters!['minRating'] != 4.0 ||
          _appliedFilters!['minPrice'] != 10000 ||
          _appliedFilters!['maxPrice'] != 100000 ||
          (_appliedFilters!['category'] != null && _appliedFilters!['category'] != 'All'));

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0D0D12),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _fetchPhotographers,
          color: AppColors.brandBlue,
          child: CustomScrollView(
            physics: const BouncingScrollPhysics(),
            slivers: [
              // Header & Search Bar
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Top Row: Location & Actions
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                GestureDetector(
                                  behavior: HitTestBehavior.opaque,
                                  onTap: _onLocationTap, // refresh / ask permission again
                                  child: Wrap(
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    const Icon(Icons.location_on_rounded, size: 16, color: AppColors.brandBlue),
                                    const SizedBox(width: 4),
                                    Text(
                                      _locationLabel, // live device location
                                      style: GoogleFonts.outfit(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w600,
                                        color: const Color(0xFFA0A0AB),
                                      ),
                                    ),
                                    const Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: Color(0xFFA0A0AB)),
                                  ],
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'Explore Top Photographers',
                                  style: GoogleFonts.outfit(
                                    fontSize: 22,
                                    fontWeight: FontWeight.bold,
                                    color: Colors.white,
                                    letterSpacing: -0.5,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            alignment: WrapAlignment.end,
                            children: [
                              _buildHeaderIconButton(
                                icon: Icons.account_balance_wallet_outlined,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PaymentHistoryScreen())),
                              ),
                              _buildHeaderIconButton(
                                icon: Icons.notifications_none_rounded,
                                badgeCount: _unreadNotifications,
                                onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen()))
                                    .then((_) => _fetchUnreadNotifications()), // badge reflects what was read
                              ),
                              Consumer<ChatInboxProvider>(
                                builder: (context, inbox, child) {
                                  return _buildHeaderIconButton(
                                    icon: Icons.send_outlined,
                                    badgeCount: inbox.totalUnreadCount,
                                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ChatInboxScreen())),
                                  );
                                },
                              ),
                            ],
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),

                      // Search Input + Filter Button
                      Row(
                        children: [
                          Expanded(
                            child: Container(
                              height: 50,
                              decoration: BoxDecoration(
                                color: const Color(0xFF16161F),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: const Color(0xFF2B2B36), width: 0.8),
                              ),
                              child: TextField(
                                controller: _searchController,
                                onSubmitted: (_) => _fetchPhotographers(),
                                style: GoogleFonts.outfit(color: Colors.white, fontSize: 15),
                                decoration: InputDecoration(
                                  hintText: 'Search by name, city, style...',
                                  hintStyle: GoogleFonts.outfit(color: const Color(0xFF71717A), fontSize: 14),
                                  prefixIcon: const Icon(Icons.search_rounded, color: Color(0xFFA0A0AB), size: 20),
                                  suffixIcon: _searchController.text.isNotEmpty
                                      ? IconButton(
                                          icon: const Icon(Icons.close_rounded, color: Color(0xFFA0A0AB), size: 18),
                                          onPressed: () {
                                            _searchController.clear();
                                            _fetchPhotographers();
                                          },
                                        )
                                      : null,
                                  border: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(vertical: 14),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          GestureDetector(
                            onTap: _openFilterDialog,
                            child: Stack(
                              clipBehavior: Clip.none,
                              children: [
                                Container(
                                  width: 50,
                                  height: 50,
                                  decoration: BoxDecoration(
                                    color: _hasActiveFilters ? AppColors.brandBlue.withValues(alpha: 0.15) : const Color(0xFF16161F),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color: _hasActiveFilters ? AppColors.brandBlue : const Color(0xFF2B2B36),
                                      width: _hasActiveFilters ? 1.5 : 0.8,
                                    ),
                                  ),
                                  child: Icon(
                                    Icons.tune_rounded,
                                    color: _hasActiveFilters ? AppColors.brandBlue : Colors.white,
                                    size: 22,
                                  ),
                                ),
                                if (_hasActiveFilters)
                                  Positioned(
                                    top: -3,
                                    right: -3,
                                    child: Container(
                                      width: 12,
                                      height: 12,
                                      decoration: BoxDecoration(
                                        color: AppColors.brandBlue,
                                        shape: BoxShape.circle,
                                        border: Border.all(color: const Color(0xFF0D0D12), width: 2),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),

              // Popular Photographers Carousel Header & Cards
              SliverToBoxAdapter(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Featured Photographers',
                            style: GoogleFonts.outfit(
                              fontSize: 17,
                              fontWeight: FontWeight.bold,
                              color: Colors.white,
                            ),
                          ),
                          Text(
                            'View all',
                            style: GoogleFonts.outfit(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.brandBlue,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      height: 114,
                      child: ListView.builder(
                        scrollDirection: Axis.horizontal,
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        physics: const BouncingScrollPhysics(),
                        itemCount: _photographers.isEmpty ? 4 : _photographers.length,
                        itemBuilder: (context, index) {
                          if (_photographers.isEmpty) return _popularPhotographerSkeleton();
                          final item = _photographers[index];
                          final user = Map<String, dynamic>.from((item['user'] as Map?) ?? const {});
                          return _popularPhotographerCard(user, item);
                        },
                      ),
                    ),
                  ],
                ),
              ),

              // Categories Filter Pills Header & Chips
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Categories',
                        style: GoogleFonts.outfit(
                          fontSize: 17,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                      ),
                      const SizedBox(height: 12),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        physics: const BouncingScrollPhysics(),
                        child: Row(
                          children: _categories.map((cat) => _categoryPill(cat)).toList(),
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              // Top Picks Section Header
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 10),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Top Picks',
                        style: GoogleFonts.outfit(
                          fontSize: 17,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                      ),
                      Text(
                        '${_photographers.length} Available',
                        style: GoogleFonts.outfit(
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                          color: const Color(0xFFA0A0AB),
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              // Photographer Cards List / Loading / Empty
              _isLoading
                  ? SliverToBoxAdapter(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 40),
                        child: Center(
                          child: Column(
                            children: [
                              const CircularProgressIndicator(color: AppColors.brandBlue, strokeWidth: 2.5),
                              const SizedBox(height: 14),
                              Text(
                                'Finding photographers...',
                                style: GoogleFonts.outfit(color: const Color(0xFFA0A0AB), fontSize: 14),
                              ),
                            ],
                          ),
                        ),
                      ),
                    )
                  : _photographers.isEmpty
                      ? SliverToBoxAdapter(
                          child: Padding(
                            padding: const EdgeInsets.all(40),
                            child: Center(
                              child: Column(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.all(20),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF16161F),
                                      shape: BoxShape.circle,
                                      border: Border.all(color: const Color(0xFF2B2B36)),
                                    ),
                                    child: const Icon(Icons.search_off_rounded, size: 40, color: Color(0xFF71717A)),
                                  ),
                                  const SizedBox(height: 16),
                                  Text(
                                    'No Photographers Found',
                                    style: GoogleFonts.outfit(
                                      fontSize: 18,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.white,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    'Try adjusting your search query or filters',
                                    style: GoogleFonts.outfit(fontSize: 13, color: const Color(0xFFA0A0AB)),
                                  ),
                                  const SizedBox(height: 16),
                                  GestureDetector(
                                    onTap: () {
                                      _searchController.clear();
                                      setState(() {
                                        _selectedCategory = 'All';
                                        _appliedFilters = null;
                                      });
                                      _fetchPhotographers();
                                    },
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                                      decoration: BoxDecoration(
                                        color: AppColors.brandBlue.withValues(alpha: 0.15),
                                        borderRadius: BorderRadius.circular(20),
                                        border: Border.all(color: AppColors.brandBlue.withValues(alpha: 0.4)),
                                      ),
                                      child: Text(
                                        'Reset All Filters',
                                        style: GoogleFonts.outfit(
                                          color: AppColors.brandBlue,
                                          fontSize: 13,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        )
                      : SliverPadding(
                          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
                          sliver: SliverList(
                            delegate: SliverChildBuilderDelegate(
                              (context, index) {
                                final item = _photographers[index];
                                return _photographerCard(item);
                              },
                              childCount: _photographers.length,
                            ),
                          ),
                        ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _popularPhotographerCard(Map<String, dynamic> user, Map<String, dynamic> profile) {
    final name = user['fullName'] ?? 'Photographer';
    final avatar = _cleanAvatarUrl(user['avatar'], name.toString());
    final rating = ratingText(profile);

    return GestureDetector(
      onTap: () {
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => PhotographerProfileScreen(photographerData: profile)),
        );
      },
      child: Container(
        margin: const EdgeInsets.only(right: 14),
        child: Column(
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  padding: const EdgeInsets.all(2.5),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: const LinearGradient(
                      colors: [AppColors.brandBlue, AppColors.brandViolet],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    boxShadow: [
                      BoxShadow(
                        color: AppColors.brandBlue.withValues(alpha: 0.3),
                        blurRadius: 10,
                        offset: const Offset(0, 4),
                      ),
                    ],
                  ),
                  child: CircleAvatar(
                    radius: 28,
                    backgroundColor: const Color(0xFF16161F),
                    backgroundImage: NetworkImage(avatar),
                  ),
                ),
                Positioned(
                  bottom: -2,
                  right: -2,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFF16161F),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFF2B2B36), width: 0.8),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (rating != null) ...[
                          const Icon(Icons.star_rounded, size: 11, color: Color(0xFFF59E0B)),
                          const SizedBox(width: 2),
                        ],
                        Text(
                          rating ?? 'New',
                          style: GoogleFonts.outfit(
                            fontSize: 10,
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            SizedBox(
              width: 68,
              child: Text(
                name.split(' ')[0],
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: GoogleFonts.outfit(
                  fontSize: 12,
                  color: Colors.white,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _popularPhotographerSkeleton() {
    return Container(
      margin: const EdgeInsets.only(right: 14),
      child: Column(
        children: [
          CircleAvatar(
            radius: 30,
            backgroundColor: const Color(0xFF16161F),
          ),
          const SizedBox(height: 8),
          Container(
            width: 48,
            height: 10,
            decoration: BoxDecoration(
              color: const Color(0xFF16161F),
              borderRadius: BorderRadius.circular(4),
            ),
          ),
        ],
      ),
    );
  }

  Widget _categoryPill(Map<String, dynamic> cat) {
    final isSelected = _selectedCategory == cat['name'];
    return GestureDetector(
      onTap: () {
        setState(() => _selectedCategory = cat['name']);
        _fetchPhotographers();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        margin: const EdgeInsets.only(right: 10),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        decoration: BoxDecoration(
          gradient: isSelected
              ? const LinearGradient(
                  colors: [AppColors.brandBlue, AppColors.brandViolet],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                )
              : null,
          color: isSelected ? null : const Color(0xFF16161F),
          borderRadius: BorderRadius.circular(24),
          border: Border.all(
            color: isSelected ? AppColors.brandViolet : const Color(0xFF2B2B36),
            width: isSelected ? 1.2 : 0.8,
          ),
          boxShadow: isSelected
              ? [
                  BoxShadow(
                    color: AppColors.brandBlue.withValues(alpha: 0.35),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ]
              : null,
        ),
        child: Row(
          children: [
            Icon(
              cat['icon'],
              size: 16,
              color: isSelected ? Colors.white : const Color(0xFFA0A0AB),
            ),
            const SizedBox(width: 8),
            Text(
              cat['name'],
              style: GoogleFonts.outfit(
                fontSize: 13,
                fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                color: isSelected ? Colors.white : const Color(0xFFA0A0AB),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _photographerCard(Map<String, dynamic> profile) {
    final id = profile['_id']?.toString() ?? profile['id']?.toString() ?? '';
    final user = (profile['user'] as Map?) ?? const {};
    final name = user['fullName'] ?? 'Photographer';
    final avatar = _cleanAvatarUrl(user['avatar'], name.toString());
    final city = (profile['location']?['city'] ?? '').toString();
    final rating = ratingText(profile);
    final totalReviews = ((profile['totalReviews'] as num?) ?? 0).toInt();
    final price = formatPkr(profile['basePrice']);
    final categoriesList = profile['categories'] as List?;
    String category = 'Photographer';
    if (categoriesList != null && categoriesList.isNotEmpty) {
      if (_selectedCategory != 'All' && categoriesList.contains(_selectedCategory)) {
        category = _selectedCategory;
      } else {
        category = categoriesList.first.toString();
      }
    }
    final isVerified = profile['verificationStatus'] == 'VERIFIED' || profile['isVerified'] == true;

    return GestureDetector(
      onTap: () {
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => PhotographerProfileScreen(photographerData: profile)),
        );
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: const Color(0xFF16161F),
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: const Color(0xFF2B2B36), width: 0.8),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.3),
              blurRadius: 16,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Row(
          children: [
            // Avatar with verified badge
            Stack(
              clipBehavior: Clip.none,
              children: [
                CircleAvatar(
                  radius: 34,
                  backgroundColor: const Color(0xFF252530),
                  backgroundImage: NetworkImage(avatar),
                ),
                if (isVerified)
                  Positioned(
                    bottom: -2,
                    right: -2,
                    child: Container(
                      padding: const EdgeInsets.all(2),
                      decoration: const BoxDecoration(
                        color: Color(0xFF16161F),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.verified_rounded,
                        size: 18,
                        color: AppColors.brandBlue,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(width: 14),

            // Photographer Details
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.outfit(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      if (city.isNotEmpty) ...[
                        const Icon(Icons.location_on_rounded, size: 13, color: Color(0xFF71717A)),
                        const SizedBox(width: 3),
                        Flexible(
                          child: Text(
                            city,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: GoogleFonts.outfit(fontSize: 12, color: const Color(0xFFA0A0AB)),
                          ),
                        ),
                        const SizedBox(width: 8),
                      ],
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: AppColors.brandViolet.withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          category,
                          style: GoogleFonts.outfit(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: AppColors.brandViolet,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Flexible(
                        child: rating == null
                            ? Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: AppColors.brandBlue.withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  'New',
                                  style: GoogleFonts.outfit(fontSize: 11, fontWeight: FontWeight.w600, color: Colors.white),
                                ),
                              )
                            : Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(Icons.star_rounded, size: 15, color: Color(0xFFF59E0B)),
                                  const SizedBox(width: 3),
                                  Text(
                                    rating,
                                    style: GoogleFonts.outfit(fontSize: 13, fontWeight: FontWeight.bold, color: Colors.white),
                                  ),
                                  Flexible(
                                    child: Text(
                                      ' ($totalReviews)',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: GoogleFonts.outfit(fontSize: 11, color: const Color(0xFFA0A0AB)),
                                    ),
                                  ),
                                ],
                              ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        price,
                        style: GoogleFonts.outfit(
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                          color: AppColors.brandBlue,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),

            // Bookmark Button (saved on the server; listed in Profile > Saved)
            ListenableBuilder(
              listenable: SavedService.instance,
              builder: (context, _) {
              final isBookmarked = SavedService.instance.isPhotographerSaved(id);
              return Semantics(
              button: true,
              label: isBookmarked ? 'Remove $name from Saved' : 'Save $name',
              child: GestureDetector(
              onTap: () => toggleSavedWithFeedback(context, SavedKind.photographer, id),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: isBookmarked ? AppColors.brandBlue.withValues(alpha: 0.15) : Colors.transparent,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  isBookmarked ? Icons.bookmark_rounded : Icons.bookmark_border_rounded,
                  color: isBookmarked ? AppColors.brandBlue : const Color(0xFF71717A),
                  size: 20,
                ),
              ),
            ),
              );
              },
            ),
          ],
        ),
      ),
    );
  }
}

