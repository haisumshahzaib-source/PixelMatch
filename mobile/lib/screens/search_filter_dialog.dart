import 'dart:convert';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/network/api_client.dart';

class SearchFilterDialog extends StatefulWidget {
  final Function(Map<String, dynamic> filters) onApply;

  const SearchFilterDialog({super.key, required this.onApply});

  @override
  State<SearchFilterDialog> createState() => _SearchFilterDialogState();
}

class _SearchFilterDialogState extends State<SearchFilterDialog> {
  String _selectedCity = 'All';
  double _minRating = 1.0;
  RangeValues _priceRange = const RangeValues(5000, 200000);
  String _selectedCategory = 'All';
  DateTime? _selectedDate;

  List<String> _cities = ['All', 'Islamabad', 'Lahore', 'Karachi', 'Rawalpindi', 'Peshawar'];
  List<String> _categories = ['All', 'Wedding', 'Fashion', 'Corporate', 'Product', 'Landscape'];
  bool _isLoadingOptions = true;

  @override
  void initState() {
    super.initState();
    _fetchDynamicOptions();
  }

  Future<void> _fetchDynamicOptions() async {
    try {
      final citiesRes = await ApiClient.get('/photographers/cities');
      if (citiesRes.statusCode == 200) {
        final data = jsonDecode(citiesRes.body);
        if (data['success'] == true && data['data'] is List) {
          final List<String> fetched = List<String>.from(data['data']);
          if (!fetched.contains('All')) fetched.insert(0, 'All');
          if (mounted) setState(() => _cities = fetched);
        }
      }

      final catRes = await ApiClient.get('/photographers/categories');
      if (catRes.statusCode == 200) {
        final data = jsonDecode(catRes.body);
        if (data['success'] == true && data['data'] is List) {
          final List<String> names = List<String>.from(data['data']);
          if (!names.contains('All')) names.insert(0, 'All');
          if (mounted) setState(() => _categories = names);
        }
      }
    } catch (e) {
      debugPrint("Error fetching dynamic filter options: $e");
    } finally {
      if (mounted) setState(() => _isLoadingOptions = false);
    }
  }

  void _reset() {
    setState(() {
      _selectedCity = 'All';
      _minRating = 1.0;
      _priceRange = const RangeValues(5000, 200000);
      _selectedCategory = 'All';
      _selectedDate = null;
    });
  }

  String _fmtPKR(double v) =>
      'Rs. ${v.round().toString().replaceAllMapped(RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'), (m) => '${m[1]},')}';

  void _openCitySearchSheet(BuildContext context) {
    String searchQuery = '';
    final searchCtrl = TextEditingController();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF141418),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            final filteredCities = _cities.where((c) {
              if (searchQuery.trim().isEmpty) return true;
              return c.toLowerCase().contains(searchQuery.trim().toLowerCase());
            }).toList();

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
                        'Search City',
                        style: GoogleFonts.outfit(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close, color: Color(0xFFA0A0AB)),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  // City Search Input Field
                  Container(
                    height: 48,
                    decoration: BoxDecoration(
                      color: const Color(0xFF1C1C24),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFF2D2D38)),
                    ),
                    child: TextField(
                      controller: searchCtrl,
                      autofocus: true,
                      style: GoogleFonts.outfit(color: Colors.white, fontSize: 14),
                      decoration: InputDecoration(
                        hintText: 'Type to search city...',
                        hintStyle: GoogleFonts.outfit(color: const Color(0xFF636366), fontSize: 13),
                        prefixIcon: const Icon(Icons.search, color: Color(0xFF3478F6), size: 20),
                        suffixIcon: searchCtrl.text.isNotEmpty
                            ? IconButton(
                                icon: const Icon(Icons.clear, color: Color(0xFFA0A0AB), size: 18),
                                onPressed: () {
                                  searchCtrl.clear();
                                  setModalState(() => searchQuery = '');
                                },
                              )
                            : null,
                        border: InputBorder.none,
                        contentPadding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                      onChanged: (val) {
                        setModalState(() => searchQuery = val);
                      },
                    ),
                  ),
                  const SizedBox(height: 16),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 280),
                    child: filteredCities.isEmpty
                        ? Padding(
                            padding: const EdgeInsets.symmetric(vertical: 20),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  'No matching city found',
                                  style: GoogleFonts.outfit(color: const Color(0xFFA0A0AB)),
                                ),
                                const SizedBox(height: 10),
                                ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: const Color(0xFF3478F6),
                                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                  ),
                                  onPressed: () {
                                    final customCity = searchCtrl.text.trim();
                                    if (customCity.isNotEmpty) {
                                      setState(() {
                                        if (!_cities.contains(customCity)) _cities.add(customCity);
                                        _selectedCity = customCity;
                                      });
                                      Navigator.pop(ctx);
                                    }
                                  },
                                  icon: const Icon(Icons.add_location_alt_outlined, size: 18),
                                  label: Text('Use "${searchCtrl.text.trim()}"', style: GoogleFonts.outfit(fontWeight: FontWeight.bold)),
                                ),
                              ],
                            ),
                          )
                        : ListView.separated(
                            shrinkWrap: true,
                            itemCount: filteredCities.length,
                            separatorBuilder: (_, __) => const Divider(color: Color(0xFF22222A), height: 1),
                            itemBuilder: (ctx, idx) {
                              final city = filteredCities[idx];
                              final isSelected = city == _selectedCity;
                              return ListTile(
                                dense: true,
                                title: Text(
                                  city,
                                  style: GoogleFonts.outfit(
                                    color: isSelected ? const Color(0xFF3478F6) : Colors.white,
                                    fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                                    fontSize: 15,
                                  ),
                                ),
                                leading: Icon(
                                  city == 'All' ? Icons.public : Icons.location_on_outlined,
                                  color: isSelected ? const Color(0xFF3478F6) : const Color(0xFFA0A0AB),
                                  size: 20,
                                ),
                                trailing: isSelected
                                    ? const Icon(Icons.check_circle_rounded, color: Color(0xFF3478F6), size: 20)
                                    : null,
                                onTap: () {
                                  setState(() => _selectedCity = city);
                                  Navigator.pop(ctx);
                                },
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

  @override
  Widget build(BuildContext context) {
    return BackdropFilter(
      filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
      child: Container(
        decoration: BoxDecoration(
          color: const Color(0xFF141418).withValues(alpha: 0.95),
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
          border: Border.all(color: const Color(0xFF2D2D36), width: 0.8),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.5),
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
              // Top Drag Handle Indicator (HCI)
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

              // Header Row
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      GestureDetector(
                        onTap: () => Navigator.pop(context),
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

              // Searchable City Card (Dynamic API + Search Filter)
              Text(
                'CITY',
                style: GoogleFonts.outfit(
                  fontSize: 12,
                  color: const Color(0xFFA0A0AB),
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.8,
                ),
              ),
              const SizedBox(height: 8),
              InkWell(
                onTap: () => _openCitySearchSheet(context),
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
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
                          const Icon(Icons.location_on_rounded,
                              color: Color(0xFF3478F6), size: 20),
                          const SizedBox(width: 12),
                          Text(
                            _selectedCity,
                            style: GoogleFonts.outfit(
                              color: Colors.white,
                              fontSize: 15,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                      Row(
                        children: [
                          if (_isLoadingOptions)
                            const Padding(
                              padding: EdgeInsets.only(right: 6),
                              child: SizedBox(
                                width: 12,
                                height: 12,
                                child: CircularProgressIndicator(strokeWidth: 1.5, color: Color(0xFF3478F6)),
                              ),
                            )
                          else
                            Text(
                              'Search / Change',
                              style: GoogleFonts.outfit(
                                color: const Color(0xFF3478F6),
                                fontSize: 12,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          const SizedBox(width: 4),
                          const Icon(Icons.search_rounded,
                              color: Color(0xFF3478F6), size: 18),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 24),

              // Minimum Rating Interactive Selector (HCI)
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'MINIMUM RATING',
                    style: GoogleFonts.outfit(
                      fontSize: 12,
                      color: const Color(0xFFA0A0AB),
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.8,
                    ),
                  ),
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

              // Price Range Slider
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'PRICE RANGE (PKR)',
                    style: GoogleFonts.outfit(
                      fontSize: 12,
                      color: const Color(0xFFA0A0AB),
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.8,
                    ),
                  ),
                  Text(
                    '${_fmtPKR(_priceRange.start)} – ${_fmtPKR(_priceRange.end)}',
                    style: GoogleFonts.outfit(
                      color: Colors.white,
                      fontSize: 13,
                      fontWeight: FontWeight.bold,
                    ),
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
                  values: _priceRange,
                  min: 5000,
                  max: 200000,
                  divisions: 39,
                  onChanged: (values) => setState(() => _priceRange = values),
                ),
              ),
              const SizedBox(height: 24),

              // Specialization Categories (Pill Chips)
              Text(
                'SPECIALIZATION',
                style: GoogleFonts.outfit(
                  fontSize: 12,
                  color: const Color(0xFFA0A0AB),
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.8,
                ),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: _categories.map((cat) {
                  final isSelected = cat == _selectedCategory;
                  return GestureDetector(
                    onTap: () => setState(() => _selectedCategory = cat),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 18, vertical: 10),
                      decoration: BoxDecoration(
                        gradient: isSelected
                            ? const LinearGradient(
                                colors: [Color(0xFF3478F6), Color(0xFF8B5CF6)],
                                begin: Alignment.topLeft,
                                end: Alignment.bottomRight,
                              )
                            : null,
                        color: isSelected ? null : const Color(0xFF1C1C24),
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(
                          color: isSelected
                              ? const Color(0xFF8B5CF6)
                              : const Color(0xFF2D2D38),
                          width: isSelected ? 1.2 : 0.8,
                        ),
                        boxShadow: isSelected
                            ? [
                                BoxShadow(
                                  color: const Color(0xFF3478F6).withValues(alpha: 0.35),
                                  blurRadius: 12,
                                  offset: const Offset(0, 4),
                                )
                              ]
                            : null,
                      ),
                      child: Text(
                        cat,
                        style: GoogleFonts.outfit(
                          fontSize: 13,
                          fontWeight:
                              isSelected ? FontWeight.bold : FontWeight.w500,
                          color: isSelected
                              ? Colors.white
                              : const Color(0xFFA0A0AB),
                        ),
                      ),
                    ),
                  );
                }).toList(),
              ),
              const SizedBox(height: 24),

              // Availability Date Picker Card
              Text(
                'AVAILABILITY DATE',
                style: GoogleFonts.outfit(
                  fontSize: 12,
                  color: const Color(0xFFA0A0AB),
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.8,
                ),
              ),
              const SizedBox(height: 8),
              InkWell(
                onTap: () async {
                  final picked = await showDatePicker(
                    context: context,
                    initialDate: _selectedDate ?? DateTime.now(),
                    firstDate: DateTime.now(),
                    lastDate: DateTime.now().add(const Duration(days: 365)),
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
                  if (picked != null) setState(() => _selectedDate = picked);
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
                            _selectedDate == null
                                ? 'Select date'
                                : '${_selectedDate!.day}/${_selectedDate!.month}/${_selectedDate!.year}',
                            style: GoogleFonts.outfit(
                              fontSize: 14,
                              fontWeight: _selectedDate == null
                                  ? FontWeight.w400
                                  : FontWeight.w600,
                              color: _selectedDate == null
                                  ? const Color(0xFFA0A0AB)
                                  : Colors.white,
                            ),
                          ),
                        ],
                      ),
                      if (_selectedDate != null)
                        GestureDetector(
                          onTap: () => setState(() => _selectedDate = null),
                          child: const Icon(Icons.close_rounded,
                              size: 18, color: Color(0xFFA0A0AB)),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 32),

              // Elevated Apply Filters Gradient CTA (HCI & Aesthetics)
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
                    final Map<String, dynamic> payload = {};
                    if (_selectedCity != 'All') payload['city'] = _selectedCity;
                    if (_selectedCategory != 'All') payload['category'] = _selectedCategory;
                    if (_minRating > 1.0) payload['minRating'] = _minRating;
                    if (_priceRange.start > 5000) payload['minPrice'] = _priceRange.start;
                    if (_priceRange.end < 200000) payload['maxPrice'] = _priceRange.end;
                    if (_selectedDate != null) payload['date'] = _selectedDate;
                    widget.onApply(payload);
                    Navigator.pop(context);
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.transparent,
                    shadowColor: Colors.transparent,
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(18)),
                  ),
                  child: Text(
                    'Apply Filters',
                    style: GoogleFonts.outfit(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                      letterSpacing: 0.3,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }
}
