import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../core/network/api_client.dart';
import '../providers/auth_provider.dart';
import '../shared/widgets/mode_switch_card.dart';
import 'auth_screen.dart';
import 'connections_screen.dart';
import 'complaint_screen.dart';
import 'saved_screen.dart';
import 'dart:async';
import '../services/chat_socket_service.dart';
import '../shared/share_profile.dart';
import '../shared/social_events.dart';

// ─── Design tokens (matches photographer profile dark theme) ─────────────────
class _C {
  static const bg      = Color(0xFF0D0D11);
  static const card    = Color(0xFF16161E);
  static const border  = Color(0xFF262636);
  static const accent  = Color(0xFF7C3AED);
  static const surface = Color(0xFF252536);
  static const text    = Color(0xFFF3F4F6);
  static const sub     = Color(0xFF9CA3AF);
  static const green   = Color(0xFF22C55E);
  static const red     = Color(0xFFEF4444);
}

class UserProfileScreen extends StatefulWidget {
  const UserProfileScreen({super.key});

  @override
  State<UserProfileScreen> createState() => _UserProfileScreenState();
}

class _UserProfileScreenState extends State<UserProfileScreen> {
  bool _isUploadingAvatar = false;
  Map<String, dynamic> _serverUser = {};
  Map<String, int>? _counts; // posts / followers / following, from the server

  StreamSubscription? _notificationSub;
  Timer? _countsDebounce;

  @override
  void initState() {
    super.initState();
    _refreshFromServer();
    // This tab stays alive in the bottom navigation, so refresh the counts
    // when I follow/unfollow anywhere, or someone follows me (notification).
    SocialEvents.follows.addListener(_scheduleCounts);
    _notificationSub = ChatSocketService.instance.onNotification.listen((_) => _scheduleCounts());
  }

  @override
  void dispose() {
    SocialEvents.follows.removeListener(_scheduleCounts);
    _notificationSub?.cancel();
    _countsDebounce?.cancel();
    super.dispose();
  }

  void _scheduleCounts() {
    _countsDebounce?.cancel();
    _countsDebounce = Timer(const Duration(milliseconds: 400), () {
      if (mounted) _loadCounts();
    });
  }

  void _openSaved() => Navigator.push(context, MaterialPageRoute(builder: (_) => const SavedScreen()));

  Future<void> _openDiscover() async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => const ConnectionsScreen(initialTab: ConnectionsScreen.discoverTab, title: 'Your network'),
      ),
    );
    _loadCounts();
  }

  // ── Fetch fresh user data from server ─────────────────────────────────────
  Future<void> _refreshFromServer() async {
    try {
      final res = await ApiClient.get('/auth/me');
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        if (body['success'] == true) {
          final userData = body['data'] as Map<String, dynamic>? ?? {};
          if (mounted) setState(() => _serverUser = userData);
        }
      }
    } catch (_) {}
    await _loadCounts();
  }

  Future<void> _loadCounts() async {
    try {
      final res = await ApiClient.get('/users/me/social');
      if (res.statusCode != 200) return;
      final c = (jsonDecode(res.body)['data']?['counts'] as Map?) ?? {};
      if (mounted) {
        setState(() => _counts = {
              'posts': (c['posts'] as num?)?.toInt() ?? 0,
              'followers': (c['followers'] as num?)?.toInt() ?? 0,
              'following': (c['following'] as num?)?.toInt() ?? 0,
            });
      }
    } catch (_) {}
  }

  Future<void> _openConnections(int tab) async {
    await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => ConnectionsScreen(initialTab: tab, title: 'Your network')),
    );
    _loadCounts(); // they may have unfollowed people
  }

  String _fmtCount(int? n) {
    if (n == null) return '–';
    if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(n % 1000000 == 0 ? 0 : 1)}M';
    if (n >= 1000) return '${(n / 1000).toStringAsFixed(n % 1000 == 0 ? 0 : 1)}K';
    return '$n';
  }

  int _avatarCacheBuster = DateTime.now().millisecondsSinceEpoch;

  String _cleanAvatar(String? url, {int? cacheBuster}) {
    if (url == null || url.trim().isEmpty) {
      return 'https://api.dicebear.com/7.x/initials/png?seed=User';
    }
    var clean = ApiClient.mediaUrl(url).replaceAll('/svg?', '/png?');
    if (cacheBuster != null && !clean.contains('dicebear')) {
      final sep = clean.contains('?') ? '&' : '?';
      clean = '$clean${sep}cb=$cacheBuster';
    }
    return clean;
  }

  // ── Avatar Upload ──────────────────────────────────────────────────────────
  Future<void> _pickAndUploadAvatar() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(source: ImageSource.gallery, imageQuality: 85);
    if (file == null) return;
    
    if (!mounted) return;
    final auth = Provider.of<AuthProvider>(context, listen: false);

    setState(() => _isUploadingAvatar = true);
    try {
      final bytes = await file.readAsBytes();

      final response = await ApiClient.multipartPostBytes(
        '/users/avatar',
        fileField: 'avatar',
        fileBytes: bytes,
        fileName: file.name,
      );

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && body['success'] == true) {
        final userData = (body['data'] as Map<String, dynamic>?) ?? {};
        
        // Immediately update global AuthProvider and local state
        await auth.updateUserData(userData);

        // Bust Flutter in-memory image cache so new picture renders immediately
        PaintingBinding.instance.imageCache.clear();
        PaintingBinding.instance.imageCache.clearLiveImages();

        if (mounted) {
          setState(() {
            _serverUser = userData;
            _avatarCacheBuster = DateTime.now().millisecondsSinceEpoch;
          });
          _showSnack('Profile picture updated successfully!', success: true);
        }
      } else {
        throw Exception(body['message'] ?? 'Upload failed (${response.statusCode})');
      }
    } catch (e) {
      if (mounted) _showSnack('Avatar upload failed: $e');
    } finally {
      if (mounted) setState(() => _isUploadingAvatar = false);
    }
  }

  // ── Avatar options: change or remove ──────────────────────────────────────
  void _openAvatarOptions() {
    final hasAvatar = (_serverUser['avatar']?.toString() ?? '').isNotEmpty;
    if (!hasAvatar) {
      _pickAndUploadAvatar();
      return;
    }
    showModalBottomSheet(
      context: context,
      backgroundColor: _C.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 8),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined, color: _C.text),
              title: Text('Choose new photo', style: GoogleFonts.outfit(color: _C.text)),
              onTap: () {
                Navigator.pop(ctx);
                _pickAndUploadAvatar();
              },
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline, color: _C.red),
              title: Text('Remove current photo', style: GoogleFonts.outfit(color: _C.red)),
              onTap: () async {
                Navigator.pop(ctx);
                await _removeAvatar();
              },
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
  }

  Future<void> _removeAvatar() async {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    setState(() => _isUploadingAvatar = true);
    try {
      final res = await ApiClient.delete('/users/avatar');
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200 || body['success'] != true) {
        throw Exception(body['message'] ?? 'Could not remove photo');
      }
      final updatedUser = Map<String, dynamic>.from(auth.user ?? {})..['avatar'] = null;
      await ApiClient.saveSession(await ApiClient.getToken() ?? '', updatedUser);
      await _refreshFromServer();
      if (mounted) _showSnack('Profile photo removed', success: true);
    } catch (e) {
      if (mounted) _showSnack(e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isUploadingAvatar = false);
    }
  }

  // ── Deactivate account (soft delete, confirmed with password) ─────────────
  void _confirmDeactivate() {
    final passCtrl = TextEditingController();
    bool isWorking = false;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialog) => AlertDialog(
          backgroundColor: _C.card,
          title: Text('Deactivate account?',
              style: GoogleFonts.outfit(color: _C.text, fontWeight: FontWeight.bold)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'You will be signed out and won\'t be able to log in again. '
                'Your bookings and payment history are kept.',
                style: GoogleFonts.outfit(color: _C.sub, fontSize: 13),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: passCtrl,
                obscureText: true,
                style: GoogleFonts.outfit(color: _C.text),
                decoration: InputDecoration(
                  labelText: 'Confirm with your password',
                  helperText: 'Leave blank if you signed up with Google',
                  helperStyle: GoogleFonts.outfit(color: _C.sub, fontSize: 11),
                  labelStyle: GoogleFonts.outfit(color: _C.sub, fontSize: 12),
                  filled: true,
                  fillColor: _C.surface,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: isWorking ? null : () => Navigator.pop(ctx),
              child: Text('Cancel', style: GoogleFonts.outfit(color: _C.text)),
            ),
            TextButton(
              onPressed: isWorking
                  ? null
                  : () async {
                      setDialog(() => isWorking = true);
                      final auth = Provider.of<AuthProvider>(context, listen: false);
                      final nav = Navigator.of(context);
                      try {
                        final res = await ApiClient.delete('/users/me', body: {'password': passCtrl.text});
                        final body = jsonDecode(res.body) as Map<String, dynamic>;
                        if (res.statusCode != 200 || body['success'] != true) {
                          throw Exception(body['message'] ?? 'Could not deactivate account');
                        }
                        if (ctx.mounted) Navigator.pop(ctx);
                        await auth.logout();
                        nav.pushAndRemoveUntil(
                          MaterialPageRoute(builder: (_) => const AuthScreen()),
                          (r) => false,
                        );
                      } catch (e) {
                        setDialog(() => isWorking = false);
                        if (mounted) _showSnack(e.toString().replaceFirst('Exception: ', ''));
                      }
                    },
              child: Text('Deactivate',
                  style: GoogleFonts.outfit(color: _C.red, fontWeight: FontWeight.w600)),
            ),
          ],
        ),
      ),
    );
  }

  // ── Edit Profile Bottom Sheet (Instagram-style) ───────────────────────────
  void _openEditSheet() {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final current = _serverUser.isNotEmpty ? _serverUser : (auth.user ?? {});

    final nameCtrl    = TextEditingController(text: current['fullName']?.toString() ?? '');
    final phoneCtrl   = TextEditingController(text: current['phone']?.toString() ?? '');
    final addressCtrl = TextEditingController(text: current['address']?.toString() ?? '');
    bool isSaving     = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: _C.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.only(
            left: 20, right: 20, top: 8,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Handle
              Container(
                width: 36, height: 4,
                margin: const EdgeInsets.only(bottom: 20),
                decoration: BoxDecoration(
                  color: _C.border,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Edit Profile',
                      style: GoogleFonts.outfit(
                          fontSize: 18, fontWeight: FontWeight.bold, color: _C.text)),
                  IconButton(
                    icon: const Icon(Icons.close, color: _C.sub),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              _inputField('Full Name', nameCtrl, icon: Icons.person_outline),
              const SizedBox(height: 12),
              _inputField('Phone Number', phoneCtrl, icon: Icons.phone_outlined, keyboardType: TextInputType.phone),
              const SizedBox(height: 12),
              _inputField('Address', addressCtrl, icon: Icons.location_on_outlined, keyboardType: TextInputType.streetAddress),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                height: 50,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _C.accent,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    elevation: 0,
                  ),
                  onPressed: isSaving ? null : () async {
                    if (nameCtrl.text.trim().isEmpty) {
                      _showSnack('Name cannot be empty');
                      return;
                    }
                    setModal(() => isSaving = true);
                    final nav = Navigator.of(ctx);
                    try {
                      final res = await ApiClient.put('/users/profile', {
                        'fullName': nameCtrl.text.trim(),
                        'phone':    phoneCtrl.text.trim(),
                        'address':  addressCtrl.text.trim(),
                      });
                      final body = jsonDecode(res.body) as Map<String, dynamic>;
                      if (res.statusCode == 200 && body['success'] == true) {
                        if (body['data'] is Map && mounted) {
                          await Provider.of<AuthProvider>(context, listen: false)
                              .mergeUser(Map<String, dynamic>.from(body['data']));
                        }
                        await _refreshFromServer();
                        nav.pop();
                        if (mounted) _showSnack('Profile saved!', success: true);
                      } else {
                        throw Exception(body['message'] ?? 'Update failed');
                      }
                    } catch (e) {
                      setModal(() => isSaving = false);
                      if (mounted) _showSnack('Failed: $e');
                    }
                  },
                  child: isSaving
                      ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : Text('Save Changes',
                          style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _inputField(String label, TextEditingController ctrl, {
    IconData? icon,
    TextInputType keyboardType = TextInputType.text,
  }) {
    return Container(
      decoration: BoxDecoration(
        color: _C.surface,
        borderRadius: BorderRadius.circular(12),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
      child: TextField(
        controller: ctrl,
        keyboardType: keyboardType,
        style: GoogleFonts.outfit(color: _C.text, fontSize: 14),
        decoration: InputDecoration(
          labelText: label,
          labelStyle: GoogleFonts.outfit(color: _C.sub, fontSize: 12),
          border: InputBorder.none,
          prefixIcon: icon != null ? Icon(icon, color: _C.sub, size: 18) : null,
          prefixIconConstraints: const BoxConstraints(minWidth: 36),
        ),
      ),
    );
  }

  // ── Settings Sheet (Instagram-style) ─────────────────────────────────────
  void _openSettingsSheet() {
    final auth = Provider.of<AuthProvider>(context, listen: false);

    showModalBottomSheet(
      context: context,
      backgroundColor: _C.card,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Handle
              Container(
                width: 36, height: 4,
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(color: _C.border, borderRadius: BorderRadius.circular(2)),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                child: Row(
                  children: [
                    Text('Settings & activity',
                        style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.bold, color: _C.text)),
                  ],
                ),
              ),
              const Divider(color: Color(0xFF262636), height: 1),

              // Account section header
              _settingsHeader('Your account'),
              _settingsTile(
                icon: Icons.manage_accounts_outlined,
                title: 'Account details',
                subtitle: 'Name, phone, email',
                onTap: _openEditSheet,
              ),
              _settingsTile(
                icon: Icons.bookmark_border_rounded,
                title: 'Saved',
                subtitle: 'Photographers and posts you bookmarked',
                onTap: () {
                  Navigator.pop(ctx);
                  _openSaved();
                },
              ),
              _settingsTile(
                icon: Icons.person_add_alt_1_outlined,
                title: 'Find people to follow',
                onTap: () {
                  Navigator.pop(ctx);
                  _openDiscover();
                },
              ),

              _settingsHeader('Privacy'),
              _settingsTile(
                icon: Icons.lock_outline,
                title: 'Account privacy',
                trailing: Text('Public', style: GoogleFonts.outfit(color: _C.sub, fontSize: 13)),
              ),
              _settingsTile(
                icon: Icons.block_outlined,
                title: 'Blocked accounts',
              ),

              _settingsTile(
                icon: Icons.person_off_outlined,
                title: 'Deactivate account',
                subtitle: 'Sign out and disable this account',
                onTap: () {
                  Navigator.pop(ctx);
                  _confirmDeactivate();
                },
              ),
              _settingsHeader('Support & Resolution'),
              _settingsTile(
                icon: Icons.report_problem_outlined,
                title: 'Complaints & Disputes (FR-15)',
                subtitle: 'Submit tickets & view complaint status',
                onTap: () {
                  Navigator.pop(ctx);
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => ComplaintScreen()),
                  );
                },
              ),

              const Divider(color: Color(0xFF262636), height: 1),
              const SizedBox(height: 4),

              // Logout
              ListTile(
                leading: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: _C.red.withValues(alpha: 0.12),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.logout, color: _C.red, size: 20),
                ),
                title: Text('Log Out',
                    style: GoogleFonts.outfit(color: _C.red, fontSize: 15, fontWeight: FontWeight.w600)),
                onTap: () async {
                  Navigator.pop(ctx);
                  await auth.logout();
                  if (mounted) {
                    Navigator.of(context).pushAndRemoveUntil(
                      MaterialPageRoute(builder: (_) => const AuthScreen()),
                      (r) => false,
                    );
                  }
                },
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
      ),
    );
  }

  Widget _settingsHeader(String label) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 16, 20, 4),
    child: Text(label, style: GoogleFonts.outfit(color: _C.sub, fontSize: 12, fontWeight: FontWeight.w600)),
  );

  Widget _settingsTile({
    required IconData icon,
    required String title,
    String? subtitle,
    Widget? trailing,
    VoidCallback? onTap,
  }) {
    return ListTile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: _C.surface,
          shape: BoxShape.circle,
        ),
        child: Icon(icon, color: _C.text, size: 20),
      ),
      title: Text(title, style: GoogleFonts.outfit(color: _C.text, fontSize: 14, fontWeight: FontWeight.w500)),
      subtitle: subtitle != null
          ? Text(subtitle, style: GoogleFonts.outfit(color: _C.sub, fontSize: 12))
          : null,
      trailing: trailing ?? const Icon(Icons.chevron_right, color: _C.sub, size: 20),
      onTap: onTap,
    );
  }

  void _showSnack(String msg, {bool success = false}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg, style: GoogleFonts.outfit(color: Colors.white)),
      backgroundColor: success ? _C.green : _C.red,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    final rawUser = _serverUser.isNotEmpty ? _serverUser : (auth.user ?? {});
    final name   = rawUser['fullName']?.toString() ?? rawUser['firstName']?.toString() ?? 'User';
    final email  = rawUser['email']?.toString() ?? '';
    final phone  = rawUser['phone']?.toString() ?? '';
    final avatar = _cleanAvatar(rawUser['avatar']?.toString(), cacheBuster: _avatarCacheBuster);
    final role   = auth.mode; // active mode, so the badge follows the switch

    return Scaffold(
      backgroundColor: _C.bg,
      body: CustomScrollView(
        physics: const BouncingScrollPhysics(),
        slivers: [
          // ── Top AppBar ─────────────────────────────────────────────────────
          SliverAppBar(
            backgroundColor: _C.bg,
            elevation: 0,
            pinned: true,
            title: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.lock_outline, color: _C.sub, size: 14),
                const SizedBox(width: 4),
                Text(name,
                    style: GoogleFonts.outfit(
                        fontSize: 16, fontWeight: FontWeight.bold, color: _C.text)),
              ],
            ),
            centerTitle: true,
            actions: [
              IconButton(
                tooltip: 'Saved',
                icon: const Icon(Icons.bookmark_border_rounded, color: _C.text),
                onPressed: _openSaved,
              ),
              IconButton(
                tooltip: 'Settings and activity',
                icon: const Icon(Icons.menu, color: _C.text),
                onPressed: _openSettingsSheet,
              ),
            ],
          ),

          SliverToBoxAdapter(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // ── Profile Header Row ────────────────────────────────────────
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                  child: Row(
                    children: [
                      // Avatar with upload ring
                      GestureDetector(
                        onTap: _openAvatarOptions,
                        child: Stack(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(2.5),
                              decoration: const BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: LinearGradient(
                                  colors: [Color(0xFF7C3AED), Color(0xFFDB2777)],
                                  begin: Alignment.topLeft,
                                  end: Alignment.bottomRight,
                                ),
                              ),
                              child: Container(
                                padding: const EdgeInsets.all(2),
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: _C.bg,
                                ),
                                child: _isUploadingAvatar
                                    ? const SizedBox(
                                        width: 76, height: 76,
                                        child: CircularProgressIndicator(color: _C.accent, strokeWidth: 2),
                                      )
                                    : ClipOval(
                                        child: Image.network(
                                          avatar,
                                          width: 76,
                                          height: 76,
                                          fit: BoxFit.cover,
                                          errorBuilder: (_, __, ___) => Container(
                                            width: 76,
                                            height: 76,
                                            color: _C.surface,
                                            child: const Icon(Icons.person, color: _C.sub, size: 34),
                                          ),
                                        ),
                                      ),
                              ),
                            ),
                            // Camera badge
                            Positioned(
                              bottom: 2, right: 2,
                              child: Container(
                                width: 22, height: 22,
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: _C.accent,
                                ),
                                child: const Icon(Icons.add, color: Colors.white, size: 14),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 20),
                      // Stats (mirroring Instagram)
                      Expanded(
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: [
                            _statCol(_fmtCount(_counts?['posts']), 'Posts'),
                            _statCol(_fmtCount(_counts?['followers']), 'Followers', onTap: () => _openConnections(0)),
                            _statCol(_fmtCount(_counts?['following']), 'Following', onTap: () => _openConnections(1)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

                // ── Bio Section ───────────────────────────────────────────────
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name,
                          style: GoogleFonts.outfit(
                              fontSize: 14, fontWeight: FontWeight.bold, color: _C.text)),
                      const SizedBox(height: 2),
                      // Role badge
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: _C.accent.withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          role == 'client' ? 'PixelMatch Client' : role.toUpperCase(),
                          style: GoogleFonts.outfit(
                              fontSize: 11, fontWeight: FontWeight.w600, color: _C.accent),
                        ),
                      ),
                      if (email.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Row(children: [
                          const Icon(Icons.mail_outline, size: 12, color: _C.sub),
                          const SizedBox(width: 4),
                          Text(email, style: GoogleFonts.outfit(fontSize: 12, color: _C.sub)),
                        ]),
                      ],
                      if (phone.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Row(children: [
                          const Icon(Icons.phone_outlined, size: 12, color: _C.sub),
                          const SizedBox(width: 4),
                          Text(phone, style: GoogleFonts.outfit(fontSize: 12, color: _C.sub)),
                        ]),
                      ],
                      if ((rawUser['address']?.toString() ?? '').isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Row(children: [
                          const Icon(Icons.location_on_outlined, size: 12, color: _C.sub),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(rawUser['address'].toString(),
                                style: GoogleFonts.outfit(fontSize: 12, color: _C.sub)),
                          ),
                        ]),
                      ],
                    ],
                  ),
                ),

                // ── Action Buttons (Instagram-exact layout) ──────────────────
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                  child: Row(
                    children: [
                      Expanded(
                        child: _actionBtn('Edit profile', onTap: _openEditSheet),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _actionBtn('Share profile', icon: Icons.ios_share_outlined, onTap: () {
                          final user = auth.user;
                          final userId = (user?['_id'] ?? user?['id'] ?? '').toString();
                          showShareProfileSheet(context, name: name, id: userId, own: true);
                        }),
                      ),
                      const SizedBox(width: 8),
                      _squareBtn(Icons.person_add_alt_1_outlined, onTap: _openDiscover, tooltip: 'Find people to follow'),
                    ],
                  ),
                ),
                // ── Client <-> Photographer mode switch (Fiverr-style) ───────
                const ModeSwitchCard(),
                const SizedBox(height: 16),

                // ── Divider ───────────────────────────────────────────────────
                const Divider(color: Color(0xFF262636), height: 1),

                // ── Empty Posts placeholder ───────────────────────────────────
                SizedBox(
                  height: 320,
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(20),
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(color: _C.text, width: 2),
                          ),
                          child: const Icon(Icons.camera_alt_outlined, color: _C.text, size: 36),
                        ),
                        const SizedBox(height: 16),
                        Text('No Posts Yet',
                            style: GoogleFonts.outfit(
                                fontSize: 22, fontWeight: FontWeight.bold, color: _C.text)),
                        const SizedBox(height: 6),
                        Text('Share photos to see them here.',
                            style: GoogleFonts.outfit(fontSize: 13, color: _C.sub)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _statCol(String value, String label, {VoidCallback? onTap}) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(8),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(value,
              style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.bold, color: _C.text)),
          const SizedBox(height: 2),
          Text(label, style: GoogleFonts.outfit(fontSize: 12, color: _C.text)),
        ],
      ),
    ),
  );

  Widget _actionBtn(String label, {VoidCallback? onTap, IconData? icon}) => GestureDetector(
    onTap: onTap,
    child: Container(
      height: 32,
      decoration: BoxDecoration(
        color: _C.surface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: _C.border, width: 0.8),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: _C.text),
            const SizedBox(width: 4),
          ],
          Text(label,
              style: GoogleFonts.outfit(
                  fontSize: 13, fontWeight: FontWeight.w600, color: _C.text)),
        ],
      ),
    ),
  );

  Widget _squareBtn(IconData icon, {VoidCallback? onTap, String? tooltip}) => Tooltip(
    message: tooltip ?? '',
    child: Semantics(
      button: true,
      label: tooltip,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          width: 36, height: 32,
          decoration: BoxDecoration(
            color: _C.surface,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: _C.border, width: 0.8),
          ),
          child: Icon(icon, size: 16, color: _C.text),
        ),
      ),
    ),
  );
}
