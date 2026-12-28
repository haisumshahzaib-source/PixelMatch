import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import '../core/network/api_client.dart';

class _S {
  static const bg = Color(0xFF0D0D11);
  static const card = Color(0xFF16161E);
  static const text = Color(0xFFF3F4F6);
  static const sub = Color(0xFF9CA3AF);
  static const primary = Color(0xFF7C3AED);
}

class CreatePostScreen extends StatefulWidget {
  const CreatePostScreen({super.key});

  @override
  State<CreatePostScreen> createState() => _CreatePostScreenState();
}

class _CreatePostScreenState extends State<CreatePostScreen> {
  XFile? _imageFile;
  Uint8List? _imageBytes;
  final _captionCtrl = TextEditingController();
  String _category = 'Photography';
  String _location = '';
  bool _isPublishing = false;

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(source: ImageSource.gallery, imageQuality: 85);
    if (file != null) {
      final bytes = await file.readAsBytes();
      setState(() {
        _imageFile = file;
        _imageBytes = bytes;
      });
    }
  }

  Future<void> _publishPost() async {
    if (_isPublishing) return;

    if (_imageFile == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('Please select an image from your gallery first.'),
          backgroundColor: Colors.orange.shade800,
          action: SnackBarAction(
            label: 'Pick Image',
            textColor: Colors.white,
            onPressed: _pickImage,
          ),
        ),
      );
      return;
    }

    setState(() => _isPublishing = true);

    try {
      final bytes = await _imageFile!.readAsBytes();
      
      final fields = <String, String>{
        'caption': _captionCtrl.text.trim(),
      };
      if (_category.isNotEmpty) fields['category'] = _category;
      if (_location.isNotEmpty) fields['location'] = _location;

      var filename = _imageFile!.name;
      if (!filename.contains('.')) {
        filename = '$filename.jpg';
      }

      final res = await ApiClient.multipartPostBytes(
        '/posts',
        fileField: 'image',
        fileBytes: bytes,
        fileName: filename,
        fields: fields,
      );

      final Map<String, dynamic> body = jsonDecode(res.body) is Map
          ? (jsonDecode(res.body) as Map<String, dynamic>)
          : {};

      if (res.statusCode == 201 || res.statusCode == 200) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Post published successfully to feed!'),
            backgroundColor: Colors.green,
            duration: Duration(seconds: 2),
          ),
        );
        Navigator.pop(context, true); // Return true to notify parent screen to refresh feed
      } else {
        final errorMsg = body['message'] ?? 'Failed to publish post (Code ${res.statusCode})';
        throw Exception(errorMsg);
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Failed to publish post: $e'),
          backgroundColor: Colors.red.shade700,
          duration: const Duration(seconds: 4),
        ),
      );
    } finally {
      if (mounted) setState(() => _isPublishing = false);
    }
  }

  @override
  void dispose() {
    _captionCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _S.bg,
      appBar: AppBar(
        backgroundColor: _S.bg,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: _S.text, size: 20),
          onPressed: () => Navigator.pop(context),
        ),
        title: Text(
          'Create Post',
          style: GoogleFonts.outfit(fontSize: 18, fontWeight: FontWeight.bold, color: _S.text),
        ),
        centerTitle: true,
        actions: [
          _isPublishing
              ? const Padding(
                  padding: EdgeInsets.all(16.0),
                  child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.blueAccent, strokeWidth: 2)),
                )
              : TextButton(
                  onPressed: _publishPost,
                  child: Text(
                    'Post',
                    style: GoogleFonts.outfit(color: Colors.blueAccent, fontWeight: FontWeight.bold, fontSize: 16),
                  ),
                ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            GestureDetector(
              onTap: _pickImage,
              child: Container(
                width: double.infinity,
                height: 250,
                decoration: BoxDecoration(
                  color: _S.card,
                  borderRadius: BorderRadius.circular(16),
                  image: _imageBytes != null
                      ? DecorationImage(
                          image: MemoryImage(_imageBytes!),
                          fit: BoxFit.cover,
                        )
                      : null,
                ),
                child: _imageFile == null
                    ? const Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.add_photo_alternate_outlined, color: _S.sub, size: 50),
                          SizedBox(height: 10),
                          Text('Tap to select a photo', style: TextStyle(color: _S.sub)),
                        ],
                      )
                    : Stack(
                        children: [
                          Container(
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(16),
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [Colors.transparent, Colors.black.withValues(alpha: 0.5)],
                              ),
                            ),
                          ),
                          const Positioned(
                            bottom: 12, right: 12,
                            child: Icon(Icons.edit_outlined, color: Colors.white, size: 28),
                          )
                        ],
                      ),
              ),
            ),
            const SizedBox(height: 20),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: _S.card,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TextField(
                    controller: _captionCtrl,
                    maxLines: 4,
                    maxLength: 220,
                    style: GoogleFonts.outfit(color: _S.text, fontSize: 15),
                    decoration: InputDecoration(
                      hintText: 'Write a caption...',
                      hintStyle: GoogleFonts.outfit(color: _S.sub),
                      border: InputBorder.none,
                      counterStyle: GoogleFonts.outfit(color: _S.sub, fontSize: 12),
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),
            Text('Category', style: GoogleFonts.outfit(color: _S.sub, fontSize: 13, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            GestureDetector(
              onTap: _showCategoryPicker,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                decoration: BoxDecoration(
                  color: _S.card,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: _S.card),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(_category, style: GoogleFonts.outfit(color: _S.text, fontSize: 15)),
                    const Icon(Icons.chevron_right, color: _S.sub, size: 20),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),
            Text('Location', style: GoogleFonts.outfit(color: _S.sub, fontSize: 13, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            GestureDetector(
              onTap: _showLocationPicker,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                decoration: BoxDecoration(
                  color: _S.card,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: _S.card),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        _location.isEmpty ? 'Add location' : _location,
                        style: GoogleFonts.outfit(color: _location.isEmpty ? _S.sub : _S.text, fontSize: 15),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const Icon(Icons.chevron_right, color: _S.sub, size: 20),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 32),
            SizedBox(
              width: double.infinity,
              height: 52,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: _S.primary,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  elevation: 0,
                ),
                onPressed: _isPublishing ? null : _publishPost,
                child: _isPublishing
                    ? const SizedBox(
                        width: 24,
                        height: 24,
                        child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5),
                      )
                    : Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const Icon(Icons.send_rounded, color: Colors.white, size: 18),
                          const SizedBox(width: 8),
                          Text(
                            'Post to Feed',
                            style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white),
                          ),
                        ],
                      ),
              ),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  void _showCategoryPicker() {
    final categories = [
      'Photography',
      'Landscape Photography',
      'Wedding Photography',
      'Portrait Photography',
      'Commercial Photography',
      'Event Photography',
      'Real Estate Photography',
      'Fashion Photography',
      'Sports Photography',
    ];
    showModalBottomSheet(
      context: context,
      backgroundColor: _S.card,
      isScrollControlled: true, // Allow it to be taller if needed
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) => SafeArea(
        child: DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.6,
          maxChildSize: 0.9,
          builder: (_, controller) => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.all(16.0),
                child: Text('Select Category', style: GoogleFonts.outfit(color: _S.text, fontSize: 16, fontWeight: FontWeight.bold)),
              ),
              Expanded(
                child: ListView(
                  controller: controller,
                  children: categories.map((cat) => ListTile(
                    title: Text(cat, style: GoogleFonts.outfit(color: _S.text, fontSize: 15)),
                    trailing: _category == cat ? const Icon(Icons.check, color: _S.primary) : null,
                    onTap: () {
                      setState(() => _category = cat);
                      Navigator.pop(ctx);
                    },
                  )).toList(),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _showLocationPicker() async {
    final result = await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => const _LocationSearchScreen()),
    );
    if (result != null && result is String && mounted) {
      setState(() => _location = result);
    }
  }
}

class _LocationSearchScreen extends StatefulWidget {
  const _LocationSearchScreen();
  @override
  State<_LocationSearchScreen> createState() => _LocationSearchScreenState();
}

class _LocationSearchScreenState extends State<_LocationSearchScreen> {
  final _searchCtrl = TextEditingController();
  List<dynamic> _results = [];
  bool _isSearching = false;

  Future<void> _searchLocation(String query) async {
    if (query.isEmpty) {
      setState(() => _results = []);
      return;
    }
    setState(() => _isSearching = true);
    try {
      final res = await ApiClient.get('/locations/search?q=$query');
      if (res.statusCode == 200) {
        if (mounted) {
          setState(() {
            _results = jsonDecode(res.body);
          });
        }
      }
    } catch (e) {
      debugPrint('Location search error: $e');
    } finally {
      if (mounted) setState(() => _isSearching = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _S.bg,
      appBar: AppBar(
        backgroundColor: _S.bg,
        elevation: 0,
        leading: IconButton(icon: const Icon(Icons.arrow_back_ios_new, color: _S.text, size: 20), onPressed: () => Navigator.pop(context)),
        title: TextField(
          controller: _searchCtrl,
          style: GoogleFonts.outfit(color: _S.text, fontSize: 16),
          decoration: InputDecoration(
            hintText: 'Search for a place or city...',
            hintStyle: GoogleFonts.outfit(color: _S.sub),
            border: InputBorder.none,
          ),
          onChanged: _searchLocation,
          autofocus: true,
        ),
      ),
      body: _isSearching
          ? const Center(child: CircularProgressIndicator(color: _S.primary))
          : _results.isEmpty && _searchCtrl.text.isNotEmpty
              ? Center(child: Text('No places found', style: GoogleFonts.outfit(color: _S.sub)))
              : ListView.builder(
                  itemCount: _results.length,
                  itemBuilder: (ctx, i) {
                    final item = _results[i];
                    final displayName = item['display_name'] ?? '';
                    final parts = displayName.split(',');
                    final mainText = parts.first;
                    final subText = parts.skip(1).join(',').trim();

                    return ListTile(
                      leading: const Icon(Icons.location_on_outlined, color: _S.sub),
                      title: Text(mainText, style: GoogleFonts.outfit(color: _S.text, fontSize: 15)),
                      subtitle: subText.isNotEmpty ? Text(subText, style: GoogleFonts.outfit(color: _S.sub, fontSize: 13), maxLines: 1, overflow: TextOverflow.ellipsis) : null,
                      onTap: () {
                        // We can construct a shorter location name
                        String finalName = mainText;
                        if (parts.length > 1) {
                          finalName += ', ${parts.last.trim()}'; // e.g. "Centaurus Mall, Pakistan"
                        }
                        Navigator.pop(context, finalName);
                      },
                    );
                  },
                ),
    );
  }
}
