import 'main_navigation_screen.dart';
import 'dart:convert';
import 'dart:async';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import '../core/network/api_client.dart';
import '../core/utils/display_format.dart';
import '../services/saved_service.dart';
import '../shared/saved_actions.dart';
import 'photographer_profile_screen.dart';

// ─── Design tokens (match screenshot exactly) ─────────────────────────────────
class _S {
  static const bg      = Color(0xFF0D0D0F);
  static const card    = Color(0xFF161618);
  static const chip    = Color(0xFF1C1C1E);
  static const blue    = Color(0xFF3478F6);
  static const border  = Color(0xFF2C2C2E);
  static const amber   = Color(0xFFF59E0B);
  static const white   = Color(0xFFFFFFFF);
  static const sub     = Color(0xFF8E8E93);
  static const muted   = Color(0xFF636366);
}

class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  final _searchCtrl = TextEditingController();
  final _focusNode  = FocusNode();
  Timer? _debounce;

  List<dynamic> _results   = [];
  bool _isLoading          = false;
  bool _hasSearched        = false;

  // Active filter state
  Map<String, dynamic> _activeFilters = {};
  final List<String> _activeChips     = [];
  List<String> _categories      = ['All'];

  @override
  void initState() {
    super.initState();
    _fetchCategories();
    // Load initial unfiltered list
    _runSearch();
    _searchCtrl.addListener(_onSearchChanged);
  }

  Future<void> _fetchCategories() async {
    try {
      final res = await ApiClient.get('/photographers/categories');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data['success'] == true && data['data'] is List) {
          final List<String> fetched = List<String>.from(data['data']);
          if (!fetched.contains('All')) fetched.insert(0, 'All');
          if (mounted) setState(() => _categories = fetched);
        }
      }
    } catch (e) {
      debugPrint("Error fetching categories: $e");
    }
  }

  void _onSearchChanged() {
    if (_debounce?.isActive ?? false) _debounce!.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      _runSearch();
    });
  }

  void _selectCategory(String cat) {
    setState(() {
      if (cat == 'All') {
        _activeFilters.remove('category');
      } else {
        _activeFilters['category'] = cat;
      }
      _rebuildChips();
    });
    _runSearch();
  }

  @override
  void dispose() {
    _searchCtrl.removeListener(_onSearchChanged);
    _debounce?.cancel();
    _searchCtrl.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  // ── API call ──────────────────────────────────────────────────────────────
  Future<void> _runSearch() async {
    setState(() => _isLoading = true);
    try {
      final params = <String>[];

      if (_searchCtrl.text.trim().isNotEmpty) {
        params.add('search=${Uri.encodeComponent(_searchCtrl.text.trim())}');
      }
      if (_activeFilters['city'] != null && _activeFilters['city'] != 'All') {
        params.add('city=${Uri.encodeComponent(_activeFilters['city'])}');
      }
      if (_activeFilters['minRating'] != null && (_activeFilters['minRating'] as num) > 1.0) {
        params.add('minRating=${_activeFilters['minRating']}');
      }
      if (_activeFilters['minPrice'] != null && (_activeFilters['minPrice'] as num) > 5000) {
        params.add('minPrice=${_activeFilters['minPrice']}');
      }
      if (_activeFilters['maxPrice'] != null && (_activeFilters['maxPrice'] as num) < 200000) {
        params.add('maxPrice=${_activeFilters['maxPrice']}');
      }
      if (_activeFilters['category'] != null && _activeFilters['category'] != 'All') {
        params.add('category=${Uri.encodeComponent(_activeFilters['category'])}');
      }
      if (_activeFilters['date'] != null) {
        final dStr = (_activeFilters['date'] as DateTime).toIso8601String().split('T')[0];
        params.add('date=$dStr');
      }

      final endpoint =
          '/photographers${params.isNotEmpty ? '?${params.join('&')}' : ''}';
      final res = await ApiClient.get(endpoint);

      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() {
          _results    = body['data'] as List<dynamic>? ?? [];
          _hasSearched = true;
        });
      }
    } catch (_) {
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  // ── AI Style Matcher (FR-4 / FR-13 / TASK-004) ───────────────────────────
  Future<void> _pickImageAndRecommend() async {
    final picker = ImagePicker();
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: _S.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'AI Visual Style Matcher',
                style: GoogleFonts.outfit(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: _S.white,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'Upload an inspiration photo to match photographer styles',
                style: GoogleFonts.outfit(fontSize: 12, color: _S.sub),
              ),
              const SizedBox(height: 16),
              ListTile(
                leading: const Icon(Icons.photo_library_outlined, color: _S.blue),
                title: Text('Choose from Gallery', style: GoogleFonts.outfit(color: _S.white)),
                onTap: () => Navigator.pop(ctx, ImageSource.gallery),
              ),
              ListTile(
                leading: const Icon(Icons.camera_alt_outlined, color: Colors.purpleAccent),
                title: Text('Take a Photo', style: GoogleFonts.outfit(color: _S.white)),
                onTap: () => Navigator.pop(ctx, ImageSource.camera),
              ),
            ],
          ),
        ),
      ),
    );

    if (source == null) return;

    try {
      final picked = await picker.pickImage(source: source, maxWidth: 1600, imageQuality: 85);
      if (picked == null || !mounted) return;

      final bytes = await picked.readAsBytes();
      if (!mounted) return;

      _showAiRecommendationSheet(bytes, picked.name);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to load image: $e')),
        );
      }
    }
  }

  void _showAiRecommendationSheet(Uint8List imageBytes, String filename) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _S.bg,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => _AiRecommendationSheet(
        imageBytes: imageBytes,
        filename: filename,
        onSelectPhotographer: (photographerId) {
          Navigator.pop(ctx);
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => PhotographerProfileScreen(photographerId: photographerId),
            ),
          );
        },
      ),
    );
  }

  // ── Show filter bottom sheet ──────────────────────────────────────────────
  void _showFilters() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _FilterSheet(
        current: _activeFilters,
        onApply: (filters) {
          setState(() {
            _activeFilters = filters;
            _rebuildChips();
          });
          _runSearch();
        },
      ),
    );
  }

  void _rebuildChips() {
    _activeChips.clear();
    if (_activeFilters['city'] != null && _activeFilters['city'] != 'All') {
      _activeChips.add(_activeFilters['city']);
    }
    if (_activeFilters['category'] != null && _activeFilters['category'] != 'All') {
      _activeChips.add(_activeFilters['category']);
    }
    if (_activeFilters['minRating'] != null && (_activeFilters['minRating'] as num) > 1.0) {
      _activeChips.add('${_activeFilters['minRating']}★ & up');
    }
  }

  void _removeChip(String chip) {
    setState(() {
      if (chip == _activeFilters['city']) _activeFilters.remove('city');
      if (chip == _activeFilters['category']) _activeFilters.remove('category');
      if (chip.contains('★')) _activeFilters.remove('minRating');
      _rebuildChips();
    });
    _runSearch();
  }

  // ── Build ─────────────────────────────────────────────────────────────────
  @override
  Widget build(BuildContext context) {
    final selectedCat = _activeFilters['category'] ?? 'All';

    return Scaffold(
      backgroundColor: _S.bg,
      body: SafeArea(
        child: Column(
          children: [
            // ── Search Bar Row ──────────────────────────────────────────────
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
              child: Row(
                children: [
                  Expanded(
                    child: Container(
                      height: 44,
                      decoration: BoxDecoration(
                        color: _S.chip,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: _S.border, width: 0.6),
                      ),
                      child: Row(
                        children: [
                          const SizedBox(width: 12),
                          const Icon(Icons.search, color: _S.muted, size: 20),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              controller: _searchCtrl,
                              focusNode: _focusNode,
                              style: GoogleFonts.outfit(
                                  fontSize: 14, color: _S.white),
                              decoration: InputDecoration(
                                border: InputBorder.none,
                                hintText: 'Search photographers...',
                                hintStyle: GoogleFonts.outfit(
                                    fontSize: 14, color: _S.muted),
                                isDense: true,
                                contentPadding: EdgeInsets.zero,
                              ),
                              onSubmitted: (_) => _runSearch(),
                              textInputAction: TextInputAction.search,
                            ),
                          ),
                          if (_searchCtrl.text.isNotEmpty)
                            GestureDetector(
                              onTap: () {
                                _searchCtrl.clear();
                                _runSearch();
                              },
                              child: const Padding(
                                padding: EdgeInsets.symmetric(horizontal: 8),
                                child: Icon(Icons.close,
                                    color: _S.muted, size: 18),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  // Filter button
                  GestureDetector(
                    onTap: _showFilters,
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: _activeFilters.isNotEmpty
                            ? _S.blue
                            : _S.chip,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: _S.border, width: 0.6),
                      ),
                      child: Icon(
                        Icons.tune_rounded,
                        color: _activeFilters.isNotEmpty
                            ? Colors.white
                            : _S.sub,
                        size: 20,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  // AI Visual Matcher button (FR-4 / FR-13 / TASK-004)
                  Semantics(
                    button: true,
                    label: 'AI style matcher: find photographers from a photo',
                    excludeSemantics: true,
                    child: GestureDetector(
                    onTap: _pickImageAndRecommend,
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [Color(0xFF7C3AED), Color(0xFF3B82F6)],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(12),
                        boxShadow: [
                          BoxShadow(
                            color: const Color(0xFF7C3AED).withValues(alpha: 0.35),
                            blurRadius: 8,
                            offset: const Offset(0, 2),
                          ),
                        ],
                      ),
                      child: const Icon(
                        Icons.auto_awesome,
                        color: Colors.white,
                        size: 20,
                      ),
                    ),
                  ),
                  ),
                ],
              ),
            ),

            // ── Real-Time Category Chips Row ─────────────────────────────────
            Container(
              height: 44,
              margin: const EdgeInsets.only(top: 8),
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                itemCount: _categories.length,
                itemBuilder: (context, index) {
                  final cat = _categories[index];
                  final isSelected = selectedCat == cat;
                  return GestureDetector(
                    onTap: () => _selectCategory(cat),
                    child: Container(
                      margin: const EdgeInsets.only(right: 8),
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                      decoration: BoxDecoration(
                        color: isSelected ? _S.blue : _S.chip,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: isSelected ? _S.blue : _S.border,
                          width: 0.8,
                        ),
                      ),
                      child: Text(
                        cat,
                        style: GoogleFonts.outfit(
                          fontSize: 12,
                          fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                          color: isSelected ? Colors.white : _S.sub,
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),

            // ── Active filter chips ─────────────────────────────────────────
            if (_activeChips.isNotEmpty)
              SizedBox(
                height: 40,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                  children: [
                    ..._activeChips.map((chip) => _ActiveChip(
                          label: chip,
                          onRemove: () => _removeChip(chip),
                        )),
                  ],
                ),
              )
            else
              const SizedBox(height: 4),

            // ── Divider ─────────────────────────────────────────────────────
            Container(height: 0.5, color: _S.border),

            // ── Results ─────────────────────────────────────────────────────
            Expanded(
              child: _isLoading
                  ? const Center(
                      child: CircularProgressIndicator(color: _S.blue))
                  : !_hasSearched
                      ? _EmptyState(
                          icon: Icons.search,
                          message: 'Search for photographers',
                          sub: 'by name, city, or specialty',
                        )
                      : _results.isEmpty
                          ? _EmptyState(
                              icon: Icons.person_search_outlined,
                              message: 'No photographers found',
                              sub: 'Try adjusting your filters',
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              itemCount: _results.length,
                              itemBuilder: (context, i) =>
                                  _PhotographerCard(
                                data: _results[i],
                                onTap: () => Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => PhotographerProfileScreen(
                                      photographerData: _results[i]
                                          as Map<String, dynamic>,
                                    ),
                                  ),
                                ),
                              ),
                            ),
            ),
          ],
        ),
      ),
    );
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  Photographer Card — matches design exactly
// ════════════════════════════════════════════════════════════════════════════
class _PhotographerCard extends StatefulWidget {
  final dynamic data;
  final VoidCallback onTap;
  const _PhotographerCard({required this.data, required this.onTap});

  @override
  State<_PhotographerCard> createState() => _PhotographerCardState();
}

class _PhotographerCardState extends State<_PhotographerCard> {
  @override
  void initState() {
    super.initState();
    SavedService.instance.ensureLoaded();
  }

  @override
  Widget build(BuildContext context) {
    final d          = widget.data as Map<String, dynamic>;
    final user       = d['user'] as Map<String, dynamic>? ?? {};
    final name       = user['fullName'] as String? ?? 'Photographer';
    final rawAvatar = user['avatar'] as String? ??
        'https://api.dicebear.com/7.x/initials/png?seed=${Uri.encodeComponent(name)}';
    final avatar = ApiClient.mediaUrl(rawAvatar).replaceAll('/svg?', '/png?');
    final locationMap = d['location'] as Map<String, dynamic>?;
    final city       = locationMap?['city']?.toString() ?? '';
    final rating     = ratingText(d);
    final reviews    = (d['totalReviews'] as num?)?.toInt() ?? 0;
    final basePrice  = (d['basePrice'] as num?)?.toDouble() ?? 0.0;
    final packages   = d['packages'] as List<dynamic>? ?? [];
    final displayPrice = basePrice > 0
        ? basePrice
        : (packages.isNotEmpty ? (packages.first['price'] as num?)?.toDouble() ?? 0.0 : 0.0);

    return GestureDetector(
      onTap: widget.onTap,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 5),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: _S.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: _S.border, width: 0.5),
        ),
        child: Row(
          children: [
            // ── Avatar ──────────────────────────────────────────────────────
            ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Image.network(
                avatar,
                width: 64,
                height: 72,
                fit: BoxFit.cover,
                errorBuilder: (context, error, stackTrace) => Container(
                  width: 64,
                  height: 72,
                  color: _S.chip,
                  child: const Icon(Icons.person, color: _S.muted),
                ),
              ),
            ),
            const SizedBox(width: 12),

            // ── Info ─────────────────────────────────────────────────────────
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    name,
                    style: GoogleFonts.outfit(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: _S.white,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 2),
                  if (city.isNotEmpty)
                    Text(
                      city,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.outfit(
                          fontSize: 12, color: _S.sub),
                    ),
                  const SizedBox(height: 5),
                  // Stars + review count
                  Row(
                    children: [
                      if (rating != null) ...[
                        const Icon(Icons.star_rounded,
                            color: _S.amber, size: 14),
                        const SizedBox(width: 3),
                      ],
                      Text(
                        rating ?? 'New',
                        style: GoogleFonts.outfit(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: _S.white,
                        ),
                      ),
                      if (rating != null) Text(
                        '  ($reviews)',
                        style: GoogleFonts.outfit(
                            fontSize: 12, color: _S.sub),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  if (displayPrice > 0)
                    Text(
                      'Rs. ${_fmt(displayPrice)} / starting',
                      style: GoogleFonts.outfit(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: _S.sub,
                      ),
                    ),
                ],
              ),
            ),

            // ── Bookmark ─────────────────────────────────────────────────────
            // Saved on the server; listed in Profile > Saved.
            ListenableBuilder(
              listenable: SavedService.instance,
              builder: (context, _) {
                final pid = d['_id']?.toString() ?? d['id']?.toString();
                final saved = SavedService.instance.isPhotographerSaved(pid);
                return IconButton(
                  tooltip: saved ? 'Remove from Saved' : 'Save photographer',
                  constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
                  padding: const EdgeInsets.only(left: 8),
                  onPressed: () => toggleSavedWithFeedback(context, SavedKind.photographer, pid),
                  icon: Icon(
                    saved ? Icons.bookmark_rounded : Icons.bookmark_border_rounded,
                    color: saved ? _S.blue : _S.muted,
                    size: 22,
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  String _fmt(double v) {
    final s = v.round().toString();
    final result = StringBuffer();
    int count = 0;
    for (int i = s.length - 1; i >= 0; i--) {
      if (count > 0 && count % 3 == 0) result.write(',');
      result.write(s[i]);
      count++;
    }
    return result.toString().split('').reversed.join();
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  Active filter chip
// ════════════════════════════════════════════════════════════════════════════
class _ActiveChip extends StatelessWidget {
  final String label;
  final VoidCallback onRemove;
  const _ActiveChip({required this.label, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(right: 8),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: _S.chip,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: _S.border, width: 0.6),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label,
              style: GoogleFonts.outfit(
                  fontSize: 12, color: _S.white, fontWeight: FontWeight.w500)),
          const SizedBox(width: 4),
          GestureDetector(
            onTap: onRemove,
            child: const Icon(Icons.close, size: 14, color: _S.muted),
          ),
        ],
      ),
    );
  }
}



// ════════════════════════════════════════════════════════════════════════════
//  Empty State
// ════════════════════════════════════════════════════════════════════════════
class _EmptyState extends StatelessWidget {
  final IconData icon;
  final String message;
  final String sub;
  const _EmptyState(
      {required this.icon, required this.message, required this.sub});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
              color: _S.chip,
              shape: BoxShape.circle,
            ),
            child: Icon(icon, size: 34, color: _S.muted),
          ),
          const SizedBox(height: 16),
          Text(message,
              style: GoogleFonts.outfit(
                  fontSize: 18,
                  fontWeight: FontWeight.w600,
                  color: _S.white)),
          const SizedBox(height: 6),
          Text(sub,
              style: GoogleFonts.outfit(fontSize: 13, color: _S.sub)),
        ],
      ),
    );
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  Filter Bottom Sheet — pixel-perfect match to design
// ════════════════════════════════════════════════════════════════════════════
class _FilterSheet extends StatefulWidget {
  final Map<String, dynamic> current;
  final Function(Map<String, dynamic>) onApply;
  const _FilterSheet({required this.current, required this.onApply});

  @override
  State<_FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<_FilterSheet> {
  List<String> _cities = ['All'];
  List<String> _specializations = ['All'];

  late String _city;
  late double _minRating;
  late RangeValues _price;
  late String _specialization;
  DateTime? _date;

  @override
  void initState() {
    super.initState();
    _city           = widget.current['city'] as String? ?? 'All';
    _minRating      = (widget.current['minRating'] as num?)?.toDouble() ?? 1.0;
    _price          = RangeValues(
      (widget.current['minPrice'] as num?)?.toDouble() ?? 5000,
      (widget.current['maxPrice'] as num?)?.toDouble() ?? 200000,
    );
    _specialization = widget.current['category'] as String? ?? 'All';
    _date           = widget.current['date'] as DateTime?;
    // DropdownButton requires its value to exist in items, so seed the
    // placeholder list with the current selection until the real list loads.
    if (_city != 'All') _cities = ['All', _city];
    _fetchFilterOptions();
  }

  Future<void> _fetchFilterOptions() async {
    try {
      final citiesRes = await ApiClient.get('/photographers/cities');
      if (citiesRes.statusCode == 200) {
        final data = jsonDecode(citiesRes.body);
        if (data['success'] == true && data['data'] is List) {
          final List<String> fetched = List<String>.from(data['data']);
          if (!fetched.contains('All')) fetched.insert(0, 'All');
          if (!fetched.contains(_city)) fetched.add(_city);
          if (mounted) setState(() => _cities = fetched);
        }
      }

      final catRes = await ApiClient.get('/photographers/categories');
      if (catRes.statusCode == 200) {
        final data = jsonDecode(catRes.body);
        if (data['success'] == true && data['data'] is List) {
          final List<String> fetched = List<String>.from(data['data']);
          if (!fetched.contains('All')) fetched.insert(0, 'All');
          if (mounted) setState(() => _specializations = fetched);
        }
      }
    } catch (e) {
      debugPrint("Error fetching filter options: $e");
    }
  }

  void _reset() => setState(() {
        _city           = 'All';
        _minRating      = 1.0;
        _price          = const RangeValues(5000, 200000);
        _specialization = 'All';
        _date           = null;
      });

  String _fmtPKR(double v) =>
      'Rs. ${v.round().toString().replaceAllMapped(RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'), (m) => '${m[1]},')}';

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF141418).withValues(alpha: 0.96),
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        border: Border.all(color: const Color(0xFF2D2D36), width: 0.8),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.6),
            blurRadius: 30,
            offset: const Offset(0, -10),
          ),
        ],
      ),
      padding: EdgeInsets.fromLTRB(
          24, 16, 24, 24 + MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            // ── Handle ─────────────────────────────────────────────────────
            Center(
              child: Container(
                width: 44,
                height: 5,
                decoration: BoxDecoration(
                  color: const Color(0xFF3A3A46),
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
            ),
            const SizedBox(height: 18),

            // ── Header ─────────────────────────────────────────────────────
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    GestureDetector(
                      onTap: () => MainNavigationScreen.goBack(context),
                      child: Container(
                        width: 38,
                        height: 38,
                        decoration: BoxDecoration(
                          color: const Color(0xFF22222A),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF32323D)),
                        ),
                        child: const Icon(Icons.arrow_back_ios_new_rounded,
                            size: 16, color: Colors.white),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Text(
                      'Filter',
                      style: GoogleFonts.outfit(
                        fontSize: 22,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                  ],
                ),
                GestureDetector(
                  onTap: _reset,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFF3478F6).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                          color: const Color(0xFF3478F6).withValues(alpha: 0.3)),
                    ),
                    child: Text(
                      'Reset',
                      style: GoogleFonts.outfit(
                        color: const Color(0xFF3478F6),
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 24),

            // ── City ───────────────────────────────────────────────────────
            _Label('CITY'),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 2),
              decoration: BoxDecoration(
                color: const Color(0xFF1C1C24),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFF2D2D38), width: 0.8),
              ),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: _city,
                  isExpanded: true,
                  dropdownColor: const Color(0xFF1C1C24),
                  icon: const Icon(Icons.keyboard_arrow_down_rounded,
                      color: Color(0xFFA0A0AB), size: 22),
                  items: _cities
                      .map((c) => DropdownMenuItem(
                          value: c,
                          child: Text(c,
                              style: GoogleFonts.outfit(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w500,
                                  color: Colors.white))))
                      .toList(),
                  onChanged: (v) => setState(() => _city = v!),
                ),
              ),
            ),
            const SizedBox(height: 24),

            // ── Minimum Rating ─────────────────────────────────────────────
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _Label('MINIMUM RATING'),
                Text(
                  '${_minRating.toStringAsFixed(1)}+ Stars',
                  style: GoogleFonts.outfit(
                    fontSize: 13,
                    color: const Color(0xFFF59E0B),
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Container(
              padding:
                  const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              decoration: BoxDecoration(
                color: const Color(0xFF1C1C24),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFF2D2D38), width: 0.8),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: List.generate(5, (index) {
                  final ratingVal = (index + 1).toDouble();
                  final isSelected = ratingVal <= _minRating;
                  return GestureDetector(
                    onTap: () => setState(() => _minRating = ratingVal),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 150),
                      padding: const EdgeInsets.all(4),
                      child: Icon(
                        isSelected
                            ? Icons.star_rounded
                            : Icons.star_border_rounded,
                        size: 30,
                        color: isSelected
                            ? const Color(0xFFF59E0B)
                            : const Color(0xFF4A4A58),
                      ),
                    ),
                  );
                }),
              ),
            ),
            const SizedBox(height: 24),

            // ── Price Range ────────────────────────────────────────────────
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _Label('PRICE RANGE (PKR)'),
                Text(
                  '${_fmtPKR(_price.start)} – ${_fmtPKR(_price.end)}',
                  style: GoogleFonts.outfit(
                      fontSize: 13,
                      fontWeight: FontWeight.bold,
                      color: Colors.white),
                ),
              ],
            ),
            const SizedBox(height: 6),
            SliderTheme(
              data: SliderTheme.of(context).copyWith(
                activeTrackColor: const Color(0xFF3478F6),
                inactiveTrackColor: const Color(0xFF252530),
                thumbColor: const Color(0xFF3478F6),
                overlayColor: const Color(0xFF3478F6).withValues(alpha: 0.15),
                rangeThumbShape: const RoundRangeSliderThumbShape(
                    enabledThumbRadius: 10),
              ),
              child: RangeSlider(
                values: _price,
                min: 5000,
                max: 200000,
                divisions: 39,
                onChanged: (v) => setState(() => _price = v),
              ),
            ),
            const SizedBox(height: 24),

            // ── Specialization ─────────────────────────────────────────────
            _Label('SPECIALIZATION'),
            const SizedBox(height: 12),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: _specializations.map((s) {
                final sel = s == _specialization;
                return GestureDetector(
                  onTap: () => setState(() => _specialization = s),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    padding: const EdgeInsets.symmetric(
                        horizontal: 18, vertical: 10),
                    decoration: BoxDecoration(
                      gradient: sel
                          ? const LinearGradient(
                              colors: [Color(0xFF3478F6), Color(0xFF8B5CF6)],
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                            )
                          : null,
                      color: sel ? null : const Color(0xFF1C1C24),
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(
                        color: sel
                            ? const Color(0xFF8B5CF6)
                            : const Color(0xFF2D2D38),
                        width: sel ? 1.2 : 0.8,
                      ),
                      boxShadow: sel
                          ? [
                              BoxShadow(
                                color: const Color(0xFF3478F6).withValues(alpha: 0.35),
                                blurRadius: 12,
                                offset: const Offset(0, 4),
                              )
                            ]
                          : null,
                    ),
                    child: Text(s,
                        style: GoogleFonts.outfit(
                          fontSize: 13,
                          fontWeight:
                              sel ? FontWeight.bold : FontWeight.w500,
                          color:
                              sel ? Colors.white : const Color(0xFFA0A0AB),
                        )),
                  ),
                );
              }).toList(),
            ),
            const SizedBox(height: 24),

            // ── Availability Date ──────────────────────────────────────────
            _Label('AVAILABILITY DATE'),
            const SizedBox(height: 8),
            InkWell(
              onTap: () async {
                final picked = await showDatePicker(
                  context: context,
                  initialDate: _date ?? DateTime.now(),
                  firstDate: DateTime.now(),
                  lastDate:
                      DateTime.now().add(const Duration(days: 365)),
                  builder: (ctx, child) => Theme(
                    data: Theme.of(ctx).copyWith(
                      colorScheme: const ColorScheme.dark(
                        primary: Color(0xFF3478F6),
                        surface: Color(0xFF1C1C24),
                      ),
                    ),
                    child: child!,
                  ),
                );
                if (picked != null) setState(() => _date = picked);
              },
              borderRadius: BorderRadius.circular(16),
              child: Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFF1C1C24),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFF2D2D38), width: 0.8),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.calendar_month_rounded,
                            size: 20, color: Color(0xFF3478F6)),
                        const SizedBox(width: 12),
                        Text(
                          _date == null
                              ? 'Select date'
                              : '${_date!.day}/${_date!.month}/${_date!.year}',
                          style: GoogleFonts.outfit(
                            fontSize: 14,
                            fontWeight: _date == null
                                ? FontWeight.w400
                                : FontWeight.w600,
                            color: _date == null
                                ? const Color(0xFFA0A0AB)
                                : Colors.white,
                          ),
                        ),
                      ],
                    ),
                    if (_date != null)
                      GestureDetector(
                        onTap: () => setState(() => _date = null),
                        child: const Icon(Icons.close_rounded,
                            size: 18, color: Color(0xFFA0A0AB)),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 32),

            // ── Apply CTA ──────────────────────────────────────────────────
            Container(
              width: double.infinity,
              height: 54,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF3478F6), Color(0xFF8B5CF6)],
                  begin: Alignment.centerLeft,
                  end: Alignment.centerRight,
                ),
                borderRadius: BorderRadius.circular(18),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF3478F6).withValues(alpha: 0.4),
                    blurRadius: 16,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: ElevatedButton(
                onPressed: () {
                  widget.onApply({
                    'city'       : _city,
                    'minRating'  : _minRating,
                    'minPrice'   : _price.start,
                    'maxPrice'   : _price.end,
                    'category'   : _specialization,
                    'date'       : _date,
                  });
                  Navigator.pop(context);
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.transparent,
                  shadowColor: Colors.transparent,
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(18)),
                ),
                child: Text('Apply Filters',
                    style: GoogleFonts.outfit(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                        letterSpacing: 0.3)),
              ),
            ),
            const SizedBox(height: 12),
          ],
        ),
      ),
    );
  }
}

class _Label extends StatelessWidget {
  final String text;
  const _Label(this.text);

  @override
  Widget build(BuildContext context) => Text(
        text,
        style: GoogleFonts.outfit(
          fontSize: 13,
          fontWeight: FontWeight.w600,
          color: _S.sub,
          letterSpacing: 0.1,
        ),
      );
}

// ─── AI Style Recommendation Modal Sheet (FR-4 / FR-13 / TASK-004) ────────────
class _AiRecommendationSheet extends StatefulWidget {
  final Uint8List imageBytes;
  final String filename;
  final void Function(String photographerId) onSelectPhotographer;

  const _AiRecommendationSheet({
    required this.imageBytes,
    required this.filename,
    required this.onSelectPhotographer,
  });

  @override
  State<_AiRecommendationSheet> createState() => _AiRecommendationSheetState();
}

class _AiRecommendationSheetState extends State<_AiRecommendationSheet> {
  bool _isAnalyzing = true;
  String? _error;
  Map<String, dynamic>? _reference;
  List<dynamic> _recommendations = [];

  @override
  void initState() {
    super.initState();
    _analyzeReferenceImage();
  }

  Future<void> _analyzeReferenceImage() async {
    setState(() {
      _isAnalyzing = true;
      _error = null;
    });

    try {
      final res = await ApiClient.multipartPostBytes(
        '/ai/recommend-photographers',
        fileField: 'image',
        fileBytes: widget.imageBytes,
        fileName: widget.filename.isNotEmpty ? widget.filename : 'reference.jpg',
        // The first analysis after the AI service starts loads the vision model
        // and scans portfolios (~25 s); later ones take ~3 s.
        timeout: const Duration(seconds: 60),
      );

      final body = jsonDecode(res.body);

      if (res.statusCode == 200 && body['success'] == true && body['data'] != null) {
        final data = body['data'];
        if (mounted) {
          setState(() {
            _reference = data['reference'] as Map<String, dynamic>?;
            _recommendations = (data['results'] as List<dynamic>?) ?? [];
            _isAnalyzing = false;
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _error = body['message'] ?? 'Failed to analyze reference image';
            _isAnalyzing = false;
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _isAnalyzing = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = (_reference?['palette'] as List<dynamic>?)?.cast<String>() ?? [];
    final tags = (_reference?['detectedTags'] as List<dynamic>?)?.cast<String>() ?? [];

    return Container(
      height: MediaQuery.of(context).size.height * 0.85,
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
      decoration: const BoxDecoration(
        color: _S.bg,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Drag handle
          Center(
            child: Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: _S.border,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          const SizedBox(height: 16),

          // Header
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFF7C3AED), Color(0xFF3B82F6)],
                      ),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(Icons.auto_awesome, color: Colors.white, size: 18),
                  ),
                  const SizedBox(width: 10),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'AI Style Recommendations',
                        style: GoogleFonts.outfit(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: _S.white,
                        ),
                      ),
                      Text(
                        'Visual similarity & aesthetic matching',
                        style: GoogleFonts.outfit(fontSize: 11, color: _S.sub),
                      ),
                    ],
                  ),
                ],
              ),
              IconButton(
                icon: const Icon(Icons.close, color: _S.sub, size: 20),
                onPressed: () => Navigator.pop(context),
              ),
            ],
          ),

          const SizedBox(height: 14),
          const Divider(color: _S.border, height: 1),
          const SizedBox(height: 14),

          // Reference Preview & Fingerprint
          Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.memory(
                  widget.imageBytes,
                  width: 70,
                  height: 70,
                  fit: BoxFit.cover,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Reference Inspiration',
                      style: GoogleFonts.outfit(fontSize: 13, fontWeight: FontWeight.bold, color: _S.white),
                    ),
                    const SizedBox(height: 4),
                    if (palette.isNotEmpty)
                      Row(
                        children: palette.take(5).map((hex) {
                          Color? c;
                          try {
                            final clean = hex.replaceAll('#', '');
                            c = Color(int.parse('FF$clean', radix: 16));
                          } catch (_) {}
                          return Container(
                            margin: const EdgeInsets.only(right: 6),
                            width: 16,
                            height: 16,
                            decoration: BoxDecoration(
                              color: c ?? Colors.grey,
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white24, width: 0.8),
                            ),
                          );
                        }).toList(),
                      ),
                    if (tags.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(
                          tags.take(3).map((t) => '#$t').join('  '),
                          style: GoogleFonts.outfit(fontSize: 11, color: const Color(0xFF93C5FD)),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),

          const SizedBox(height: 16),

          // Content body
          Expanded(
            child: _isAnalyzing
                ? Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const CircularProgressIndicator(color: Color(0xFF7C3AED)),
                        const SizedBox(height: 16),
                        Text(
                          'Comparing visual aesthetics...',
                          style: GoogleFonts.outfit(fontSize: 14, fontWeight: FontWeight.bold, color: _S.white),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Extracting color palette, YOLO scene heuristics & portfolio cosine similarity',
                          textAlign: TextAlign.center,
                          style: GoogleFonts.outfit(fontSize: 12, color: _S.sub),
                        ),
                      ],
                    ),
                  )
                : _error != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              const Icon(Icons.error_outline, color: Colors.redAccent, size: 40),
                              const SizedBox(height: 12),
                              Text(
                                _error!,
                                textAlign: TextAlign.center,
                                style: GoogleFonts.outfit(fontSize: 13, color: Colors.redAccent),
                              ),
                              const SizedBox(height: 16),
                              ElevatedButton(
                                onPressed: _analyzeReferenceImage,
                                style: ElevatedButton.styleFrom(backgroundColor: _S.chip),
                                child: const Text('Retry Analysis'),
                              ),
                            ],
                          ),
                        ),
                      )
                    : _recommendations.isEmpty
                        ? Center(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                const Icon(Icons.search_off_outlined, color: _S.sub, size: 40),
                                const SizedBox(height: 12),
                                Text(
                                  'No style matches found',
                                  style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: _S.white),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'Try uploading a photo with clearer lighting and subjects',
                                  style: GoogleFonts.outfit(fontSize: 12, color: _S.sub),
                                ),
                              ],
                            ),
                          )
                        : ListView.separated(
                            itemCount: _recommendations.length,
                            separatorBuilder: (context, index) => const SizedBox(height: 12),
                            itemBuilder: (context, idx) {
                              final p = _recommendations[idx];
                              final pId = p['photographerId']?.toString() ?? '';
                              final name = p['name'] ?? 'Photographer';
                              final avatar = p['avatar'] ?? '';
                              final city = p['city'] ?? 'Location';
                              final score = (p['matchScore'] as num?)?.round() ?? 80;
                              final price = p['basePrice'] ?? 0;

                              return Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: _S.card,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(color: _S.border, width: 0.8),
                                ),
                                child: Row(
                                  children: [
                                    CircleAvatar(
                                      radius: 24,
                                      backgroundColor: _S.chip,
                                      backgroundImage: avatar.isNotEmpty
                                          ? NetworkImage(avatar)
                                          : NetworkImage('https://api.dicebear.com/7.x/initials/png?seed=$name'),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            children: [
                                              Expanded(
                                                child: Text(
                                                  name,
                                                  style: GoogleFonts.outfit(
                                                    fontSize: 14,
                                                    fontWeight: FontWeight.bold,
                                                    color: _S.white,
                                                  ),
                                                ),
                                              ),
                                              Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFF7C3AED).withValues(alpha: 0.2),
                                                  borderRadius: BorderRadius.circular(8),
                                                  border: Border.all(
                                                    color: const Color(0xFF7C3AED).withValues(alpha: 0.4),
                                                    width: 0.8,
                                                  ),
                                                ),
                                                child: Text(
                                                  '$score% Match',
                                                  style: GoogleFonts.outfit(
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.bold,
                                                    color: const Color(0xFFC4B5FD),
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            city,
                                            style: GoogleFonts.outfit(fontSize: 11, color: _S.sub),
                                          ),
                                          const SizedBox(height: 6),
                                          Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Text(
                                                'From PKR $price',
                                                style: GoogleFonts.outfit(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.w600,
                                                  color: const Color(0xFF4ADE80),
                                                ),
                                              ),
                                              GestureDetector(
                                                onTap: () => widget.onSelectPhotographer(pId),
                                                child: Container(
                                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                                  decoration: BoxDecoration(
                                                    color: _S.blue,
                                                    borderRadius: BorderRadius.circular(8),
                                                  ),
                                                  child: Text(
                                                    'View Profile',
                                                    style: GoogleFonts.outfit(
                                                      fontSize: 11,
                                                      fontWeight: FontWeight.bold,
                                                      color: Colors.white,
                                                    ),
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}

