import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import '../services/chat_socket_service.dart';
import '../core/network/api_client.dart';

class ChatInboxProvider with ChangeNotifier {
  final ChatSocketService _socketService;
  
  int _totalUnreadCount = 0;
  bool _isLoading = false;
  bool _hasError = false;
  bool _hasLoaded = false;
  List<dynamic> _channels = [];
  StreamSubscription? _inboxSub;
  StreamSubscription? _connSub;
  StreamSubscription? _readSub;
  StreamSubscription? _deliveredSub;

  /// Set by the inbox screen; needed to tell "I read it" from "they read it".
  String? currentUserId;
  
  ChatInboxProvider({ChatSocketService? socketService})
      : _socketService = socketService ?? ChatSocketService() {
    _initSocket();
  }

  int get totalUnreadCount => _totalUnreadCount;
  bool get isLoading => _isLoading;
  bool get hasError => _hasError;

  /// True once the inbox has loaded successfully at least once, so an empty
  /// list really means "no conversations" and not "never loaded".
  bool get hasLoaded => _hasLoaded;
  List<dynamic> get channels => List.unmodifiable(_channels);
  ChatSocketService get socketService => _socketService;

  void _initSocket() {
    _inboxSub = _socketService.onInboxUpdate.listen((data) {
      _handleInboxUpdate(data);
    });

    _readSub = _socketService.onRead.listen(_handleRead);
    _deliveredSub = _socketService.onDelivered.listen(_handleDelivered);

    _connSub = _socketService.onConnectionChanged.listen((connected) {
      if (connected) {
        fetchInbox();
      }
    });

    _socketService.connect();
  }

  Future<void> fetchInbox() async {
    final token = await ApiClient.getToken();
    if (token == null || token.trim().isEmpty) {
      // User is not logged in: skip authenticated network call
      _hasError = true;
      notifyListeners();
      return;
    }

    _isLoading = true;
    notifyListeners();
    
    try {
      final res = await ApiClient.get('/chat/channels');
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        _channels = body['data'] ?? [];
        _recalculateUnread();
        _hasError = false;
        _hasLoaded = true;
      } else {
        _hasError = true;
      }
    } catch (e) {
      _hasError = true;
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  void _recalculateUnread() {
    int total = 0;
    for (var ch in _channels) {
      total += (ch['unreadCount'] as num? ?? 0).toInt();
    }
    _totalUnreadCount = total;
  }

  int _indexOf(dynamic id) {
    final key = id?.toString();
    if (key == null) return -1;
    return _channels.indexWhere((c) => c['channelId']?.toString() == key);
  }

  static List<String> _ids(dynamic raw) => raw is List
      ? raw.map((e) => e is Map ? (e['_id'] ?? e['id']).toString() : e.toString()).toList()
      : <String>[];

  /// Someone read a direct conversation: if it was me (any device) the
  /// unread badge clears; if it was the other person my last message turns blue.
  void _handleRead(Map<String, dynamic> e) {
    final idx = _indexOf(e['conversationId']);
    if (idx == -1) return;
    final readerId = e['readerId']?.toString();
    if (readerId == null) return;
    final ch = _channels[idx];
    if (readerId == currentUserId) {
      ch['unreadCount'] = 0;
      _recalculateUnread();
    } else if (ch['lastMessage'] is Map) {
      final last = Map<String, dynamic>.from(ch['lastMessage']);
      last['readBy'] = {..._ids(last['readBy']), readerId}.toList();
      last['deliveredTo'] = {..._ids(last['deliveredTo']), readerId}.toList();
      ch['lastMessage'] = last;
    }
    notifyListeners();
  }

  void _handleDelivered(Map<String, dynamic> e) {
    final idx = _indexOf(e['conversationId']);
    final recipientId = e['recipientId']?.toString();
    if (idx == -1 || recipientId == null || recipientId == currentUserId) return;
    final ch = _channels[idx];
    if (ch['lastMessage'] is! Map) return;
    final last = Map<String, dynamic>.from(ch['lastMessage']);
    last['deliveredTo'] = {..._ids(last['deliveredTo']), recipientId}.toList();
    ch['lastMessage'] = last;
    notifyListeners();
  }

  void _handleInboxUpdate(Map<String, dynamic> data) {
    final channelId = data['channelId'] ?? data['conversationId'];
    final unreadDelta = (data['unreadDelta'] as num?)?.toInt() ?? 1;
    final lastMessage = data['lastMessage'];
    final seq = data['seq'];

    final idx = _indexOf(channelId);
    if (idx != -1) {
      _channels[idx]['unreadCount'] = (_channels[idx]['unreadCount'] as num? ?? 0).toInt() + unreadDelta;
      if (lastMessage != null) {
        _channels[idx]['lastMessage'] = lastMessage;
        _channels[idx]['lastMessageAt'] = lastMessage['createdAt'];
      }
      if (seq != null) {
        _channels[idx]['seq'] = seq;
      }
      
      // Resort by lastMessageAt desc
      int ts(dynamic v) => DateTime.tryParse(v?.toString() ?? '')?.millisecondsSinceEpoch ?? 0;
      _channels.sort((a, b) => ts(b['lastMessageAt']).compareTo(ts(a['lastMessageAt'])));
    } else {
      // New channel, re-fetch inbox
      fetchInbox();
      return;
    }
    
    _recalculateUnread();
    notifyListeners();
  }

  /// Opening a direct conversation. The chat screen also marks it read over
  /// the socket; this clears the badge instantly and covers a slow socket.
  Future<void> markConversationRead(String conversationId) async {
    final idx = _indexOf(conversationId);
    if (idx != -1) {
      _channels[idx]['unreadCount'] = 0;
      _recalculateUnread();
      notifyListeners();
    }
    try {
      await ApiClient.post('/chat/conversations/$conversationId/read', {});
    } catch (_) {}
  }

  Future<void> markChannelRead(String channelId, int seq) async {
    final idx = _indexOf(channelId);
    if (idx != -1) {
      _channels[idx]['unreadCount'] = 0;
      _recalculateUnread();
      notifyListeners();
    }

    // Call REST endpoint
    try {
      await ApiClient.post('/chat/channels/$channelId/read', {'seq': seq});
    } catch (_) {}

    // Emit socket event
    await _socketService.markChannelRead(channelId, seq);
  }

  void clear() {
    _channels = [];
    _totalUnreadCount = 0;
    _hasError = false;
    notifyListeners();
  }

  @override
  void dispose() {
    _inboxSub?.cancel();
    _connSub?.cancel();
    _readSub?.cancel();
    _deliveredSub?.cancel();
    super.dispose();
  }
}
