import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import '../core/network/api_client.dart';
import '../providers/auth_provider.dart';
import '../services/saved_service.dart';
import '../shared/saved_actions.dart';

class _S {
  static const bg = Color(0xFF0D0D11);
  static const card = Color(0xFF16161E);
  static const text = Color(0xFFF3F4F6);
  static const sub = Color(0xFF9CA3AF);
  static const primary = Color(0xFF7C3AED);
}

class PostDetailScreen extends StatefulWidget {
  final Map<String, dynamic> post;

  const PostDetailScreen({super.key, required this.post});

  @override
  State<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends State<PostDetailScreen> {
  late Map<String, dynamic> _post;
  final _commentCtrl = TextEditingController();
  bool _isLiking = false;
  bool _isCommenting = false;

  @override
  void initState() {
    super.initState();
    _post = Map<String, dynamic>.from(widget.post);
    SavedService.instance.ensureLoaded();
  }

  Future<void> _toggleSaved() =>
      toggleSavedWithFeedback(context, SavedKind.post, _post['_id']?.toString());

  bool _isDeleting = false;

  /// Author only: delete this one post (the server checks ownership too).
  Future<void> _confirmDelete() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: _S.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text('Delete this post?', style: GoogleFonts.outfit(color: _S.text, fontWeight: FontWeight.w600)),
        content: Text('The photo, its likes and comments will be removed for everyone. This can\'t be undone.',
            style: GoogleFonts.outfit(color: _S.sub)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel', style: TextStyle(color: _S.sub))),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete', style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _isDeleting = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      final id = _post['_id']?.toString() ?? '';
      final res = await ApiClient.delete('/posts/$id');
      final body = jsonDecode(res.body);
      if (res.statusCode != 200 || body is! Map || body['success'] != true) {
        throw Exception(body is Map ? (body['message'] ?? 'Could not delete the post.') : 'Could not delete the post.');
      }
      SavedService.instance.forget(SavedKind.post, id);
      messenger.showSnackBar(const SnackBar(content: Text('Post deleted'), behavior: SnackBarBehavior.floating));
      navigator.pop(<String, dynamic>{'_id': id, '_deleted': true});
    } catch (e) {
      if (mounted) setState(() => _isDeleting = false);
      messenger.showSnackBar(SnackBar(
        content: Text(e.toString().replaceFirst('Exception: ', '')),
        backgroundColor: const Color(0xFFEF4444),
      ));
    }
  }

  Future<void> _sharePost() async {
    final id = _post['_id']?.toString() ?? '';
    final caption = _post['caption']?.toString() ?? '';
    try {
      await Share.share(
        'Check out this PixelMatch photo${caption.isEmpty ? '' : ': $caption'}\nhttps://pixelmatch.app/posts/$id',
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Unable to share post: $e')),
        );
      }
    }
  }

  Future<void> _toggleLike() async {
    if (_isLiking) return;
    setState(() => _isLiking = true);
    try {
      final res = await ApiClient.post('/posts/${_post['_id']}/like', {});
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final updated = data['data'];
        if (updated is Map) {
          if (mounted) setState(() => _post = Map<String, dynamic>.from(updated));
        } else {
          throw const FormatException('Invalid like response');
        }
      } else {
        final body = jsonDecode(res.body);
        throw Exception(body is Map ? (body['message'] ?? 'Like request failed') : 'Like request failed');
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Unable to update like: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _isLiking = false);
    }
  }

  Future<void> _addComment() async {
    final text = _commentCtrl.text.trim();
    if (text.isEmpty || _isCommenting) return;

    setState(() => _isCommenting = true);
    try {
      final res = await ApiClient.post('/posts/${_post['_id']}/comment', {'text': text});
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        if (data['data'] is! Map) throw const FormatException('Invalid comment response');
        if (mounted) {
          setState(() {
            _post = data['data'];
            _commentCtrl.clear();
          });
          FocusScope.of(context).unfocus();
        }
      }
    } catch (e) {
      debugPrint('Error commenting on post: $e');
    } finally {
      if (mounted) setState(() => _isCommenting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final authUserId = auth.user?['_id']?.toString() ?? auth.user?['id']?.toString() ?? '';
    final likes = _post['likes'] is List ? _post['likes'] as List : const [];
    final isLiked = likes.any((id) => id?.toString() == authUserId);
    final comments = _post['comments'] is List ? _post['comments'] as List : const [];
    final author = _post['author'] is Map ? _post['author'] as Map : const {};
    final avatar = ApiClient.mediaUrl((author['avatar'] ?? 'https://api.dicebear.com/7.x/initials/png?seed=PixelMatch').toString());
    final authorName = (author['fullName'] ?? 'Photographer').toString();
    final authorId = (author['_id'] ?? author['id'] ?? (_post['author'] is String ? _post['author'] : null))?.toString();
    final isOwnPost = authUserId.isNotEmpty && authorId == authUserId;

    return Scaffold(
      backgroundColor: _S.bg,
      appBar: AppBar(
        backgroundColor: _S.bg,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: _S.text, size: 20),
          onPressed: () => Navigator.pop(context, _post), // Return updated post to previous screen
        ),
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircleAvatar(radius: 14, backgroundImage: NetworkImage(avatar)),
            const SizedBox(width: 8),
            Flexible(
              child: Text(authorName,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w600, color: _S.text)),
            ),
          ],
        ),
        actions: [
          if (isOwnPost)
            _isDeleting
                ? const Padding(
                    padding: EdgeInsets.all(16),
                    child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: _S.primary)),
                  )
                : PopupMenuButton<String>(
                    tooltip: 'Post options',
                    icon: const Icon(Icons.more_vert, color: _S.text),
                    color: _S.card,
                    onSelected: (v) {
                      if (v == 'delete') _confirmDelete();
                    },
                    itemBuilder: (_) => [
                      PopupMenuItem(
                        value: 'delete',
                        child: Row(children: [
                          const Icon(Icons.delete_outline, color: Colors.redAccent, size: 18),
                          const SizedBox(width: 10),
                          Text('Delete post', style: GoogleFonts.outfit(color: Colors.redAccent)),
                        ]),
                      ),
                    ],
                  ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView(
              children: [
                // Post Image
                Image.network(
                  ApiClient.mediaUrl(_post['imageUrl']?.toString()),
                  width: double.infinity,
                  fit: BoxFit.cover,
                  errorBuilder: (ctx, err, stk) => Container(height: 300, color: _S.card, child: const Center(child: Icon(Icons.error))),
                ),
                
                // Actions (Like, Comment)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: _toggleLike,
                        child: Icon(
                          isLiked ? Icons.favorite : Icons.favorite_border,
                          color: isLiked ? Colors.redAccent : _S.text,
                          size: 28,
                        ),
                      ),
                      const SizedBox(width: 16),
                      const Icon(Icons.chat_bubble_outline, color: _S.text, size: 26),
                      const SizedBox(width: 16),
                      GestureDetector(
                        onTap: _sharePost,
                        child: const Icon(Icons.send_outlined, color: _S.text, size: 26),
                      ),
                      const Spacer(),
                      ListenableBuilder(
                        listenable: SavedService.instance,
                        builder: (context, _) {
                          final saved = SavedService.instance.isPostSaved(_post['_id']?.toString());
                          return IconButton(
                            tooltip: saved ? 'Remove from Saved' : 'Save post',
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
                            onPressed: _toggleSaved,
                            icon: Icon(
                              saved ? Icons.bookmark : Icons.bookmark_border,
                              color: saved ? _S.primary : _S.text,
                              size: 28,
                            ),
                          );
                        },
                      ),
                    ],
                  ),
                ),
                
                // Likes Count
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16.0),
                  child: Text(
                    '${likes.length} likes',
                    style: GoogleFonts.outfit(color: _S.text, fontWeight: FontWeight.bold, fontSize: 14),
                  ),
                ),

                // Caption
                if ((_post['caption'] ?? '').isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(left: 16.0, right: 16.0, top: 6.0),
                    child: RichText(
                      text: TextSpan(
                        style: GoogleFonts.outfit(color: _S.text, fontSize: 14),
                        children: [
                          TextSpan(text: '$authorName ', style: const TextStyle(fontWeight: FontWeight.bold)),
                          TextSpan(text: _post['caption']),
                        ],
                      ),
                    ),
                  ),
                
                // Comments List
                if (comments.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.all(16.0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: comments.map((c) {
                        final cUser = c['user'] as Map? ?? {};
                        final cName = cUser['fullName'] ?? 'User';
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 6.0),
                          child: RichText(
                            text: TextSpan(
                              style: GoogleFonts.outfit(color: _S.text, fontSize: 13),
                              children: [
                                TextSpan(text: '$cName ', style: const TextStyle(fontWeight: FontWeight.bold)),
                                TextSpan(text: c['text'] ?? ''),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
              ],
            ),
          ),
          
          // Comment Input
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: const BoxDecoration(
              border: Border(top: BorderSide(color: _S.card, width: 1)),
            ),
            child: SafeArea(
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _commentCtrl,
                      style: GoogleFonts.outfit(color: _S.text),
                      decoration: InputDecoration(
                        hintText: 'Add a comment...',
                        hintStyle: GoogleFonts.outfit(color: _S.sub),
                        border: InputBorder.none,
                      ),
                    ),
                  ),
                  _isCommenting
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: _S.primary, strokeWidth: 2))
                      : TextButton(
                          onPressed: _addComment,
                          child: Text('Post', style: GoogleFonts.outfit(color: Colors.blueAccent, fontWeight: FontWeight.bold)),
                        ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
