import 'dart:async';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import '../services/album_service.dart';

/// Photographer view: upload, auto-sort, review, and send a booking's photos.
class AlbumDeliveryScreen extends StatefulWidget {
  final String bookingId;
  const AlbumDeliveryScreen({super.key, required this.bookingId});

  @override
  State<AlbumDeliveryScreen> createState() => _AlbumDeliveryScreenState();
}

class _AlbumDeliveryScreenState extends State<AlbumDeliveryScreen> {
  final ImagePicker _picker = ImagePicker();
  Map<String, dynamic>? _album;
  Map<String, List<Map<String, dynamic>>> _groups = groupAlbumPhotos(const []);
  bool _isLoading = true;
  String? _error;
  bool _isSaving = false;
  bool _isSending = false;
  int? _uploadDone;
  int? _uploadTotal;
  Timer? _pollTimer;

  Map<String, dynamic> get _delivery =>
      Map<String, dynamic>.from((_album?['delivery'] as Map?) ?? const {});
  Map<String, dynamic> get _sorting =>
      Map<String, dynamic>.from((_delivery['sorting'] as Map?) ?? const {});
  bool get _sortRunning => _delivery['sortRunning'] == true;
  bool get _sortPaused => !_sortRunning && _sorting['status'] == 'paused';
  DateTime? get _resumeAt => DateTime.tryParse(_sorting['resumeAt']?.toString() ?? '')?.toLocal();
  bool get _isDraft => _album == null || _album!['status'] == 'draft';
  int get _total => _groups.values.fold(0, (n, g) => n + g.length);
  int get _unsorted => _groups['unsorted']!.length;
  bool get _busy => _isSaving || _isSending || _uploadTotal != null || _sortRunning;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _load({bool quiet = false}) async {
    if (!quiet) setState(() => _isLoading = true);
    try {
      final album = await AlbumService.getAlbum(widget.bookingId);
      if (!mounted) return;
      setState(() {
        _album = album;
        _groups = groupAlbumPhotos((album?['photos'] as List?) ?? const []);
        _error = null;
        _isLoading = false;
      });
      _syncPolling();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _isLoading = false;
      });
    }
  }

  Duration? _pollInterval;

  /// Poll quickly while sorting, slowly while paused (to notice the automatic resume).
  void _syncPolling() {
    final interval = !_isDraft
        ? null
        : _sortRunning
            ? const Duration(seconds: 2)
            : _sortPaused
                ? const Duration(seconds: 60)
                : null;
    if (interval == _pollInterval) return;
    _pollTimer?.cancel();
    _pollTimer = interval == null ? null : Timer.periodic(interval, (_) => _load(quiet: true));
    _pollInterval = interval;
  }

  String _pausedText() {
    final at = _resumeAt;
    String when = 'shortly';
    if (at != null) {
      final time = TimeOfDay.fromDateTime(at).format(context);
      final now = DateTime.now();
      final days = DateTime(at.year, at.month, at.day).difference(DateTime(now.year, now.month, now.day)).inDays;
      when = days <= 0 ? 'at $time' : days == 1 ? 'tomorrow at $time' : 'on ${at.day}/${at.month} at $time';
    }
    return 'Auto-sort is paused because our sorting service reached its usage limit. It will continue on its own $when. '
        'Photos already sorted are kept, and you can sort the rest by hand meanwhile.';
  }

  void _toast(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _pickAndUpload() async {
    final images = await _picker.pickMultiImage(imageQuality: 90);
    if (images.isEmpty) return;
    for (final img in images) {
      if (await img.length() > 10 * 1024 * 1024) {
        _toast('${img.name} exceeds the 10MB limit.');
        return;
      }
    }
    setState(() {
      _uploadDone = 0;
      _uploadTotal = images.length;
    });
    try {
      await AlbumService.uploadPhotos(
        widget.bookingId,
        images,
        onProgress: (done, total) {
          if (mounted) setState(() => _uploadDone = done);
        },
      );
      _toast('Uploaded ${images.length} photo(s).');
    } catch (e) {
      _toast(e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) {
        setState(() {
          _uploadDone = null;
          _uploadTotal = null;
        });
      }
      await _load(quiet: true);
    }
  }

  Future<void> _startSort() async {
    try {
      await AlbumService.startSort(widget.bookingId);
    } catch (e) {
      _toast(e.toString().replaceFirst('Exception: ', ''));
    }
    await _load(quiet: true);
  }

  /// Apply a local change, then persist the full order so it survives a refresh.
  Future<void> _applyChange(void Function() change) async {
    final previous = {for (final e in _groups.entries) e.key: List<Map<String, dynamic>>.from(e.value)};
    setState(() {
      change();
      _isSaving = true;
    });
    try {
      await AlbumService.saveOrder(widget.bookingId, flattenAlbumGroups(_groups));
    } catch (e) {
      if (mounted) setState(() => _groups = previous);
      _toast(e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  void _move(Map<String, dynamic> photo, String toCategory) {
    _applyChange(() {
      _groups[photo['category']]!.remove(photo);
      photo['category'] = toCategory;
      _groups[toCategory]!.add(photo);
    });
  }

  void _shift(String category, int index, int delta) {
    final group = _groups[category]!;
    final target = index + delta;
    if (target < 0 || target >= group.length) return;
    _applyChange(() {
      final photo = group.removeAt(index);
      group.insert(target, photo);
    });
  }

  Future<void> _send() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Send to client?'),
        content: Text('The client will see all $_total photos in this order. You cannot edit the album after sending.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Send')),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _isSending = true);
    try {
      await AlbumService.sendToClient(widget.bookingId);
      _toast('Photos sent to the client.');
    } catch (e) {
      _toast(e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isSending = false);
      await _load(quiet: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        title: Text('Deliver Photos', style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
      ),
      body: _buildBody(),
      bottomNavigationBar: _isLoading || _error != null || !_isDraft
          ? null
          : DeliveryActionBar(
              total: _total,
              unsorted: _unsorted,
              busy: _busy,
              sortRunning: _sortRunning,
              sortPaused: _sortPaused,
              onAddPhotos: _busy ? null : _pickAndUpload,
              onSort: _startSort,
              onSend: _send,
            ),
    );
  }

  Widget _buildBody() {
    if (_isLoading) {
      return const Center(child: CircularProgressIndicator(color: AppColors.primaryBlue));
    }
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!, style: GoogleFonts.outfit(color: AppColors.textMuted)),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: _load, child: const Text('Retry')),
          ],
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: () => _load(quiet: true),
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (!_isDraft) _banner('Sent to the client. They see the photos in the order below.', AppColors.success),
          if (_uploadTotal != null) _progress('Uploading $_uploadDone/$_uploadTotal photos…', _uploadDone! / _uploadTotal!),
          if (_sortRunning)
            _progress(
              'Sorting photos ${_sorting['processed'] ?? 0}/${_sorting['total'] ?? 0}…',
              (_sorting['total'] ?? 0) == 0 ? null : (_sorting['processed'] ?? 0) / _sorting['total'],
            ),
          if (_sortPaused && _isDraft)
            _banner(_pausedText(), AppColors.primaryBlue, icon: Icons.schedule)
          else if (!_sortRunning && _sorting['error'] != null)
            _banner(_sorting['error'].toString(), AppColors.warning),
          if (_total == 0)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 48),
              child: Text(
                'No photos yet. Add at least $kMinDeliveryPhotos photos, then sort them before sending.',
                textAlign: TextAlign.center,
                style: GoogleFonts.outfit(color: AppColors.textMuted),
              ),
            ),
          for (final category in kAlbumCategories)
            if (_groups[category]!.isNotEmpty) ..._buildGroup(category),
        ],
      ),
    );
  }

  Widget _banner(String text, Color color, {IconData icon = Icons.info_outline}) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: color.withValues(alpha: 0.6)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: color, size: 18),
            const SizedBox(width: 8),
            Expanded(child: Text(text, style: GoogleFonts.outfit(color: Colors.white))),
          ],
        ),
      );

  Widget _progress(String label, double? value) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: GoogleFonts.outfit(color: Colors.white)),
            const SizedBox(height: 6),
            LinearProgressIndicator(value: value, color: AppColors.primaryBlue, backgroundColor: AppColors.surface2),
          ],
        ),
      );

  List<Widget> _buildGroup(String category) {
    final photos = _groups[category]!;
    final isUnsorted = category == 'unsorted';
    final editable = _isDraft && !_busy;
    return [
      Padding(
        padding: const EdgeInsets.only(top: 12, bottom: 8),
        child: Row(
          children: [
            if (isUnsorted) const Icon(Icons.flag_outlined, color: AppColors.warning, size: 18),
            if (isUnsorted) const SizedBox(width: 6),
            Text(
              '${kAlbumCategoryLabels[category]} (${photos.length})',
              style: GoogleFonts.outfit(
                color: isUnsorted ? AppColors.warning : Colors.white,
                fontSize: 16,
                fontWeight: FontWeight.bold,
              ),
            ),
          ],
        ),
      ),
      if (isUnsorted && _isDraft)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text(
            _sortPaused
                ? 'Waiting for auto-sort. You can also move them into a category yourself.'
                : 'Needs your review: move each photo into a category before sending.',
            style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 12),
          ),
        ),
      for (var i = 0; i < photos.length; i++)
        Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: AppColors.surface1,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: isUnsorted ? AppColors.warning.withValues(alpha: 0.6) : AppColors.border),
          ),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.network(
                  ApiClient.mediaUrl((photos[i]['thumbnailUrl'] ?? photos[i]['url'])?.toString()),
                  width: 56,
                  height: 56,
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(
                    width: 56,
                    height: 56,
                    color: AppColors.surface2,
                    child: const Icon(Icons.broken_image_outlined, color: AppColors.textMuted),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      (photos[i]['title'] ?? 'Photo').toString(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.outfit(color: Colors.white, fontSize: 13),
                    ),
                    if (isUnsorted)
                      Text(
                        photos[i]['classification']?['reason'] != null
                            ? (kUnsortedReasonLabels[photos[i]['classification']['reason']] ?? 'Needs review')
                            : 'Waiting to sort',
                        style: GoogleFonts.outfit(color: AppColors.warning, fontSize: 11),
                      ),
                  ],
                ),
              ),
              if (_isDraft) ...[
                IconButton(
                  tooltip: 'Move up',
                  icon: const Icon(Icons.arrow_upward, size: 18),
                  color: Colors.white,
                  onPressed: editable && i > 0 ? () => _shift(category, i, -1) : null,
                ),
                IconButton(
                  tooltip: 'Move down',
                  icon: const Icon(Icons.arrow_downward, size: 18),
                  color: Colors.white,
                  onPressed: editable && i < photos.length - 1 ? () => _shift(category, i, 1) : null,
                ),
                PopupMenuButton<String>(
                  tooltip: 'Move to category',
                  enabled: editable,
                  icon: const Icon(Icons.drive_file_move_outline, color: Colors.white, size: 20),
                  onSelected: (to) => _move(photos[i], to),
                  itemBuilder: (_) => [
                    for (final c in kAlbumCategories)
                      if (c != category) PopupMenuItem(value: c, child: Text('Move to ${kAlbumCategoryLabels[c]}')),
                  ],
                ),
              ],
            ],
          ),
        ),
    ];
  }
}

/// Counter + Add / Sort / Send controls with the delivery gating rules.
class DeliveryActionBar extends StatelessWidget {
  final int total;
  final int unsorted;
  final bool busy;
  final bool sortRunning;
  final bool sortPaused;
  final VoidCallback? onAddPhotos;
  final VoidCallback onSort;
  final VoidCallback onSend;

  const DeliveryActionBar({
    super.key,
    required this.total,
    required this.unsorted,
    required this.busy,
    required this.sortRunning,
    this.sortPaused = false,
    required this.onAddPhotos,
    required this.onSort,
    required this.onSend,
  });

  @override
  Widget build(BuildContext context) {
    final enough = total >= kMinDeliveryPhotos;
    final blocker = albumSendBlocker(total: total, unsorted: unsorted, busy: busy);
    return SafeArea(
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        decoration: const BoxDecoration(
          color: AppColors.surface1,
          border: Border(top: BorderSide(color: AppColors.border)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                if (enough) const Icon(Icons.check_circle, color: AppColors.success, size: 18),
                if (enough) const SizedBox(width: 4),
                Text(
                  enough ? '$total photos' : '$total/$kMinDeliveryPhotos min',
                  key: const Key('photoCounter'),
                  style: GoogleFonts.outfit(
                    color: enough ? AppColors.success : AppColors.warning,
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    blocker ?? 'Ready to send.',
                    key: const Key('sendBlocker'),
                    style: GoogleFonts.outfit(color: AppColors.textSecondary, fontSize: 12),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(foregroundColor: Colors.white),
                    onPressed: onAddPhotos,
                    icon: const Icon(Icons.add_photo_alternate_outlined, size: 18),
                    label: const Text('Add'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    key: const Key('sortButton'),
                    style: OutlinedButton.styleFrom(foregroundColor: Colors.white),
                    onPressed: enough && !busy ? onSort : null,
                    icon: const Icon(Icons.auto_awesome_outlined, size: 18),
                    label: Text(sortRunning ? 'Sorting…' : sortPaused ? 'Sort now' : 'Sort'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  flex: 2,
                  child: ElevatedButton(
                    key: const Key('sendButton'),
                    style: ElevatedButton.styleFrom(backgroundColor: AppColors.primaryBlue, foregroundColor: Colors.white),
                    onPressed: blocker == null ? onSend : null,
                    child: const Text('Send to client'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
