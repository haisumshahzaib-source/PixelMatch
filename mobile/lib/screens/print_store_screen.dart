import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'package:image_picker/image_picker.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'dart:convert';
import '../core/network/api_client.dart';
import '../providers/auth_provider.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Print Store (FR-8 / UC-8)
// • End users browse published prints and open a print's details.
// • Photographers (in photographer mode) also get a Manage tab: create,
//   edit, publish / unpublish and remove their prints.
// Prices are stored in minor units (paisa); Rs = price / 100.
// ─────────────────────────────────────────────────────────────────────────────

String _rs(dynamic minor) =>
    minor is num ? 'Rs. ${(minor / 100).toStringAsFixed(minor % 100 == 0 ? 0 : 2)}' : 'Rs. —';

String _errorFrom(http.Response res, String fallback) {
  try {
    final body = jsonDecode(res.body);
    return (body['message'] ?? fallback).toString();
  } catch (_) {
    return fallback;
  }
}

void _toast(BuildContext context, String msg, {bool error = false}) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(
    content: Text(msg),
    backgroundColor: error ? Colors.red.shade700 : Colors.green.shade700,
    behavior: SnackBarBehavior.floating,
  ));
}

class PrintStoreScreen extends StatefulWidget {
  const PrintStoreScreen({super.key});

  @override
  State<PrintStoreScreen> createState() => _PrintStoreScreenState();
}

class _PrintStoreScreenState extends State<PrintStoreScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<dynamic> _publicPrints = [];
  List<dynamic> _myPrints = [];
  bool _isLoading = true;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    // Rebuild so the "+" button follows the selected tab
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) setState(() {});
    });
    _fetchPrints();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  bool get _canManage =>
      Provider.of<AuthProvider>(context, listen: false).isPhotographerMode;

  Future<void> _fetchPrints() async {
    setState(() {
      _isLoading = _publicPrints.isEmpty && _myPrints.isEmpty;
      _loadError = null;
    });
    try {
      final browseRes = await ApiClient.get('/print-store/browse');
      if (browseRes.statusCode != 200) {
        throw Exception(_errorFrom(browseRes, 'Could not load the print store'));
      }
      final publicPrints = (jsonDecode(browseRes.body)['data'] as List?) ?? [];

      List<dynamic> myPrints = [];
      if (mounted && _canManage) {
        final mineRes = await ApiClient.get('/print-store/mine');
        if (mineRes.statusCode == 200) {
          myPrints = (jsonDecode(mineRes.body)['data'] as List?) ?? [];
        }
      }
      if (!mounted) return;
      setState(() {
        _publicPrints = publicPrints;
        _myPrints = myPrints;
      });
    } catch (e) {
      debugPrint('Error fetching prints: $e');
      if (mounted) setState(() => _loadError = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _openEditor({Map<String, dynamic>? existing}) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _PrintEditorSheet(existing: existing),
    );
    if (changed == true) _fetchPrints();
  }

  // ── Manage actions ─────────────────────────────────────────────────────────
  Future<void> _setPublished(Map<String, dynamic> item, bool publish) async {
    final res = await ApiClient.patch(
        '/print-store/${item['_id']}/${publish ? 'publish' : 'unpublish'}', {});
    if (!mounted) return;
    if (res.statusCode == 200) {
      _toast(context, publish ? 'Published — clients can see it now' : 'Hidden from the store');
      _fetchPrints();
    } else {
      _toast(context, _errorFrom(res, 'Could not update the print'), error: true);
    }
  }

  Future<void> _remove(Map<String, dynamic> item) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.grey.shade900,
        title: const Text('Remove print?', style: TextStyle(color: Colors.white)),
        content: Text('"${item['title']}" will be removed from your store.',
            style: const TextStyle(color: Colors.white70)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Remove', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );
    if (ok != true) return;
    final res = await ApiClient.delete('/print-store/${item['_id']}');
    if (!mounted) return;
    if (res.statusCode == 200) {
      _toast(context, 'Print removed');
      _fetchPrints();
    } else {
      _toast(context, _errorFrom(res, 'Could not remove the print'), error: true);
    }
  }

  void _openManageActions(Map<String, dynamic> item) {
    final published = item['status'] == 'PUBLISHED';
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.grey.shade900,
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(item['title'] ?? 'Untitled',
                  style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.w600)),
              subtitle: Text('${_rs(item['price'])} · ${item['status'] ?? 'DRAFT'}',
                  style: const TextStyle(color: Colors.white60)),
            ),
            const Divider(color: Colors.white12, height: 1),
            ListTile(
              leading: const Icon(Icons.edit_outlined, color: Colors.white),
              title: const Text('Edit', style: TextStyle(color: Colors.white)),
              onTap: () {
                Navigator.pop(ctx);
                _openEditor(existing: Map<String, dynamic>.from(item));
              },
            ),
            ListTile(
              leading: Icon(published ? Icons.visibility_off_outlined : Icons.public,
                  color: Colors.white),
              title: Text(published ? 'Unpublish (hide from store)' : 'Publish',
                  style: const TextStyle(color: Colors.white)),
              onTap: () {
                Navigator.pop(ctx);
                _setPublished(item, !published);
              },
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline, color: Colors.redAccent),
              title: const Text('Remove', style: TextStyle(color: Colors.redAccent)),
              onTap: () {
                Navigator.pop(ctx);
                _remove(item);
              },
            ),
          ],
        ),
      ),
    );
  }

  // ── Client-side print details ─────────────────────────────────────────────
  void _openDetails(Map<String, dynamic> item) {
    final photographer = item['photographer'] as Map?;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.grey.shade900,
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.75,
        maxChildSize: 0.95,
        builder: (ctx, scroll) => ListView(
          controller: scroll,
          padding: const EdgeInsets.all(20),
          children: [
            if (item['previewImage'] != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: InteractiveViewer(
                child: Image.network(
                  ApiClient.mediaUrl(item['previewImage']?.toString()),
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(
                    color: Colors.grey.shade800,
                    alignment: Alignment.center,
                    child: const Icon(Icons.broken_image_outlined, color: Colors.white54, size: 42),
                  ),
                ),
                ),
              ),
            const SizedBox(height: 16),
            Text(item['title'] ?? 'Untitled',
                style: GoogleFonts.outfit(
                    color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
            const SizedBox(height: 6),
            Text(_rs(item['price']),
                style: GoogleFonts.outfit(
                    color: Colors.greenAccent, fontSize: 18, fontWeight: FontWeight.w600)),
            if (photographer != null) ...[
              const SizedBox(height: 14),
              Row(children: [
                CircleAvatar(
                  radius: 16,
                  backgroundColor: Colors.grey.shade800,
                  backgroundImage: photographer['avatar'] != null
                      ? NetworkImage(ApiClient.mediaUrl(photographer['avatar']?.toString()))
                      : null,
                  child: photographer['avatar'] == null
                      ? const Icon(Icons.person, size: 16, color: Colors.white54)
                      : null,
                ),
                const SizedBox(width: 10),
                Text('by ${photographer['name'] ?? 'Photographer'}',
                    style: const TextStyle(color: Colors.white70)),
              ]),
            ],
            if ((item['description'] ?? '').toString().isNotEmpty) ...[
              const SizedBox(height: 16),
              Text(item['description'],
                  style: const TextStyle(color: Colors.white70, height: 1.5)),
            ],
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              height: 48,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF7C3AED),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                onPressed: () {
                  Navigator.pop(ctx);
                  _openOrderInquiryDialog(item);
                },
                icon: const Icon(Icons.shopping_bag_outlined, color: Colors.white, size: 20),
                label: Text(
                  'Order Print (${_rs(item['price'])})',
                  style: GoogleFonts.outfit(
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                    fontSize: 15,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _openOrderInquiryDialog(Map<String, dynamic> item) {
    final addressCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final notesCtrl = TextEditingController();
    int quantity = 1;
    bool isSubmitting = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.grey.shade900,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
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
              Text(
                'Order Print Inquiry (FR-8)',
                style: GoogleFonts.outfit(
                  color: Colors.white,
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Item: "${item['title'] ?? 'Art Print'}" • Price: ${_rs(item['price'])} each',
                style: const TextStyle(color: Colors.white60, fontSize: 13),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: addressCtrl,
                style: const TextStyle(color: Colors.white),
                decoration: InputDecoration(
                  labelText: 'Delivery / Shipping Address *',
                  labelStyle: const TextStyle(color: Colors.white60),
                  filled: true,
                  fillColor: Colors.grey.shade800,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: phoneCtrl,
                keyboardType: TextInputType.phone,
                style: const TextStyle(color: Colors.white),
                decoration: InputDecoration(
                  labelText: 'Contact Phone Number *',
                  labelStyle: const TextStyle(color: Colors.white60),
                  filled: true,
                  fillColor: Colors.grey.shade800,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: notesCtrl,
                style: const TextStyle(color: Colors.white),
                decoration: InputDecoration(
                  labelText: 'Order Notes / Framing Preferences',
                  labelStyle: const TextStyle(color: Colors.white60),
                  filled: true,
                  fillColor: Colors.grey.shade800,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                ),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF7C3AED),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: isSubmitting
                      ? null
                      : () async {
                          if (addressCtrl.text.trim().isEmpty || phoneCtrl.text.trim().isEmpty) {
                            _toast(context, 'Address and phone are required.', error: true);
                            return;
                          }
                          setSheetState(() => isSubmitting = true);
                          try {
                            final res = await ApiClient.post('/print-store/${item['_id']}/order', {
                              'shippingAddress': addressCtrl.text.trim(),
                              'contactPhone': phoneCtrl.text.trim(),
                              'notes': notesCtrl.text.trim(),
                              'quantity': quantity,
                            });
                            final body = jsonDecode(res.body);
                            if (!mounted || !ctx.mounted) return;
                            Navigator.pop(ctx);
                            if (res.statusCode == 201 && body['success'] == true) {
                              _toast(context, 'Print order inquiry sent to photographer!');
                            } else {
                              _toast(context, body['message'] ?? 'Failed to submit order.', error: true);
                            }
                          } catch (e) {
                            if (mounted) _toast(context, 'Error: $e', error: true);
                          }
                        },
                  child: isSubmitting
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : Text('Submit Order Inquiry', style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final canManage = Provider.of<AuthProvider>(context).isPhotographerMode;

    return Scaffold(
      backgroundColor: Colors.black, // Premium dark theme
      appBar: AppBar(
        backgroundColor: Colors.black,
        elevation: 0,
        title: Semantics(
          header: true,
          child: Text(
            'Print Store',
            style: GoogleFonts.outfit(
              fontSize: 24,
              fontWeight: FontWeight.w600,
              color: Colors.white,
            ),
          ),
        ),
        bottom: canManage
            ? TabBar(
                controller: _tabController,
                indicatorColor: Colors.white,
                labelColor: Colors.white,
                unselectedLabelColor: Colors.grey,
                tabs: const [Tab(text: 'Browse'), Tab(text: 'Manage')],
              )
            : null,
      ),
      floatingActionButton: canManage && _tabController.index == 1
          ? Semantics(
              button: true,
              label: 'Upload New Print',
              child: FloatingActionButton(
                onPressed: () => _openEditor(),
                backgroundColor: Colors.white,
                foregroundColor: Colors.black,
                child: const Icon(Icons.add, size: 28),
              ),
            )
          : null,
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Colors.white))
          : _loadError != null && _publicPrints.isEmpty
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.wifi_off, color: Colors.grey.shade600, size: 64),
                      const SizedBox(height: 16),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 32),
                        child: Text(_loadError!,
                            textAlign: TextAlign.center,
                            style: const TextStyle(color: Colors.white, fontSize: 16)),
                      ),
                      TextButton(onPressed: _fetchPrints, child: const Text('Retry')),
                    ],
                  ),
                )
              : canManage
                  ? TabBarView(
                      controller: _tabController,
                      children: [
                        _buildGridTab(_publicPrints, false),
                        _buildGridTab(_myPrints, true),
                      ],
                    )
                  : _buildGridTab(_publicPrints, false),
    );
  }

  Widget _buildGridTab(List<dynamic> items, bool isManageView) {
    return RefreshIndicator(
      onRefresh: _fetchPrints,
      child: items.isEmpty
          ? ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              children: [
                const SizedBox(height: 160),
                Icon(isManageView ? Icons.add_photo_alternate_outlined : Icons.photo_library_outlined,
                    color: Colors.grey.shade700, size: 56),
                const SizedBox(height: 12),
                Text(
                  isManageView
                      ? 'No prints yet.\nTap + to add your first landscape print.'
                      : 'No prints available yet.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.grey.shade500, fontSize: 16, height: 1.4),
                ),
              ],
            )
          : GridView.builder(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(top: 2, bottom: 88),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 3,
                crossAxisSpacing: 2,
                mainAxisSpacing: 2,
              ),
              itemCount: items.length,
              itemBuilder: (context, index) {
                final item = Map<String, dynamic>.from(items[index] as Map);
                final title = item['title'] ?? 'Untitled';
                final status = item['status'] ?? 'DRAFT';

                return Semantics(
                  label: 'Print: $title, Price ${_rs(item['price'])}, Status: $status',
                  button: true,
                  child: GestureDetector(
                    onTap: () => isManageView ? _openManageActions(item) : _openDetails(item),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        Container(
                          color: Colors.grey.shade900,
                          child: item['previewImage'] != null
                              ? Image.network(
                                  ApiClient.mediaUrl(item['previewImage']?.toString()),
                                  fit: BoxFit.cover,
                                  loadingBuilder: (context, child, progress) => progress == null
                                      ? child
                                      : const Center(child: CircularProgressIndicator(strokeWidth: 2)),
                                  errorBuilder: (_, __, ___) =>
                                      Icon(Icons.broken_image_outlined, color: Colors.grey.shade500, size: 32),
                                )
                              : Icon(Icons.image, color: Colors.grey.shade800),
                        ),
                        // Price strip
                        Positioned(
                          left: 0,
                          right: 0,
                          bottom: 0,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                            color: Colors.black54,
                            child: Text(
                              _rs(item['price']),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                  color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
                            ),
                          ),
                        ),
                        if (isManageView)
                          Positioned(
                            top: 4,
                            right: 4,
                            child: _StatusChip(status: status),
                          ),
                      ],
                    ),
                  ),
                );
              },
            ),
    );
  }
}

class _StatusChip extends StatelessWidget {
  final String status;
  const _StatusChip({required this.status});

  @override
  Widget build(BuildContext context) {
    Color bg = Colors.grey;
    if (status == 'PUBLISHED') bg = Colors.green;
    if (status == 'DRAFT') bg = Colors.orange;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
      child: Text(status, style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Create / edit sheet. Pops `true` when something was saved.
// FR-8 rule: image, title, description and price are required to publish.
// ─────────────────────────────────────────────────────────────────────────────
class _PrintEditorSheet extends StatefulWidget {
  final Map<String, dynamic>? existing;
  const _PrintEditorSheet({this.existing});

  @override
  State<_PrintEditorSheet> createState() => _PrintEditorSheetState();
}

class _PrintEditorSheetState extends State<_PrintEditorSheet> {
  late final TextEditingController _titleController;
  late final TextEditingController _descriptionController;
  late final TextEditingController _priceController;
  bool _hasUnsavedChanges = false;
  bool _isUploading = false;
  XFile? _imageFile;
  Uint8List? _imageBytes;

  bool get _isEdit => widget.existing != null;
  String? get _existingImage => widget.existing?['previewImage'] as String?;

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    _titleController = TextEditingController(text: e?['title'] ?? '');
    _descriptionController = TextEditingController(text: e?['description'] ?? '');
    final price = e?['price'];
    _priceController = TextEditingController(
        text: price is num ? (price / 100).toStringAsFixed(price % 100 == 0 ? 0 : 2) : '');
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descriptionController.dispose();
    _priceController.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(source: ImageSource.gallery, imageQuality: 85);
    if (file == null) return;
    final ext = file.name.split('.').last.toLowerCase();
    if (!['jpg', 'jpeg', 'png', 'webp'].contains(ext)) {
      if (mounted) _toast(context, 'Invalid image format. Use JPG, PNG or WebP.', error: true);
      return;
    }
    final bytes = await file.readAsBytes();
    if (bytes.length > 10 * 1024 * 1024) {
      if (mounted) _toast(context, 'Image is too large (max 10 MB).', error: true);
      return;
    }
    setState(() {
      _imageFile = file;
      _imageBytes = bytes;
      _hasUnsavedChanges = true;
    });
  }

  Future<bool> _onWillPop() async {
    if (!_hasUnsavedChanges) return true;
    final res = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.grey.shade900,
        title: const Text('Discard changes?', style: TextStyle(color: Colors.white)),
        content: const Text('You have unsaved changes. Are you sure you want to close?', style: TextStyle(color: Colors.white70)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Discard', style: TextStyle(color: Colors.red))),
        ],
      ),
    );
    return res ?? false;
  }

  void _markChanged() => setState(() => _hasUnsavedChanges = true);

  double? get _price => double.tryParse(_priceController.text.trim());
  bool get _hasImage => _imageBytes != null || _existingImage != null;
  bool get _titleOk => _titleController.text.trim().isNotEmpty;
  bool get _descriptionOk => _descriptionController.text.trim().isNotEmpty;
  bool get _priceOk => _price != null && _price! >= 5;

  // Multipart POST (create) or PUT (edit) with an image
  Future<http.Response> _sendMultipart(String method, String endpoint, Map<String, String> fields) async {
    final request = http.MultipartRequest(method, Uri.parse('${ApiClient.baseUrl}$endpoint'));
    final token = await ApiClient.getToken();
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    request.fields.addAll(fields);
    if (_imageBytes != null && _imageFile != null) {
      final ext = _imageFile!.name.split('.').last.toLowerCase();
      final subtype = ext == 'png' ? 'png' : ext == 'webp' ? 'webp' : 'jpeg';
      request.files.add(http.MultipartFile.fromBytes(
        'image',
        _imageBytes!,
        filename: _imageFile!.name,
        contentType: MediaType('image', subtype),
      ));
    }
    final streamed = await request.send().timeout(const Duration(seconds: 60));
    return http.Response.fromStream(streamed);
  }

  Future<void> _submit() async {
    final missing = <String>[
      if (!_hasImage) 'an image',
      if (!_titleOk) 'a title',
      if (!_descriptionOk) 'a description',
      if (!_priceOk) 'a price of at least Rs. 5',
    ];
    if (missing.isNotEmpty) {
      _toast(context, 'Please add ${missing.join(', ')}.', error: true);
      return;
    }

    setState(() => _isUploading = true);
    try {
      final fields = {
        'title': _titleController.text.trim(),
        'description': _descriptionController.text.trim(),
        'price': (_price! * 100).round().toString(), // minor units
      };

      String? printId = widget.existing?['_id']?.toString();
      if (_isEdit) {
        final res = _imageBytes != null
            ? await _sendMultipart('PUT', '/print-store/$printId', fields)
            : await ApiClient.put('/print-store/$printId', fields);
        if (res.statusCode != 200) throw Exception(_errorFrom(res, 'Could not save changes'));
      } else {
        final res = await _sendMultipart('POST', '/print-store', fields);
        if (res.statusCode != 201) throw Exception(_errorFrom(res, 'Upload failed'));
        printId = (jsonDecode(res.body)['data']?['_id'])?.toString();
      }

      // New prints (and drafts being edited) are published so clients see them (UC-8 step 6)
      String message = _isEdit ? 'Changes saved' : 'Print published';
      if (printId != null && widget.existing?['status'] != 'PUBLISHED') {
        final pub = await ApiClient.patch('/print-store/$printId/publish', {});
        message = pub.statusCode == 200
            ? 'Print published — clients can see it now'
            : 'Saved as draft: ${_errorFrom(pub, 'could not publish')}';
      }

      _hasUnsavedChanges = false;
      if (!mounted) return;
      // Show the result on the store screen, which stays mounted after the sheet closes
      final messenger = ScaffoldMessenger.of(context);
      final isDraft = message.startsWith('Saved as draft');
      Navigator.pop(context, true);
      messenger.showSnackBar(SnackBar(
        content: Text(message),
        backgroundColor: isDraft ? Colors.red.shade700 : Colors.green.shade700,
        behavior: SnackBarBehavior.floating,
      ));
    } catch (e) {
      if (mounted) _toast(context, e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _isUploading = false);
    }
  }

  InputDecoration _field(String label) => InputDecoration(
        labelText: label,
        labelStyle: const TextStyle(color: Colors.grey),
      );

  @override
  Widget build(BuildContext context) {
    // 48dp minimum touch targets applied implicitly via TextFields and Buttons
    return PopScope(
      canPop: !_hasUnsavedChanges,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final shouldPop = await _onWillPop();
        if (shouldPop && context.mounted) {
          Navigator.pop(context);
        }
      },
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Container(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.92),
          decoration: BoxDecoration(
            color: Colors.grey.shade900,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(_isEdit ? 'Edit Print' : 'Upload Print',
                    style: GoogleFonts.outfit(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold)),
                const SizedBox(height: 16),

                // Checklist for Publish Requirements (FR-8 business rule)
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: Colors.grey.shade800, borderRadius: BorderRadius.circular(8)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Requirements for Publishing:', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                      _ChecklistItem(isDone: _hasImage, text: 'Image selected'),
                      _ChecklistItem(isDone: _titleOk, text: 'Title entered'),
                      _ChecklistItem(isDone: _descriptionOk, text: 'Description entered'),
                      _ChecklistItem(isDone: _priceOk, text: 'Price set (Min Rs. 5)'),
                    ],
                  ),
                ),
                const SizedBox(height: 16),

                GestureDetector(
                  onTap: _isUploading ? null : _pickImage,
                  child: Container(
                    height: 160,
                    width: double.infinity,
                    decoration: BoxDecoration(
                      color: Colors.grey.shade800,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: _imageBytes != null
                          ? Image.memory(_imageBytes!, fit: BoxFit.cover, width: double.infinity)
                          : _existingImage != null
                              ? Stack(fit: StackFit.expand, children: [
                                  Image.network(
                                    ApiClient.mediaUrl(_existingImage),
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) => Container(
                                      color: Colors.grey.shade800,
                                      alignment: Alignment.center,
                                      child: const Icon(Icons.broken_image_outlined, color: Colors.white54, size: 42),
                                    ),
                                  ),
                                  Container(
                                    alignment: Alignment.bottomCenter,
                                    padding: const EdgeInsets.all(8),
                                    child: const Text('Tap to change image',
                                        style: TextStyle(color: Colors.white, shadows: [Shadow(blurRadius: 4)])),
                                  ),
                                ])
                              : Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(Icons.add_photo_alternate_outlined, color: Colors.grey.shade500, size: 32),
                                    const SizedBox(height: 8),
                                    Text('Tap to select an image (JPG, PNG, WebP)',
                                        style: TextStyle(color: Colors.grey.shade500)),
                                  ],
                                ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                TextField(
                  controller: _titleController,
                  onChanged: (_) => _markChanged(),
                  maxLength: 120,
                  style: const TextStyle(color: Colors.white),
                  decoration: _field('Title'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _descriptionController,
                  onChanged: (_) => _markChanged(),
                  maxLines: 3,
                  maxLength: 1000,
                  style: const TextStyle(color: Colors.white),
                  decoration: _field('Description'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _priceController,
                  onChanged: (_) => _markChanged(),
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  style: const TextStyle(color: Colors.white),
                  decoration: _field('Price (Rs.)'),
                ),
                const SizedBox(height: 24),

                if (_isUploading)
                  LinearProgressIndicator(color: Colors.blue, backgroundColor: Colors.grey.shade800),

                const SizedBox(height: 16),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    minimumSize: const Size(double.infinity, 48), // 48dp touch target
                    backgroundColor: Colors.white,
                    foregroundColor: Colors.black,
                  ),
                  onPressed: _isUploading ? null : _submit,
                  child: _isUploading
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black))
                      : Text(_isEdit ? 'Save changes' : 'Publish'),
                )
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ChecklistItem extends StatelessWidget {
  final bool isDone;
  final String text;
  const _ChecklistItem({required this.isDone, required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Icon(isDone ? Icons.check_circle : Icons.radio_button_unchecked, color: isDone ? Colors.green : Colors.grey, size: 16),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: TextStyle(color: isDone ? Colors.white : Colors.grey.shade400, fontSize: 14))),
        ],
      ),
    );
  }
}
