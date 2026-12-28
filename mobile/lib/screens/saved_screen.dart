import 'dart:async';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/network/api_client.dart';
import '../core/utils/display_format.dart';
import '../services/saved_service.dart';
import '../shared/widgets/load_error_view.dart';
import 'photographer_profile_screen.dart';
import 'post_detail_screen.dart';

class _C {
  static const bg = Color(0xFF0D0D11);
  static const card = Color(0xFF16161E);
  static const border = Color(0xFF262636);
  static const accent = Color(0xFF7C3AED);
  static const text = Color(0xFFF3F4F6);
  static const sub = Color(0xFF9CA3AF);
}

/// Profile > Saved: the photographers and posts the user bookmarked.
/// Tap the bookmark on any photographer card or post to add it here; tap
/// it again (here or anywhere) to remove it.
class SavedScreen extends StatefulWidget {
  final int initialTab; // 0 = Photographers, 1 = Posts
  const SavedScreen({super.key, this.initialTab = 0});

  @override
  State<SavedScreen> createState() => _SavedScreenState();
}

class _SavedScreenState extends State<SavedScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this, initialIndex: widget.initialTab);
  List<Map<String, dynamic>> _photographers = [];
  List<Map<String, dynamic>> _posts = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final data = await SavedService.instance.fetchAll();
      if (!mounted) return;
      setState(() {
        _photographers = ((data['photographers'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e)).toList();
        _posts = ((data['posts'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e)).toList();
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (!silent) _error = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _remove(SavedKind kind, Map<String, dynamic> item) async {
    final id = item['_id'].toString();
    final list = kind == SavedKind.photographer ? _photographers : _posts;
    final index = list.indexWhere((e) => e['_id'].toString() == id);
    if (index < 0) return;
    setState(() => list.removeAt(index));
    final messenger = ScaffoldMessenger.of(context);
    try {
      await SavedService.instance.setSaved(kind, id, false);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(SnackBar(
        content: Text(kind == SavedKind.photographer ? 'Photographer removed from Saved' : 'Post removed from Saved'),
        behavior: SnackBarBehavior.floating,
        action: SnackBarAction(
          label: 'Undo',
          onPressed: () async {
            try {
              await SavedService.instance.setSaved(kind, id, true);
              if (mounted) setState(() => list.insert(index.clamp(0, list.length), item));
            } catch (e) {
              messenger.showSnackBar(SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))));
            }
          },
        ),
      ));
    } catch (e) {
      if (mounted) setState(() => list.insert(index.clamp(0, list.length), item));
      messenger.showSnackBar(SnackBar(
        content: Text(e.toString().replaceFirst('Exception: ', '')),
        backgroundColor: const Color(0xFFEF4444),
      ));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _C.bg,
      appBar: AppBar(
        backgroundColor: _C.bg,
        elevation: 0,
        iconTheme: const IconThemeData(color: _C.text),
        title: Text('Saved', style: GoogleFonts.outfit(color: _C.text, fontWeight: FontWeight.bold)),
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: _C.accent,
          labelColor: _C.text,
          unselectedLabelColor: _C.sub,
          labelStyle: GoogleFonts.outfit(fontWeight: FontWeight.w600),
          tabs: [
            Tab(text: 'Photographers${_loading ? '' : ' (${_photographers.length})'}'),
            Tab(text: 'Posts${_loading ? '' : ' (${_posts.length})'}'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: _C.accent))
          : _error != null
              ? LoadErrorView(title: _error!, onRetry: _load)
              : TabBarView(
                  controller: _tabs,
                  children: [_photographerList(), _postGrid()],
                ),
    );
  }

  Widget _empty(IconData icon, String title, String hint) => RefreshIndicator(
        onRefresh: () => _load(silent: true),
        child: ListView(
          children: [
            const SizedBox(height: 120),
            Icon(icon, color: _C.sub, size: 52),
            const SizedBox(height: 12),
            Text(title, textAlign: TextAlign.center, style: GoogleFonts.outfit(color: _C.text, fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 40),
              child: Text(hint, textAlign: TextAlign.center, style: GoogleFonts.outfit(color: _C.sub, fontSize: 13)),
            ),
          ],
        ),
      );

  Widget _photographerList() {
    if (_photographers.isEmpty) {
      return _empty(Icons.bookmark_border_rounded, 'No saved photographers',
          'Tap the bookmark on a photographer card (Home or Search) to keep them here.');
    }
    return RefreshIndicator(
      onRefresh: () => _load(silent: true),
      child: ListView.separated(
        padding: const EdgeInsets.all(12),
        itemCount: _photographers.length,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (context, i) {
          final p = _photographers[i];
          final user = (p['user'] as Map?) ?? const {};
          final name = user['fullName']?.toString() ?? 'Photographer';
          final avatar = ApiClient.mediaUrl((user['avatar'] ??
                  'https://api.dicebear.com/7.x/initials/png?seed=${Uri.encodeComponent(name)}')
              .toString()
              .replaceAll('/svg?', '/png?'));
          final city = (p['location'] as Map?)?['city']?.toString() ?? '';
          final cats = (p['categories'] as List?)?.map((e) => e.toString()).toList() ?? const [];
          final subtitle = [if (cats.isNotEmpty) cats.first, if (city.isNotEmpty) city, if ((p['basePrice'] ?? 0) > 0) formatPkr(p['basePrice'])]
              .join(' · ');
          return Material(
            color: _C.card,
            borderRadius: BorderRadius.circular(14),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () async {
                await Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => PhotographerProfileScreen(photographerId: p['_id'].toString())),
                );
                _load(silent: true);
              },
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: _C.border),
                ),
                child: Row(
                  children: [
                    CircleAvatar(radius: 26, backgroundColor: _C.border, backgroundImage: NetworkImage(avatar)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(name, style: GoogleFonts.outfit(color: _C.text, fontSize: 15, fontWeight: FontWeight.w600)),
                          if (subtitle.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 2),
                              child: Text(subtitle, style: GoogleFonts.outfit(color: _C.sub, fontSize: 12)),
                            ),
                          if (ratingText(p) != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 2),
                              child: Text('★ ${ratingText(p)}',
                                  style: GoogleFonts.outfit(color: const Color(0xFFFBBF24), fontSize: 12)),
                            ),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: 'Remove from Saved',
                      icon: const Icon(Icons.bookmark_rounded, color: _C.accent),
                      onPressed: () => _remove(SavedKind.photographer, p),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _postGrid() {
    if (_posts.isEmpty) {
      return _empty(Icons.photo_library_outlined, 'No saved posts',
          'Open any post and tap the bookmark under the photo to keep it here.');
    }
    return RefreshIndicator(
      onRefresh: () => _load(silent: true),
      child: GridView.builder(
        padding: const EdgeInsets.all(2),
        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 3, crossAxisSpacing: 2, mainAxisSpacing: 2),
        itemCount: _posts.length,
        itemBuilder: (context, i) {
          final post = _posts[i];
          return GestureDetector(
            onTap: () async {
              await Navigator.push(context, MaterialPageRoute(builder: (_) => PostDetailScreen(post: post)));
              _load(silent: true); // they may have un-saved it there
            },
            child: Stack(
              fit: StackFit.expand,
              children: [
                Image.network(
                  ApiClient.mediaUrl(post['imageUrl']?.toString()),
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(color: _C.card, child: const Icon(Icons.photo, color: _C.sub)),
                ),
                Positioned(
                  top: 2,
                  right: 2,
                  child: Material(
                    color: Colors.black54,
                    shape: const CircleBorder(),
                    child: IconButton(
                      tooltip: 'Remove from Saved',
                      constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
                      icon: const Icon(Icons.bookmark_rounded, color: Colors.white, size: 20),
                      onPressed: () => _remove(SavedKind.post, post),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
