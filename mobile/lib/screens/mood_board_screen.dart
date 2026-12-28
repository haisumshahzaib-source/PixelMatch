import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../services/mood_board_service.dart';
import '../core/network/api_client.dart';

class MoodBoardScreen extends StatefulWidget {
  final String bookingId;
  final bool isClient;
  final bool isContractor;

  const MoodBoardScreen({
    super.key,
    required this.bookingId,
    required this.isClient,
    required this.isContractor,
  });

  @override
  State<MoodBoardScreen> createState() => _MoodBoardScreenState();
}

class _MoodBoardScreenState extends State<MoodBoardScreen> {
  bool _isLoading = true;
  bool _hasError = false;
  String? _errorMessage;
  Map<String, dynamic>? _board;
  final ImagePicker _picker = ImagePicker();
  bool _analyzing = false;
  bool _autoAnalyzeTried = false;

  // The server says who we are on this booking; fall back to what the caller passed
  String? get _role => _board?['viewerRole']?.toString();
  bool get _isClient => _role != null ? _role == 'client' : widget.isClient;
  bool get _isContractor => _role != null ? _role == 'contractor' : widget.isContractor;
  List<Map<String, dynamic>> get _freelancers =>
      ((_board?['assignedFreelancers'] as List?) ?? const [])
          .map((f) => Map<String, dynamic>.from(f as Map))
          .toList();

  @override
  void initState() {
    super.initState();
    _loadBoard();
  }

  Future<void> _loadBoard() async {
    setState(() {
      _isLoading = true;
      _hasError = false;
    });
    try {
      final board = await MoodBoardService.getBoard(widget.bookingId);
      if (!mounted) return;
      setState(() {
        _board = board;
        _isLoading = false;
      });
      // Photos uploaded while the AI service was down have no analysis yet:
      // analyse them once, quietly, when the board opens.
      if (!_autoAnalyzeTried && _pendingImageIds.isNotEmpty) {
        _autoAnalyzeTried = true;
        _analyzePending(silent: true);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _hasError = true;
        _errorMessage = e.toString().replaceFirst('Exception: ', '');
        _isLoading = false;
      });
    }
  }

  Future<void> _pickAndUploadImages() async {
    try {
      final List<XFile> images = await _picker.pickMultiImage(
        imageQuality: 80,
      );
      if (images.isEmpty) return; // User canceled picker

      if (images.length > 30) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Cannot upload more than 30 images at once')),
        );
        return;
      }

      // Check sizes (approx 10MB limit)
      for (var img in images) {
        final length = await img.length();
        if (length > 10 * 1024 * 1024) {
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('${img.name} exceeds 10MB limit.')),
          );
          return;
        }
      }

      setState(() => _isLoading = true);

      final result = await MoodBoardService.uploadImages(widget.bookingId, images);
      await _loadBoard(); // keeps viewerRole / freelancer info in sync

      final errors = (result['errors'] as List?) ?? const [];
      final saved = (result['savedImages'] as List?)?.length ?? 0;
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(errors.isEmpty
            ? 'Uploaded $saved image${saved == 1 ? '' : 's'}'
            : '$saved uploaded, ${errors.length} failed: '
              '${(errors.first as Map)['filename']} — ${(errors.first as Map)['error']}'),
      ));
    } catch (e) {
      if (!mounted) return;
      setState(() => _isLoading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Upload failed: ${e.toString().replaceFirst('Exception: ', '')}')),
      );
    }
  }

  Future<void> _deleteImage(String imageId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text("Delete Image"),
        content: const Text("Are you sure you want to remove this image?"),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text("Cancel")),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text("Delete", style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );

    if (confirm == true) {
      try {
        setState(() => _isLoading = true);
        await MoodBoardService.deleteImage(widget.bookingId, imageId);
        await _loadBoard();
      } catch (e) {
        setState(() => _isLoading = false);
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Delete failed: $e')),
        );
      }
    }
  }

  // Contractor picks which assigned freelancers can see the board (FR-6)
  Future<void> _openShareSheet() async {
    final freelancers = _freelancers;
    if (freelancers.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('No freelancers are assigned to this booking yet. Invite and assign freelancers first.'),
      ));
      return;
    }

    final selected = {
      for (final f in freelancers)
        if (f['shared'] == true) f['_id'].toString(),
    };

    final save = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Padding(
                padding: EdgeInsets.fromLTRB(20, 0, 20, 4),
                child: Text('Share with freelancers',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              ),
              const Padding(
                padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
                child: Text('Only the freelancers you tick can see this mood board.'),
              ),
              for (final f in freelancers)
                CheckboxListTile(
                  value: selected.contains(f['_id'].toString()),
                  onChanged: (v) => setSheet(() => v == true
                      ? selected.add(f['_id'].toString())
                      : selected.remove(f['_id'].toString())),
                  secondary: CircleAvatar(
                    backgroundImage: f['avatar'] != null ? NetworkImage(f['avatar']) : null,
                    child: f['avatar'] == null ? Text((f['name'] ?? '?').toString()[0]) : null,
                  ),
                  title: Text(f['name']?.toString() ?? 'Freelancer'),
                ),
              Padding(
                padding: const EdgeInsets.all(16),
                child: FilledButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  child: const Text('Save'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (save != true || !mounted) return;

    final messenger = ScaffoldMessenger.of(context);
    try {
      await MoodBoardService.shareBoard(widget.bookingId, selected.toList());
      await _loadBoard();
      messenger.showSnackBar(SnackBar(
        content: Text(selected.isEmpty
            ? 'Mood board is no longer shared with freelancers'
            : 'Mood board shared with ${selected.length} freelancer${selected.length == 1 ? '' : 's'}'),
      ));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Share failed: ${e.toString().replaceFirst('Exception: ', '')}')));
    }
  }

  // ── AI style analysis ─────────────────────────────────────────────────────
  List<Map<String, dynamic>> get _images =>
      ((_board?['images'] as List?) ?? const []).whereType<Map>().map((m) => m.cast<String, dynamic>()).toList();

  static bool _isAnalyzed(Map<String, dynamic> img) =>
      (img['aiAnalysis'] is Map) && (img['aiAnalysis'] as Map)['status'] == 'done';

  static List<String> _tagsOf(Map<String, dynamic> img) =>
      _isAnalyzed(img) ? ((img['aiAnalysis']['tags'] as List?) ?? const []).map((t) => t.toString()).toList() : const [];

  /// Short label for a photo: the AI's scene type, or its strongest tag.
  static String? _labelOf(Map<String, dynamic> img) {
    if (!_isAnalyzed(img)) return null;
    final scene = img['aiAnalysis']['sceneType']?.toString();
    if (scene != null && scene.isNotEmpty && scene != 'General') return scene;
    final tags = _tagsOf(img);
    return tags.isEmpty ? null : tags.first;
  }

  List<String> get _pendingImageIds =>
      _images.where((img) => !_isAnalyzed(img)).map((img) => (img['_id'] ?? '').toString()).where((id) => id.isNotEmpty).toList();

  /// Most common style tags across the analysed photos (weighted by the AI's score).
  List<String> get _topTags {
    final weights = <String, double>{};
    for (final img in _images.where(_isAnalyzed)) {
      final scores = (img['aiAnalysis']['tagScores'] as Map?) ?? const {};
      for (final tag in _tagsOf(img)) {
        weights[tag] = (weights[tag] ?? 0) + ((scores[tag] as num?)?.toDouble() ?? 0.5);
      }
    }
    final sorted = weights.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
    return sorted.take(6).map((e) => e.key).toList();
  }

  /// Board palette: the strongest dominant colours across the analysed photos.
  List<Color> get _palette {
    final weights = <String, double>{};
    for (final img in _images.where(_isAnalyzed)) {
      for (final c in ((img['aiAnalysis']['dominantColors'] as List?) ?? const [])) {
        if (c is! Map || c['hex'] is! String) continue;
        final hex = (c['hex'] as String).toUpperCase();
        weights[hex] = (weights[hex] ?? 0) + ((c['ratio'] as num?)?.toDouble() ?? 0);
      }
    }
    final sorted = weights.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
    final colors = <Color>[];
    for (final e in sorted) {
      final value = int.tryParse(e.key.replaceFirst('#', ''), radix: 16);
      if (value != null) colors.add(Color(0xFF000000 | value));
      if (colors.length == 7) break;
    }
    return colors;
  }

  Future<void> _analyzePending({bool silent = false}) async {
    final ids = _pendingImageIds.take(30).toList();
    if (ids.isEmpty || _analyzing) return;
    setState(() => _analyzing = true);
    var failed = 0;
    for (final id in ids) {
      try {
        final analysis = await MoodBoardService.analyzeImage(widget.bookingId, id);
        if (!mounted) return;
        final img = ((_board?['images'] as List?) ?? const []).whereType<Map>()
            .firstWhere((m) => m['_id']?.toString() == id, orElse: () => {});
        if (img.isNotEmpty) setState(() => img['aiAnalysis'] = analysis);
        if (analysis['status'] != 'done') {
          failed++;
          break; // AI service unavailable: don't keep trying every photo
        }
      } catch (_) {
        failed++;
        break;
      }
    }
    if (!mounted) return;
    setState(() => _analyzing = false);
    if (failed > 0 && !silent) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('AI style analysis is not available right now. Please try again in a minute.'),
      ));
    }
  }

  Widget _buildStyleSummary() {
    final scheme = Theme.of(context).colorScheme;
    final analyzed = _images.where(_isAnalyzed).length;
    final pending = _pendingImageIds.length;
    final tags = _topTags;
    final palette = _palette;
    return Card(
      margin: const EdgeInsets.fromLTRB(8, 8, 8, 0),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Icon(Icons.auto_awesome, size: 18, color: scheme.primary),
              const SizedBox(width: 8),
              const Expanded(
                child: Text('AI style summary', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              ),
              if (analyzed > 0)
                Text('$analyzed photo${analyzed == 1 ? '' : 's'}',
                    style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
            ]),
            const SizedBox(height: 10),
            if (tags.isEmpty && analyzed > 0)
              Text('No clear style detected yet. Add a few more inspiration photos.',
                  style: TextStyle(color: scheme.onSurfaceVariant)),
            if (tags.isNotEmpty)
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final t in tags)
                    Chip(
                      label: Text(t, style: const TextStyle(fontSize: 12)),
                      visualDensity: VisualDensity.compact,
                      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                ],
              ),
            if (palette.isNotEmpty) ...[
              const SizedBox(height: 10),
              Semantics(
                label: 'Colour palette of the board',
                child: Row(children: [
                  for (final c in palette)
                    Container(
                      width: 26,
                      height: 26,
                      margin: const EdgeInsets.only(right: 6),
                      decoration: BoxDecoration(
                        color: c,
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white24),
                      ),
                    ),
                ]),
              ),
            ],
            if (pending > 0) ...[
              const SizedBox(height: 6),
              Row(children: [
                Expanded(
                  child: Text(
                    _analyzing
                        ? 'Analysing $pending photo${pending == 1 ? '' : 's'}…'
                        : '$pending photo${pending == 1 ? '' : 's'} not analysed yet',
                    style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
                  ),
                ),
                _analyzing
                    ? const SizedBox(
                        width: 44, height: 44,
                        child: Center(child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))))
                    : TextButton(onPressed: () => _analyzePending(), child: const Text('Analyse now')),
              ]),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.dashboard_customize, size: 64, color: Colors.grey[400]),
          const SizedBox(height: 16),
          const Text("No images yet", style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          const Text("Upload your first inspiration"),
          if (_isClient) ...[
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: _pickAndUploadImages,
              icon: const Icon(Icons.upload),
              label: const Text("Upload Images"),
            )
          ]
        ],
      ),
    );
  }

  /// Read the access token once for this screen; every photo request reuses it
  /// instead of hitting secure storage again on each rebuild.
  late final Future<String?> _tokenFuture = ApiClient.getToken();

  void _openFullScreen(String url) {
    // Decode at about twice the screen width (enough to zoom) instead of the
    // photo's full size, so large photos can't exhaust the phone's memory.
    final media = MediaQuery.of(context);
    final decodeWidth = (media.size.width * media.devicePixelRatio * 2).round().clamp(600, 2048);
    Navigator.push(context, MaterialPageRoute(
      builder: (_) => Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(backgroundColor: Colors.black, iconTheme: const IconThemeData(color: Colors.white)),
        body: SizedBox.expand(
          child: InteractiveViewer(
            panEnabled: true,
            boundaryMargin: const EdgeInsets.all(20),
            minScale: 0.5,
            maxScale: 4,
            child: Center(
              child: _buildNetworkImage(url, fit: BoxFit.contain, decodeWidth: decodeWidth, onDark: true),
            ),
          ),
        ),
      ),
    ));
  }

  Widget _buildNetworkImage(String url, {BoxFit fit = BoxFit.cover, int? decodeWidth, bool onDark = false}) {
    final muted = onDark ? Colors.white60 : Colors.grey;
    return FutureBuilder<String?>(
      future: _tokenFuture,
      builder: (ctx, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        final token = snapshot.data;
        if (token == null || token.isEmpty) {
          return Center(child: Text('Sign in again to see this photo', style: TextStyle(color: muted)));
        }
        return Image.network(
          url,
          headers: {'Authorization': 'Bearer $token'},
          fit: fit,
          cacheWidth: decodeWidth,
          loadingBuilder: (context, child, progress) =>
              progress == null ? child : const Center(child: CircularProgressIndicator()),
          errorBuilder: (context, error, stackTrace) => Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.broken_image, color: muted),
                Text('Failed to load', style: TextStyle(color: muted)),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text("Mood Board"),
        actions: [
          if (_isContractor)
            IconButton(
              icon: const Icon(Icons.share),
              tooltip: "Share with Freelancers",
              onPressed: _board == null ? null : _openShareSheet,
            ),
        ],
      ),
      floatingActionButton: _isClient
          ? FloatingActionButton(
              onPressed: _pickAndUploadImages,
              tooltip: "Upload Images",
              child: const Icon(Icons.add_photo_alternate),
            )
          : null,
      body: _isLoading && _board == null
          ? const Center(child: CircularProgressIndicator())
          : _hasError
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 24),
                        child: Text(
                          _errorMessage ?? "Failed to load mood board",
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: Colors.red),
                        ),
                      ),
                      const SizedBox(height: 16),
                      ElevatedButton(onPressed: _loadBoard, child: const Text("Retry"))
                    ],
                  ),
                )
              : _board == null || (_board!['images'] as List).isEmpty
                  ? _buildEmptyState()
                  : CustomScrollView(
                      slivers: [
                      SliverToBoxAdapter(child: _buildStyleSummary()),
                      SliverPadding(
                      padding: const EdgeInsets.all(8),
                      sliver: SliverGrid.builder(
                      gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                        maxCrossAxisExtent: 150,
                        crossAxisSpacing: 8,
                        mainAxisSpacing: 8,
                        childAspectRatio: 1,
                      ),
                      itemCount: (_board!['images'] as List).length,
                      itemBuilder: (context, index) {
                        final img = _board!['images'][index];
                        final imgId = img['_id'] ?? '';
                        final streamUrl = '${ApiClient.baseUrl}/moodboards/${widget.bookingId}/images/$imgId/stream';

                        return GestureDetector(
                          onTap: () => _openFullScreen(streamUrl),
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                // Grid tiles are at most 150 px wide: decode at that size.
                                child: _buildNetworkImage(
                                  streamUrl,
                                  decodeWidth: (150 * MediaQuery.of(context).devicePixelRatio).round(),
                                ),
                              ),
                              if (_labelOf(Map<String, dynamic>.from(img as Map)) != null)
                                Positioned(
                                  left: 4,
                                  bottom: 4,
                                  right: 4,
                                  child: Align(
                                    alignment: Alignment.bottomLeft,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: Colors.black54,
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: Text(
                                        _labelOf(Map<String, dynamic>.from(img))!,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(color: Colors.white, fontSize: 11),
                                      ),
                                    ),
                                  ),
                                ),
                              if (_isClient)
                                Positioned(
                                  top: 4,
                                  right: 4,
                                  child: CircleAvatar(
                                    backgroundColor: Colors.black54,
                                    radius: 14,
                                    child: IconButton(
                                      padding: EdgeInsets.zero,
                                      icon: const Icon(Icons.close, size: 16, color: Colors.white),
                                      onPressed: () => _deleteImage(img['_id']),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        );
                      },
                      ),
                      ),
                      // keep the last row clear of the upload button
                      const SliverToBoxAdapter(child: SizedBox(height: 88)),
                      ],
                    ),
    );
  }
}
