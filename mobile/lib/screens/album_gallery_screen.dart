import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import '../services/album_service.dart';

/// Client view of a delivered album, in the photographer's final order.
class AlbumGalleryScreen extends StatefulWidget {
  final String bookingId;
  const AlbumGalleryScreen({super.key, required this.bookingId});

  @override
  State<AlbumGalleryScreen> createState() => _AlbumGalleryScreenState();
}

class _AlbumGalleryScreenState extends State<AlbumGalleryScreen> {
  List<Map<String, dynamic>>? _photos;
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final album = await AlbumService.getAlbum(widget.bookingId);
      if (!mounted) return;
      setState(() {
        _photos = album == null ? null : flattenAlbumGroups(groupAlbumPhotos((album['photos'] as List?) ?? const []));
        _error = null;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        title: Text('Your Photos', style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
      ),
      body: _buildBody(),
    );
  }

  Widget _buildBody() {
    if (_isLoading) {
      return const Center(child: CircularProgressIndicator(color: AppColors.primaryBlue));
    }
    if (_error != null || _photos == null || _photos!.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _error ?? "Your photographer hasn't delivered the photos yet.",
                textAlign: TextAlign.center,
                style: GoogleFonts.outfit(color: AppColors.textMuted),
              ),
              const SizedBox(height: 12),
              OutlinedButton(onPressed: _load, child: const Text('Refresh')),
            ],
          ),
        ),
      );
    }
    return GridView.builder(
      padding: const EdgeInsets.all(12),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 3, mainAxisSpacing: 6, crossAxisSpacing: 6),
      itemCount: _photos!.length,
      itemBuilder: (_, i) => ClipRRect(
        borderRadius: BorderRadius.circular(8),
        child: Image.network(
          ApiClient.mediaUrl(_photos![i]['url']?.toString()),
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => Container(
            color: AppColors.surface2,
            child: const Icon(Icons.broken_image_outlined, color: AppColors.textMuted),
          ),
        ),
      ),
    );
  }
}
