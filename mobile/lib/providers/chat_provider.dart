import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import '../services/chat_socket_service.dart';
import '../core/network/api_client.dart';

enum ChatConnectionState { connected, reconnecting, disconnected }

/// Lifecycle of one of *my* messages, WhatsApp-style:
///   sending → ⏱  sent → ✓  delivered → ✓✓ (grey)  read → ✓✓ (blue)  failed → ⚠ retry
enum MessageStatus { sending, sent, delivered, read, failed }

List<String> _idList(dynamic raw) {
  if (raw is! List) return const [];
  return raw
      .map((e) => e is Map ? (e['_id'] ?? e['id'] ?? '').toString() : e.toString())
      .where((s) => s.isNotEmpty)
      .toList();
}

class ChatMessageItem {
  final String id;
  final String clientMessageId;
  final String content;
  final String senderId;
  final String senderName;
  final String? senderAvatar;
  final int? seq;
  final DateTime createdAt;
  MessageStatus status;
  final String messageType;
  final String? attachmentUrl;
  final int? classificationCode;
  final String? batchId;
  final List<String> readBy;
  final List<String> deliveredTo;

  /// True once the server has stored it (has a real id, server clock createdAt).
  final bool isConfirmed;

  /// Local image bytes for an optimistic photo, shown until the upload lands.
  final Uint8List? localBytes;
  final String? localFileName;

  ChatMessageItem({
    required this.id,
    required this.clientMessageId,
    required this.content,
    required this.senderId,
    required this.senderName,
    this.senderAvatar,
    this.seq,
    required this.createdAt,
    this.status = MessageStatus.sent,
    this.messageType = 'text',
    this.attachmentUrl,
    this.classificationCode,
    this.batchId,
    this.readBy = const [],
    this.deliveredTo = const [],
    this.isConfirmed = true,
    this.localBytes,
    this.localFileName,
  });

  bool get isPending => !isConfirmed;
  bool get isImage => messageType == 'image';

  ChatMessageItem copyWith({
    DateTime? createdAt,
    int? seq,
    MessageStatus? status,
    List<String>? readBy,
    List<String>? deliveredTo,
  }) {
    return ChatMessageItem(
      id: id,
      clientMessageId: clientMessageId,
      content: content,
      senderId: senderId,
      senderName: senderName,
      senderAvatar: senderAvatar,
      seq: seq ?? this.seq,
      createdAt: createdAt ?? this.createdAt,
      status: status ?? this.status,
      messageType: messageType,
      attachmentUrl: attachmentUrl,
      classificationCode: classificationCode,
      batchId: batchId,
      readBy: readBy ?? this.readBy,
      deliveredTo: deliveredTo ?? this.deliveredTo,
      isConfirmed: isConfirmed,
      localBytes: localBytes,
      localFileName: localFileName,
    );
  }

  /// Receipt state derived from who has received/read it (1:1 chat: anyone but the sender).
  static MessageStatus receiptStatus(String senderId, List<String> readBy, List<String> deliveredTo) {
    if (readBy.any((id) => id != senderId)) return MessageStatus.read;
    if (deliveredTo.any((id) => id != senderId)) return MessageStatus.delivered;
    return MessageStatus.sent;
  }

  factory ChatMessageItem.fromJson(Map<String, dynamic> json, {MessageStatus? status}) {
    final sender = json['sender'];
    String sId = '';
    String sName = 'User';
    String? sAvatar;

    if (sender is Map) {
      sId = (sender['_id'] ?? sender['id'] ?? '').toString();
      sName = sender['fullName'] ?? sender['name'] ?? 'User';
      sAvatar = sender['avatar'];
    } else if (sender is String) {
      sId = sender;
    }

    final readBy = _idList(json['readBy']);
    final deliveredTo = _idList(json['deliveredTo']);
    final attachment = json['attachment'];

    return ChatMessageItem(
      id: (json['_id'] ?? json['id'] ?? json['clientMessageId'] ?? '').toString(),
      clientMessageId: (json['clientMessageId'] ?? json['_id'] ?? '').toString(),
      content: json['content'] ?? '',
      senderId: sId,
      senderName: sName,
      senderAvatar: sAvatar,
      seq: (json['seq'] as num?)?.toInt(),
      createdAt: json['createdAt'] != null
          ? DateTime.parse(json['createdAt'].toString())
          : DateTime.now(),
      status: status ?? receiptStatus(sId, readBy, deliveredTo),
      messageType: json['messageType'] ?? 'text',
      attachmentUrl: attachment is Map ? attachment['url'] as String? : null,
      classificationCode: attachment is Map && attachment['mlAnalysis'] is Map
          ? attachment['mlAnalysis']['classificationCode']
          : null,
      batchId: json['batchId'],
      readBy: readBy,
      deliveredTo: deliveredTo,
      isConfirmed: true,
    );
  }
}

class ChatProvider with ChangeNotifier {
  final ChatSocketService _socketService;

  String? _bookingId;
  String? _conversationId;
  String? _currentUserId;
  String? _partnerUserId;
  String _activeChannel = 'CLIENT'; // 'CLIENT' or 'TEAM'
  bool _isLoading = false;
  bool _hasError = false;
  bool _isReadOnly = false;
  bool _hasMoreHistory = true;
  bool _isLoadingMore = false;
  bool _disposed = false;
  ChatConnectionState _connectionState = ChatConnectionState.disconnected;

  // Partner presence / typing (direct conversations)
  bool _partnerOnline = false;
  DateTime? _partnerLastSeen;
  bool _partnerTyping = false;
  Timer? _typingTimeout;

  List<ChatMessageItem> _messages = [];
  final List<StreamSubscription> _subs = [];

  ChatProvider({ChatSocketService? socketService})
      : _socketService = socketService ?? ChatSocketService.instance;

  String? get bookingId => _bookingId;
  String? get conversationId => _conversationId;
  String get activeChannel => _activeChannel;
  bool get isLoading => _isLoading;
  bool get hasError => _hasError;
  bool get isReadOnly => _isReadOnly;
  bool get hasMoreHistory => _hasMoreHistory;
  ChatConnectionState get connectionState => _connectionState;
  List<ChatMessageItem> get messages => List.unmodifiable(_messages);
  bool get partnerOnline => _partnerOnline;
  DateTime? get partnerLastSeen => _partnerLastSeen;
  bool get partnerTyping => _partnerTyping;

  // Set when the server refuses a send because the photographer profile is
  // incomplete (code PROFILE_INCOMPLETE). The screen shows the setup guide.
  Map<String, dynamic>? _profileGate;
  String? _blockedText;
  Map<String, dynamic>? get profileGate => _profileGate;

  /// Returns the text that was blocked (to put back in the input) and clears the gate.
  String? consumeProfileGate() {
    final text = _blockedText;
    _profileGate = null;
    _blockedText = null;
    return text;
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  // ── Ordering ──────────────────────────────────────────────────────────────
  /// Total order used everywhere a list is shown:
  ///  1. stored messages first, by server createdAt, ties broken by seq, then id
  ///  2. still-pending (optimistic) messages after them, in the order I sent them
  /// Server timestamps all come from one clock, so a skewed phone clock can
  /// never move a message, and pending ones never jump above delivered ones.
  static int compareMessages(ChatMessageItem a, ChatMessageItem b) {
    if (a.isPending != b.isPending) return a.isPending ? 1 : -1;
    final t = a.createdAt.compareTo(b.createdAt);
    if (t != 0) return t;
    if (a.seq != null && b.seq != null && a.seq != b.seq) return a.seq!.compareTo(b.seq!);
    if (a.seq != null && b.seq == null) return 1;
    if (a.seq == null && b.seq != null) return -1;
    return a.id.compareTo(b.id);
  }

  void _sortMessages() => _messages.sort(compareMessages);

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  Future<void> initialize(
    String id, {
    String initialChannel = 'CLIENT',
    bool isConversation = false,
    String? currentUserId,
    String? partnerUserId,
  }) async {
    if (isConversation) {
      _conversationId = id;
      _bookingId = null;
    } else {
      _bookingId = id;
      _conversationId = null;
    }
    _currentUserId = currentUserId;
    _partnerUserId = partnerUserId;

    _activeChannel = initialChannel;
    _isLoading = true;
    _hasError = false;
    _notify();

    try {
      _setupSubscriptions();
      await _socketService.connect();
      _connectionState = _socketService.isConnected ? ChatConnectionState.connected : ChatConnectionState.disconnected;
      if (isConversation) {
        await _joinConversation(id);
        await _watchPartnerPresence();
      } else {
        await switchChannel(_activeChannel);
      }
    } catch (e) {
      _hasError = true;
      _isLoading = false;
      _notify();
    }
  }

  void _setupSubscriptions() {
    for (final s in _subs) {
      s.cancel();
    }
    _subs.clear();

    _subs.add(_socketService.onMessage.listen(_handleIncomingMessage));

    _subs.add(_socketService.onConnectionChanged.listen((connected) {
      if (connected) {
        final wasDisconnected = _connectionState != ChatConnectionState.connected;
        _connectionState = ChatConnectionState.connected;
        if (wasDisconnected) {
          // Re-join rooms after a drop and pull anything we missed.
          if (_conversationId != null) {
            _socketService.joinConversation(_conversationId!).then((_) => _catchupMissedMessages());
            _watchPartnerPresence();
          } else if (_bookingId != null) {
            _socketService.joinChannel(_bookingId!, _activeChannel).then((_) => _catchupMissedMessages());
          }
        }
      } else {
        _connectionState = ChatConnectionState.disconnected;
      }
      _notify();
    }));

    _subs.add(_socketService.onRead.listen((e) {
      if (e['conversationId']?.toString() != _conversationId) return;
      final readerId = e['readerId']?.toString();
      if (readerId == null || readerId == _currentUserId) return;
      var changed = false;
      for (var i = 0; i < _messages.length; i++) {
        final m = _messages[i];
        if (m.senderId == _currentUserId && m.isConfirmed && m.status != MessageStatus.read) {
          _messages[i] = m.copyWith(
            status: MessageStatus.read,
            readBy: {...m.readBy, readerId}.toList(),
            deliveredTo: {...m.deliveredTo, readerId}.toList(),
          );
          changed = true;
        }
      }
      if (changed) _notify();
    }));

    _subs.add(_socketService.onDelivered.listen((e) {
      if (e['conversationId']?.toString() != _conversationId) return;
      final recipientId = e['recipientId']?.toString();
      if (recipientId == null || recipientId == _currentUserId) return;
      var changed = false;
      for (var i = 0; i < _messages.length; i++) {
        final m = _messages[i];
        if (m.senderId == _currentUserId && m.isConfirmed && m.status == MessageStatus.sent) {
          _messages[i] = m.copyWith(
            status: MessageStatus.delivered,
            deliveredTo: {...m.deliveredTo, recipientId}.toList(),
          );
          changed = true;
        }
      }
      if (changed) _notify();
    }));

    _subs.add(_socketService.onTyping.listen((e) {
      if (e['conversationId']?.toString() != _conversationId) return;
      if (e['userId']?.toString() == _currentUserId) return;
      _partnerTyping = e['isTyping'] == true;
      _typingTimeout?.cancel();
      if (_partnerTyping) {
        // Safety net in case the "stopped typing" event is lost
        _typingTimeout = Timer(const Duration(seconds: 5), () {
          _partnerTyping = false;
          _notify();
        });
      }
      _notify();
    }));

    _subs.add(_socketService.onPresence.listen((e) {
      if (_partnerUserId == null || e['userId']?.toString() != _partnerUserId) return;
      _partnerOnline = e['online'] == true;
      if (!_partnerOnline) {
        _partnerTyping = false;
        _partnerLastSeen = DateTime.tryParse(e['lastSeen']?.toString() ?? '')?.toLocal() ?? DateTime.now();
      }
      _notify();
    }));
  }

  Future<void> _watchPartnerPresence() async {
    if (_partnerUserId == null) return;
    final res = await _socketService.watchPresence(_partnerUserId!);
    if (res['success'] == true) {
      _partnerOnline = res['online'] == true;
      _notify();
    }
  }

  Future<void> switchChannel(String channelType) async {
    if (_bookingId == null) return;

    _activeChannel = channelType;
    _isLoading = true;
    _hasError = false;
    _messages = [];
    _notify();

    try {
      final joinAck = await _socketService.joinChannel(_bookingId!, channelType);
      if (joinAck['success'] == true) {
        _isReadOnly = joinAck['readOnly'] == true;
        _connectionState = ChatConnectionState.connected;
      } else if (joinAck['status'] == 404) {
        _hasError = true;
        _isLoading = false;
        _notify();
        return;
      }
      await fetchHistory();
    } catch (e) {
      _hasError = true;
    } finally {
      _isLoading = false;
      _notify();
    }
  }

  Future<void> _joinConversation(String convId) async {
    _socketService.activeConversationId = convId;
    _isLoading = true;
    _hasError = false;
    _messages = [];
    _notify();

    try {
      final joinAck = await _socketService.joinConversation(convId);
      if (joinAck['success'] == true) {
        _isReadOnly = joinAck['readOnly'] == true;
        _connectionState = ChatConnectionState.connected;
      } else if (joinAck['status'] == 404) {
        _hasError = true;
        _isLoading = false;
        _notify();
        return;
      }
      await fetchHistory();
      if (joinAck['success'] != true) {
        // Socket unavailable: still mark read over REST so the sender's ticks turn blue.
        ApiClient.post('/chat/conversations/$convId/read', {});
      }
    } catch (e) {
      _hasError = true;
    } finally {
      _isLoading = false;
      _notify();
    }
  }

  static const int _pageSize = 50;

  Future<void> fetchHistory({bool isLoadMore = false}) async {
    if (_bookingId == null && _conversationId == null) return;
    if (isLoadMore && (_isLoadingMore || !_hasMoreHistory)) return;
    _isLoadingMore = isLoadMore;

    try {
      String url;
      if (_conversationId != null) {
        url = '/chat/messages/$_conversationId?limit=$_pageSize';
        if (isLoadMore) {
          final oldest = _messages.where((m) => m.isConfirmed).toList();
          if (oldest.isEmpty) return;
          url += '&before=${Uri.encodeComponent(oldest.first.createdAt.toUtc().toIso8601String())}';
        }
      } else {
        url = '/chat/bookings/$_bookingId/channels/$_activeChannel/messages?limit=30';
        if (isLoadMore && _messages.isNotEmpty) {
          final oldestSeq = _messages.firstWhere((m) => m.seq != null, orElse: () => _messages.first).seq;
          if (oldestSeq != null) url += '&before=$oldestSeq';
        }
      }

      final res = await ApiClient.get(url);
      if (res.statusCode != 200) return;
      final body = jsonDecode(res.body);
      final List list = body['data'] ?? [];
      final fetched = list.map((item) => ChatMessageItem.fromJson(Map<String, dynamic>.from(item))).toList();

      if (_conversationId != null && fetched.length < _pageSize) _hasMoreHistory = false;

      if (isLoadMore) {
        if (fetched.isEmpty) {
          _hasMoreHistory = false;
        } else {
          for (var msg in fetched.reversed) {
            final exists = _messages.any((m) => 
                (m.id.isNotEmpty && m.id == msg.id) || 
                (m.clientMessageId.isNotEmpty && m.clientMessageId == msg.clientMessageId)
            );
            if (!exists) {
              _messages.insert(0, msg);
            }
          }
        }
      } else {
        // Keep any optimistic messages still in flight
        final pending = _messages.where((m) => m.isPending).toList();
        _messages = [...fetched, ...pending.where((p) => !fetched.any((f) => f.clientMessageId == p.clientMessageId))];
      }
      _sortMessages();
    } finally {
      _isLoadingMore = false;
      _notify();
    }
  }

  Future<void> _catchupMissedMessages() async {
    if (_bookingId == null && _conversationId == null) return;

    if (_conversationId != null) {
      final res = await ApiClient.get('/chat/messages/$_conversationId?limit=$_pageSize');
      if (res.statusCode != 200) return;
      final List list = jsonDecode(res.body)['data'] ?? [];
      for (final item in list) {
        _mergeServerMessage(ChatMessageItem.fromJson(Map<String, dynamic>.from(item)));
      }
      _sortMessages();
      _notify();
      if (list.isNotEmpty) _socketService.markConversationRead(_conversationId!);
      return;
    }

    if (_messages.isEmpty) return;
    final latestSeq = _messages.lastWhere((m) => m.seq != null, orElse: () => _messages.last).seq;
    if (latestSeq == null) return;
    final res = await ApiClient.get('/chat/bookings/$_bookingId/channels/$_activeChannel/messages?lastSeq=$latestSeq');
    if (res.statusCode != 200) return;
    final List list = jsonDecode(res.body)['data'] ?? [];
    for (final item in list) {
      _mergeServerMessage(ChatMessageItem.fromJson(Map<String, dynamic>.from(item)));
    }
    _sortMessages();
    _notify();
  }

  /// Insert or replace by id / clientMessageId, never losing a known seq
  /// and never downgrading a receipt we already saw (read stays read).
  void _mergeServerMessage(ChatMessageItem msg) {
    final index = _messages.indexWhere((m) => m.id == msg.id || m.clientMessageId == msg.clientMessageId);
    if (index == -1) {
      _messages.add(msg);
      return;
    }
    final existing = _messages[index];
    var merged = msg;
    if (existing.seq != null && msg.seq == null) merged = merged.copyWith(seq: existing.seq);
    if (existing.isConfirmed && existing.status.index > merged.status.index && existing.status != MessageStatus.failed) {
      merged = merged.copyWith(status: existing.status, readBy: existing.readBy, deliveredTo: existing.deliveredTo);
    }
    _messages[index] = merged;
  }

  String _newClientId(String prefix) => '${prefix}_${DateTime.now().microsecondsSinceEpoch}_${_messages.length}';

  // ── Sending ───────────────────────────────────────────────────────────────
  Future<void> sendMessage(String text, {String? senderId, String? senderName, String messageType = 'text', Map<String, dynamic>? attachment, String? clientMessageId}) async {
    if ((_bookingId == null && _conversationId == null) || _isReadOnly) return;
    if (messageType == 'text' && text.trim().isEmpty) return;

    final trimmed = text.trim();
    final clientMsgId = clientMessageId ?? _newClientId('m');

    _messages.add(ChatMessageItem(
      id: clientMsgId,
      clientMessageId: clientMsgId,
      content: trimmed,
      senderId: senderId ?? _currentUserId ?? 'current_user',
      senderName: senderName ?? 'You',
      createdAt: DateTime.now(),
      status: MessageStatus.sending,
      messageType: messageType,
      attachmentUrl: attachment?['url'],
      isConfirmed: false,
    ));
    _sortMessages();
    _notify();

    await _deliver(clientMsgId, trimmed, messageType: messageType, attachment: attachment);
  }

  /// Sends (or re-sends) a message already in the list as pending.
  /// Uses the socket; falls back to REST when the socket is down. Both paths
  /// are idempotent on clientMessageId, so a retry never duplicates.
  Future<void> _deliver(String clientMsgId, String content, {String messageType = 'text', Map<String, dynamic>? attachment}) async {
    Map<String, dynamic> res;
    try {
      if (_conversationId != null) {
        res = await _socketService.sendConversationMessage(
          conversationId: _conversationId!,
          content: content,
          clientMessageId: clientMsgId,
          messageType: messageType,
          attachment: attachment,
        );
        if (res['offline'] == true) {
          final http = await ApiClient.post('/chat/messages', {
            'conversationId': _conversationId,
            'content': content,
            'clientMessageId': clientMsgId,
            'messageType': messageType,
            if (attachment != null) 'attachment': attachment,
          });
          res = jsonDecode(http.body) as Map<String, dynamic>;
        }
      } else {
        res = await _socketService.sendMessage(
          bookingId: _bookingId!,
          channelType: _activeChannel,
          content: content,
          clientMessageId: clientMsgId,
          messageType: messageType,
          attachment: attachment,
        );
      }
    } catch (e) {
      res = {'success': false, 'message': e.toString()};
    }

    final index = _messages.indexWhere((m) => m.clientMessageId == clientMsgId);
    if (res['success'] == true && res['data'] is Map) {
      final stored = ChatMessageItem.fromJson(Map<String, dynamic>.from(res['data']));
      if (index != -1) {
        _messages[index] = stored;
      } else {
        _mergeServerMessage(stored);
      }
    } else if (res['code'] == 'PROFILE_INCOMPLETE') {
      // Not a delivery failure: the photographer has to finish their profile.
      // Drop the bubble and hand the text + checklist to the screen.
      if (index != -1) _messages.removeAt(index);
      if (messageType == 'text') _blockedText = content;
      _profileGate = res['completeness'] is Map
          ? Map<String, dynamic>.from(res['completeness'] as Map)
          : <String, dynamic>{};
    } else if (index != -1) {
      _messages[index].status = MessageStatus.failed;
    }
    _sortMessages();
    _notify();
  }

  Future<void> retrySendMessage(ChatMessageItem failedMsg) async {
    if ((_bookingId == null && _conversationId == null) || _isReadOnly) return;
    final index = _messages.indexWhere((m) => m.clientMessageId == failedMsg.clientMessageId);
    if (index == -1) return;

    _messages[index].status = MessageStatus.sending;
    _notify();

    if (failedMsg.isImage && failedMsg.attachmentUrl == null && failedMsg.localBytes != null) {
      await _uploadAndSendImage(failedMsg.clientMessageId, failedMsg.localBytes!, failedMsg.localFileName ?? 'photo.jpg');
      return;
    }
    await _deliver(
      failedMsg.clientMessageId,
      failedMsg.content,
      messageType: failedMsg.messageType,
      attachment: failedMsg.attachmentUrl != null ? {'url': failedMsg.attachmentUrl} : null,
    );
  }

  /// Progress while a photographer's photos are classified before sending
  /// (null when no sort is running).
  ({int done, int total})? _photoSort;
  ({int done, int total})? get photoSort => _photoSort;

  /// Sends photos: each one shows instantly from local bytes, uploads, then is
  /// sent as an image message. Normally in the order they were picked.
  ///
  /// With [sortForDelivery] (a photographer sending 2+ photos) every photo is
  /// uploaded and classified first, then they are sent in album delivery order
  /// (solo half, solo full, couple half, couple full, then anything unsorted),
  /// keeping the picked order within each group. The order comes from the
  /// server (deliverySort.rank). A photo that cannot be classified is still
  /// sent, last; one that fails to upload shows Retry like any other.
  Future<void> sendImages(List<({Uint8List bytes, String name})> images,
      {String? senderId, bool sortForDelivery = false}) async {
    if ((_bookingId == null && _conversationId == null) || _isReadOnly || images.isEmpty) return;
    final ids = <String>[];
    final base = DateTime.now();
    for (var i = 0; i < images.length; i++) {
      final img = images[i];
      final id = _newClientId('img');
      ids.add(id);
      _messages.add(ChatMessageItem(
        id: id,
        clientMessageId: id,
        content: '',
        senderId: senderId ?? _currentUserId ?? 'current_user',
        senderName: 'You',
        // Distinct times keep the pending bubbles in a stable order.
        createdAt: base.add(Duration(milliseconds: i)),
        status: MessageStatus.sending,
        messageType: 'image',
        isConfirmed: false,
        localBytes: img.bytes,
        localFileName: img.name,
      ));
    }
    _sortMessages();
    _notify();
    if (sortForDelivery && images.length > 1) {
      await _sendSortedForDelivery(ids, images);
      return;
    }
    // Sequential on purpose: send order == pick order == display order.
    for (var i = 0; i < images.length; i++) {
      await _uploadAndSendImage(ids[i], images[i].bytes, images[i].name);
    }
  }

  static const _unsortedRank = 1 << 20;

  Future<void> _sendSortedForDelivery(List<String> ids, List<({Uint8List bytes, String name})> images) async {
    final n = images.length;
    final uploads = List<Map<String, dynamic>?>.filled(n, null);
    final ranks = List<int>.filled(n, _unsortedRank);
    _photoSort = (done: 0, total: n);
    _notify();
    try {
      // One at a time: the vision model's plan allows only a few photos a
      // minute, and the server waits out its rate limit per photo.
      var next = 0;
      Future<void> worker() async {
        while (next < n) {
          final i = next++;
          final data = await _uploadImage(ids[i], images[i].bytes, images[i].name, classify: true);
          if (data != null) {
            uploads[i] = data;
            final sort = data['deliverySort'];
            final rank = sort is Map ? sort['rank'] : null;
            if (rank is int && rank >= 0) ranks[i] = rank;
          }
          final p = _photoSort;
          if (p != null) _photoSort = (done: p.done + 1, total: p.total);
          _notify();
        }
      }
      await worker();
    } finally {
      _photoSort = null;
    }

    // Stable: same group keeps the picked order.
    final order = [for (var i = 0; i < n; i++) if (uploads[i] != null) i]
      ..sort((a, b) => ranks[a] != ranks[b] ? ranks[a].compareTo(ranks[b]) : a.compareTo(b));
    _reorderPending([for (final i in order) ids[i]]);
    _notify();

    // Sequential on purpose: the server stamps each message as it arrives.
    for (final i in order) {
      if (!_messages.any((m) => m.clientMessageId == ids[i])) continue; // removed meanwhile
      await _deliver(ids[i], '', messageType: 'image', attachment: _imageAttachment(uploads[i]!, images[i].name, images[i].bytes.length));
    }
  }

  /// Gives these pending bubbles their own time slots in the new order, so the
  /// sender sees the photos the way the other person will receive them.
  void _reorderPending(List<String> clientIds) {
    final positions = <int>[];
    for (final id in clientIds) {
      final index = _messages.indexWhere((m) => m.clientMessageId == id && m.isPending);
      if (index != -1) positions.add(index);
    }
    if (positions.length < 2) return;
    final items = [for (final p in positions) _messages[p]];
    final slots = [for (final m in items) m.createdAt]..sort();
    final byId = {for (final m in items) m.clientMessageId: m};
    final ordered = [for (final id in clientIds) if (byId[id] != null) byId[id]!];
    for (var k = 0; k < ordered.length; k++) {
      final index = _messages.indexWhere((m) => m.clientMessageId == ordered[k].clientMessageId);
      _messages[index] = ordered[k].copyWith(createdAt: slots[k]);
    }
    _sortMessages();
  }

  Map<String, dynamic> _imageAttachment(Map<String, dynamic> data, String fileName, int size) => {
        'url': data['url'],
        'publicId': data['publicId'],
        'fileName': fileName,
        'fileSize': data['bytes'] ?? size,
      };

  /// Kept for existing callers: one image.
  Future<void> sendImage(List<int> fileBytes, String fileName, {String? senderId, String? senderName, String? batchId, String? clientMessageId}) =>
      sendImages([(bytes: Uint8List.fromList(fileBytes), name: fileName)], senderId: senderId);

  Future<void> _uploadAndSendImage(String clientMsgId, Uint8List bytes, String fileName) async {
    final data = await _uploadImage(clientMsgId, bytes, fileName);
    if (data == null) return;
    await _deliver(clientMsgId, '', messageType: 'image', attachment: _imageAttachment(data, fileName, bytes.length));
  }

  /// Uploads one photo. Returns the server's data, or null after marking the
  /// bubble failed (or removing it when the profile gate refuses).
  Future<Map<String, dynamic>?> _uploadImage(String clientMsgId, Uint8List bytes, String fileName, {bool classify = false}) async {
    try {
      final fields = <String, String>{'clientMessageId': clientMsgId};
      if (classify) fields['classify'] = 'true';
      if (_conversationId != null) {
        fields['conversationId'] = _conversationId!;
      } else if (_bookingId != null) {
        fields['bookingId'] = _bookingId!;
        fields['channelType'] = _activeChannel;
      }
      final res = await ApiClient.multipartPostBytes(
        '/chat/upload-image',
        fileField: 'image',
        fileBytes: bytes,
        fileName: fileName,
        fields: fields,
        // Classifying can wait out the vision model's rate limit (the server
        // gives up after 45 s and sends the photo unsorted), plus the upload.
        timeout: classify ? const Duration(seconds: 90) : null,
      );
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 201 && body['data'] is Map && body['data']['url'] != null) {
        return Map<String, dynamic>.from(body['data']);
      }
      if (body['code'] == 'PROFILE_INCOMPLETE') {
        _messages.removeWhere((m) => m.clientMessageId == clientMsgId);
        _profileGate = body['completeness'] is Map
            ? Map<String, dynamic>.from(body['completeness'] as Map)
            : <String, dynamic>{};
        _notify();
        return null;
      }
      throw Exception(body['message'] ?? 'Upload failed');
    } catch (e) {
      final index = _messages.indexWhere((m) => m.clientMessageId == clientMsgId);
      if (index != -1) _messages[index].status = MessageStatus.failed;
      _notify();
      return null;
    }
  }

  // ── Typing ────────────────────────────────────────────────────────────────
  bool _iAmTyping = false;
  Timer? _myTypingTimer;

  /// Call on every keystroke; emits start once and stop after 2.5s idle.
  void onComposerChanged(String text) {
    if (_conversationId == null) return;
    if (text.trim().isEmpty) {
      _stopTyping();
      return;
    }
    if (!_iAmTyping) {
      _iAmTyping = true;
      _socketService.sendTyping(_conversationId!, true);
    }
    _myTypingTimer?.cancel();
    _myTypingTimer = Timer(const Duration(milliseconds: 2500), _stopTyping);
  }

  void _stopTyping() {
    _myTypingTimer?.cancel();
    if (_iAmTyping && _conversationId != null) {
      _socketService.sendTyping(_conversationId!, false);
    }
    _iAmTyping = false;
  }

  Future<bool> clearChat() async {
    try {
      final body = <String, dynamic>{};
      if (_conversationId != null) {
        body['conversationId'] = _conversationId;
      } else if (_bookingId != null && _activeChannel.isNotEmpty) {
        body['bookingId'] = _bookingId;
        body['channelType'] = _activeChannel;
      } else {
        return false;
      }

      final res = await ApiClient.post('/chat/clear', body);
      if (res.statusCode == 200) {
        _messages.clear();
        _notify();
        return true;
      }
    } catch (e) {
      // Handle error
    }
    return false;
  }

  void _handleIncomingMessage(Map<String, dynamic> data) {
    // Only messages for the chat this screen shows
    if (_conversationId != null) {
      final conv = data['conversation'];
      final convId = conv is Map ? conv['_id']?.toString() : conv?.toString();
      if (convId != _conversationId) return;
    } else if (_bookingId != null) {
      final booking = data['booking'];
      final bId = booking is Map ? booking['_id']?.toString() : booking?.toString();
      if (bId != null && bId != _bookingId) return;
      final ch = data['channelType']?.toString();
      if (ch != null && ch != _activeChannel) return;
    }

    final msg = ChatMessageItem.fromJson(data);
    _mergeServerMessage(msg);
    _sortMessages();

    final fromPartner = msg.senderId.isNotEmpty && msg.senderId != _currentUserId;
    if (fromPartner) {
      _partnerTyping = false;
      // The chat is open on screen: they've seen it → sender's ticks go blue.
      if (_conversationId != null) _socketService.markConversationRead(_conversationId!);
    }
    _notify();
  }

  @override
  void dispose() {
    _disposed = true;
    _stopTyping();
    _typingTimeout?.cancel();
    for (final s in _subs) {
      s.cancel();
    }
    if (_conversationId != null) {
      _socketService.leaveConversation(_conversationId!);
      if (_socketService.activeConversationId == _conversationId) _socketService.activeConversationId = null;
    }
    // The socket is app-wide (shared singleton): never dispose it here.
    super.dispose();
  }
}
