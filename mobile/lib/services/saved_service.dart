import 'dart:convert';
import 'package:flutter/foundation.dart';
import '../core/network/api_client.dart';

enum SavedKind { photographer, post }

/// Bookmarks (Profile > Saved), stored on the server so they follow the
/// account across devices. One shared instance keeps every bookmark icon in
/// the app in step: listen to it (it is a [ChangeNotifier]).
class SavedService extends ChangeNotifier {
  SavedService._();
  static final SavedService instance = SavedService._();

  final Set<String> _photographers = {};
  final Set<String> _posts = {};
  String? _loadedForToken; // reload when a different account signs in
  Future<void>? _loading;

  bool isPhotographerSaved(String? id) => id != null && _photographers.contains(id);
  bool isPostSaved(String? id) => id != null && _posts.contains(id);
  bool isSaved(SavedKind kind, String? id) =>
      kind == SavedKind.photographer ? isPhotographerSaved(id) : isPostSaved(id);

  /// Loads the saved ids once per signed-in account. Never throws.
  Future<void> ensureLoaded() async {
    final token = await ApiClient.getToken();
    if (token == null || token.isEmpty) {
      if (_photographers.isNotEmpty || _posts.isNotEmpty) {
        _photographers.clear();
        _posts.clear();
        notifyListeners();
      }
      _loadedForToken = null;
      return;
    }
    if (_loadedForToken == token) return;
    _loading ??= () async {
      try {
        await fetchAll();
        _loadedForToken = token;
      } catch (_) {
        // Icons simply show "not saved" until the next successful load.
      } finally {
        _loading = null;
      }
    }();
    return _loading;
  }

  /// Full saved lists for the Saved screen. Throws with a readable message.
  Future<Map<String, dynamic>> fetchAll() async {
    final res = await ApiClient.get('/users/me/saved');
    final body = jsonDecode(res.body);
    if (res.statusCode != 200 || body is! Map || body['success'] != true) {
      throw Exception(body is Map ? (body['message'] ?? 'Could not load your saved items.') : 'Could not load your saved items.');
    }
    final data = Map<String, dynamic>.from(body['data'] as Map);
    _applyIds(data['ids']);
    return data;
  }

  void _applyIds(dynamic ids) {
    if (ids is! Map) return;
    _photographers
      ..clear()
      ..addAll(((ids['photographers'] as List?) ?? const []).map((e) => e.toString()));
    _posts
      ..clear()
      ..addAll(((ids['posts'] as List?) ?? const []).map((e) => e.toString()));
    notifyListeners();
  }

  /// Saves or un-saves. Updates icons immediately and rolls back if the
  /// server refuses. Returns the server's message; throws on failure.
  Future<String> setSaved(SavedKind kind, String id, bool save) async {
    final set = kind == SavedKind.photographer ? _photographers : _posts;
    final had = set.contains(id);
    save ? set.add(id) : set.remove(id);
    notifyListeners();

    final path = '/users/me/saved/${kind == SavedKind.photographer ? 'photographers' : 'posts'}/$id';
    try {
      final res = save ? await ApiClient.post(path, {}) : await ApiClient.delete(path);
      final body = jsonDecode(res.body);
      if (res.statusCode != 200 || body is! Map || body['success'] != true) {
        throw Exception(body is Map ? (body['message'] ?? 'Could not update Saved.') : 'Could not update Saved.');
      }
      _applyIds((body['data'] as Map?)?['ids']);
      return body['message']?.toString() ?? (save ? 'Saved' : 'Removed from Saved');
    } catch (e) {
      had ? set.add(id) : set.remove(id);
      notifyListeners();
      rethrow;
    }
  }

  /// Drop an id locally (e.g. the post was deleted; the server already
  /// removed it from everyone's Saved).
  void forget(SavedKind kind, String id) {
    final removed = (kind == SavedKind.photographer ? _photographers : _posts).remove(id);
    if (removed) notifyListeners();
  }

  Future<String> toggle(SavedKind kind, String id) => setSaved(kind, id, !isSaved(kind, id));
}
