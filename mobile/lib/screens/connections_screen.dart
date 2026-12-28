import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/network/api_client.dart';
import '../shared/social_events.dart';
import '../shared/widgets/load_error_view.dart';
import 'photographer_profile_screen.dart';

class _C {
  static const bg = Color(0xFF0D0D11);
  static const card = Color(0xFF16161E);
  static const border = Color(0xFF262636);
  static const accent = Color(0xFF7C3AED);
  static const surface = Color(0xFF252536);
  static const text = Color(0xFFF3F4F6);
  static const sub = Color(0xFF9CA3AF);
}

/// Followers / Following lists with follow, unfollow and search.
/// For the signed-in user ([userId] null) there is a third tab, Discover,
/// to find people to follow (opened by the "add people" profile button).
/// Tabs: 0 = Followers, 1 = Following, 2 = Discover (own lists only).
class ConnectionsScreen extends StatefulWidget {
  final int initialTab;
  final String title;
  final String? userId; // whose lists; null = mine
  const ConnectionsScreen({super.key, this.initialTab = 1, this.title = 'Connections', this.userId});

  static const int discoverTab = 2;

  @override
  State<ConnectionsScreen> createState() => _ConnectionsScreenState();
}

class _ConnectionsScreenState extends State<ConnectionsScreen> with SingleTickerProviderStateMixin {
  bool get _isMine => widget.userId == null;
  String get _who => widget.userId ?? 'me';
  late final int _tabCount = _isMine ? 3 : 2;
  late final TabController _tabs =
      TabController(length: _tabCount, vsync: this, initialIndex: widget.initialTab.clamp(0, _tabCount - 1));
  final _search = TextEditingController();
  List<Map<String, dynamic>> _followers = [];
  List<Map<String, dynamic>> _following = [];
  bool _loading = true;
  String? _error;
  final Set<String> _busy = {};

  // Discover tab
  List<Map<String, dynamic>> _people = [];
  bool _peopleLoading = false;
  bool _peopleLoaded = false;
  String? _peopleError;
  Timer? _searchDebounce;
  int _peopleSeq = 0;

  bool get _onDiscover => _isMine && _tabs.index == ConnectionsScreen.discoverTab;

  @override
  void initState() {
    super.initState();
    _load();
    _search.addListener(_onSearchChanged);
    _tabs.addListener(() {
      if (_tabs.indexIsChanging) return;
      setState(() {}); // search hint follows the tab
      if (_onDiscover && !_peopleLoaded) _loadPeople();
    });
    if (_onDiscover) _loadPeople();
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _tabs.dispose();
    _search.dispose();
    super.dispose();
  }

  void _onSearchChanged() {
    setState(() {});
    if (!_isMine) return;
    _searchDebounce?.cancel();
    _searchDebounce = Timer(const Duration(milliseconds: 400), () {
      if (mounted && (_onDiscover || _peopleLoaded)) _loadPeople();
    });
  }

  List<Map<String, dynamic>> _parse(dynamic res) {
    final body = jsonDecode(res.body);
    if (res.statusCode != 200 || body is! Map || body['success'] != true) {
      throw Exception(body is Map ? (body['message'] ?? 'Could not load this list.') : 'Could not load this list.');
    }
    return (body['data'] as List).map((e) => Map<String, dynamic>.from(e)).toList();
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final results = await Future.wait([
        ApiClient.get('/users/$_who/followers'),
        ApiClient.get('/users/$_who/following'),
      ]);
      final followers = _parse(results[0]);
      final following = _parse(results[1]);
      if (!mounted) return;
      setState(() {
        _followers = followers;
        _following = following;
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

  Future<void> _loadPeople() async {
    final seq = ++_peopleSeq;
    setState(() {
      _peopleLoading = true;
      _peopleError = null;
    });
    try {
      final q = _search.text.trim();
      final res = await ApiClient.get('/users/suggestions${q.isEmpty ? '' : '?q=${Uri.encodeQueryComponent(q)}'}');
      final people = _parse(res);
      if (!mounted || seq != _peopleSeq) return; // a newer search is on its way
      setState(() {
        _people = people;
        _peopleLoading = false;
        _peopleLoaded = true;
      });
    } catch (e) {
      if (!mounted || seq != _peopleSeq) return;
      setState(() {
        _peopleLoading = false;
        _peopleError = e.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _toggleFollow(Map<String, dynamic> person) async {
    final id = person['_id'].toString();
    if (_busy.contains(id)) return;
    final follow = person['isFollowing'] != true;
    if (!follow) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: _C.card,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: Text('Unfollow ${person['fullName'] ?? 'this user'}?',
              style: GoogleFonts.outfit(color: _C.text, fontSize: 17, fontWeight: FontWeight.w600)),
          content: Text("They'll be removed from your Following list.",
              style: GoogleFonts.outfit(color: _C.sub, fontSize: 14)),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel', style: TextStyle(color: _C.sub))),
            TextButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Unfollow', style: TextStyle(color: Color(0xFFF87171), fontWeight: FontWeight.w600))),
          ],
        ),
      );
      if (ok != true) return;
    }

    setState(() => _busy.add(id));
    try {
      final res = follow ? await ApiClient.post('/users/$id/follow', {}) : await ApiClient.delete('/users/$id/follow');
      final body = jsonDecode(res.body);
      if (res.statusCode != 200 || body is! Map || body['success'] != true) {
        throw Exception(body is Map ? (body['message'] ?? 'Could not update follow.') : 'Could not update follow.');
      }
      if (!mounted) return;
      setState(() {
        for (final list in [_followers, _following, _people]) {
          for (final p in list) {
            if (p['_id'].toString() == id) p['isFollowing'] = follow;
          }
        }
        if (_isMine) {
          if (follow && !_following.any((p) => p['_id'].toString() == id)) {
            _following.insert(0, {...person, 'isFollowing': true});
          }
          if (!follow) _following.removeWhere((p) => p['_id'].toString() == id);
        }
      });
      SocialEvents.followChanged();
      if (follow && mounted) {
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text('You\'re following ${person['fullName'] ?? 'them'}. They\'re in your Following list.'),
        ));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(e.toString().replaceFirst('Exception: ', '')),
          backgroundColor: const Color(0xFFEF4444),
        ));
      }
    } finally {
      if (mounted) setState(() => _busy.remove(id));
    }
  }

  Future<void> _openProfile(Map<String, dynamic> person) async {
    if (person['role'] != 'photographer') return;
    try {
      final pp = person['photographerProfile'];
      if (pp != null && pp is! Map) {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => PhotographerProfileScreen(photographerId: pp.toString())),
        );
      } else {
        final res = await ApiClient.get('/users/public/${person['_id']}');
        if (!mounted || res.statusCode != 200) return;
        final user = jsonDecode(res.body)['data'];
        final profile = user?['photographerProfile'];
        if (profile == null) return;
        if (!mounted) return;
        await Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => profile is Map
                ? PhotographerProfileScreen(photographerData: {'user': user, ...profile})
                : PhotographerProfileScreen(photographerId: profile.toString()),
          ),
        );
      }
      if (!mounted) return;
      _load(silent: true); // they may have followed/unfollowed from the profile
      if (_peopleLoaded) _loadPeople();
    } catch (_) {}
  }

  List<Map<String, dynamic>> _filter(List<Map<String, dynamic>> list) {
    final q = _search.text.trim().toLowerCase();
    if (q.isEmpty) return list;
    return list.where((p) => (p['fullName'] ?? '').toString().toLowerCase().contains(q)).toList();
  }

  Widget _row(Map<String, dynamic> p) {
    final id = p['_id'].toString();
    final name = (p['fullName'] ?? 'User').toString();
    final rawAvatar = p['avatar']?.toString();
    final avatar = rawAvatar == null || rawAvatar.isEmpty ? null : ApiClient.mediaUrl(rawAvatar).replaceAll('/svg?', '/png?');
    final following = p['isFollowing'] == true;
    final isPhotographer = p['role'] == 'photographer';
    return InkWell(
      onTap: isPhotographer ? () => _openProfile(p) : null,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Row(children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: _C.surface,
            backgroundImage: avatar != null ? NetworkImage(avatar) : null,
            child: avatar == null
                ? Text(name.trim().isEmpty ? '?' : name.trim()[0].toUpperCase(),
                    style: GoogleFonts.outfit(color: _C.text, fontSize: 18, fontWeight: FontWeight.w600))
                : null,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.outfit(color: _C.text, fontSize: 15, fontWeight: FontWeight.w600)),
              const SizedBox(height: 2),
              Text(isPhotographer ? 'Photographer' : 'Client', style: GoogleFonts.outfit(color: _C.sub, fontSize: 12.5)),
            ]),
          ),
          if (p['isMe'] != true)
            SizedBox(
              height: 44,
              child: _busy.contains(id)
                  ? const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 26),
                      child: Center(
                        child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _C.sub)),
                      ),
                    )
                  : TextButton(
                      onPressed: () => _toggleFollow(p),
                      style: TextButton.styleFrom(
                        backgroundColor: following ? _C.surface : _C.accent,
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8),
                          side: BorderSide(color: following ? _C.border : _C.accent),
                        ),
                      ),
                      child: Text(following ? 'Following' : 'Follow',
                          style: GoogleFonts.outfit(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w600)),
                    ),
            ),
        ]),
      ),
    );
  }

  Widget _emptyState(String title, String body) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(color: _C.accent.withValues(alpha: 0.15), shape: BoxShape.circle),
              child: const Icon(Icons.people_outline_rounded, color: Color(0xFFA78BFA), size: 30),
            ),
            const SizedBox(height: 14),
            Text(title, style: GoogleFonts.outfit(color: _C.text, fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            Text(body, textAlign: TextAlign.center, style: GoogleFonts.outfit(color: _C.sub, fontSize: 13)),
            if (_isMine && _tabs.index != ConnectionsScreen.discoverTab) ...[
              const SizedBox(height: 14),
              TextButton.icon(
                onPressed: () => _tabs.animateTo(ConnectionsScreen.discoverTab),
                icon: const Icon(Icons.person_add_alt_1_outlined, color: _C.accent, size: 18),
                label: Text('Find people to follow', style: GoogleFonts.outfit(color: _C.accent, fontWeight: FontWeight.w600)),
              ),
            ],
          ]),
        ),
      );

  Widget _list(List<Map<String, dynamic>> all, String emptyTitle, String emptyBody) {
    if (_loading) return const Center(child: CircularProgressIndicator(color: _C.accent));
    if (_error != null) return LoadErrorView(title: _error!, onRetry: _load);
    final items = _filter(all);
    if (all.isEmpty) return _emptyState(emptyTitle, emptyBody);
    return RefreshIndicator(
      onRefresh: () => _load(silent: true),
      color: _C.accent,
      child: items.isEmpty
          ? ListView(children: [
              const SizedBox(height: 60),
              Center(child: Text('No matches', style: GoogleFonts.outfit(color: _C.sub))),
            ])
          : ListView.builder(itemCount: items.length, itemBuilder: (_, i) => _row(items[i])),
    );
  }

  Widget _discover() {
    if (_peopleLoading && _people.isEmpty) return const Center(child: CircularProgressIndicator(color: _C.accent));
    if (_peopleError != null && _people.isEmpty) return LoadErrorView(title: _peopleError!, onRetry: _loadPeople);
    if (_people.isEmpty) {
      return _emptyState(
        _search.text.trim().isEmpty ? 'No one to suggest yet' : 'No one found',
        _search.text.trim().isEmpty ? 'Check back when more people join PixelMatch.' : 'Try a different name.',
      );
    }
    return RefreshIndicator(
      onRefresh: _loadPeople,
      color: _C.accent,
      child: ListView.builder(itemCount: _people.length, itemBuilder: (_, i) => _row(_people[i])),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _C.bg,
      appBar: AppBar(
        backgroundColor: _C.bg,
        elevation: 0,
        iconTheme: const IconThemeData(color: _C.text),
        title: Text(widget.title, style: GoogleFonts.outfit(color: _C.text, fontWeight: FontWeight.w600)),
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: _C.accent,
          labelColor: _C.text,
          unselectedLabelColor: _C.sub,
          labelStyle: GoogleFonts.outfit(fontWeight: FontWeight.w600),
          tabs: [
            Tab(text: _loading ? 'Followers' : '${_followers.length} Followers'),
            Tab(text: _loading ? 'Following' : '${_following.length} Following'),
            if (_isMine) const Tab(text: 'Discover'),
          ],
        ),
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: Container(
            decoration: BoxDecoration(color: _C.card, borderRadius: BorderRadius.circular(12), border: Border.all(color: _C.border)),
            child: TextField(
              controller: _search,
              style: GoogleFonts.outfit(color: _C.text, fontSize: 14),
              decoration: InputDecoration(
                hintText: _onDiscover ? 'Search people by name' : 'Search',
                hintStyle: GoogleFonts.outfit(color: _C.sub),
                prefixIcon: const Icon(Icons.search_rounded, color: _C.sub, size: 20),
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                filled: false,
                contentPadding: const EdgeInsets.symmetric(vertical: 12),
              ),
            ),
          ),
        ),
        Expanded(
          child: TabBarView(controller: _tabs, children: [
            _list(_followers, 'No followers yet',
                _isMine ? 'When people follow you, they\'ll show up here.' : 'No one follows this account yet.'),
            _list(_following, 'Not following anyone',
                _isMine ? 'People you follow show up here.' : 'This account isn\'t following anyone yet.'),
            if (_isMine) _discover(),
          ]),
        ),
      ]),
    );
  }
}
