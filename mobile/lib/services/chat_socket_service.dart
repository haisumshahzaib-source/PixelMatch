import 'dart:async';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import 'package:audioplayers/audioplayers.dart';
import '../core/network/api_client.dart';
import '../config/api_config.dart';

Map<String, dynamic> _asMap(dynamic data) =>
    data is Map<String, dynamic> ? data : (data is Map ? Map<String, dynamic>.from(data) : <String, dynamic>{});

/// Centralized, single-instance Socket.IO service for PixelMatch.
///
/// Direct-chat events (see backend utils/conversationMessaging.js):
///   message_received        new message in a joined conversation room
///   conversation:read       someone read a conversation  -> blue ticks
///   conversation:delivered  recipient came online         -> grey double ticks
///   conversation:typing     the other side is typing
///   presence:update         a watched user went online/offline
///   inbox:update            last message / unread changed (user room)
///
/// Handles connection lifecycle, handshake auth, reconnection with exponential backoff,
/// app lifecycle transitions (pause/resume), and throttled location emissions.
class ChatSocketService with WidgetsBindingObserver {
  static final ChatSocketService _instance = ChatSocketService._internal();
  factory ChatSocketService() => _instance;
  static ChatSocketService get instance => _instance;

  io.Socket? _socket;
  final _messageController = StreamController<Map<String, dynamic>>.broadcast();
  final _connectionController = StreamController<bool>.broadcast();
  final _inboxUpdateController = StreamController<Map<String, dynamic>>.broadcast();
  final _feedUpdateController = StreamController<Map<String, dynamic>>.broadcast();
  final _paymentUpdateController = StreamController<Map<String, dynamic>>.broadcast();
  final _bookingUpdateController = StreamController<Map<String, dynamic>>.broadcast();
  final _notificationController = StreamController<Map<String, dynamic>>.broadcast();
  final _readController = StreamController<Map<String, dynamic>>.broadcast();
  final _deliveredController = StreamController<Map<String, dynamic>>.broadcast();
  final _typingController = StreamController<Map<String, dynamic>>.broadcast();
  final _presenceController = StreamController<Map<String, dynamic>>.broadcast();

  AudioPlayer? _audioPlayer;
  bool _isIntentionalDisconnect = false;
  bool _isObserverRegistered = false;

  // Location update throttling (30s interval or >= 500m distance change)
  DateTime? _lastLocationSentAt;
  double? _lastSentLat;
  double? _lastSentLng;

  /// The conversation currently open on screen. Messages for it don't chime:
  /// the user is already looking at them.
  String? activeConversationId;

  Stream<Map<String, dynamic>> get onMessage => _messageController.stream;
  Stream<bool> get onConnectionChanged => _connectionController.stream;
  Stream<Map<String, dynamic>> get onInboxUpdate => _inboxUpdateController.stream;
  /// The public photographer feed changed (profile edited, verified, new
  /// rating...). Carries ids only; refetch the feed to see it.
  Stream<Map<String, dynamic>> get onFeedUpdate => _feedUpdateController.stream;
  Stream<Map<String, dynamic>> get onPaymentUpdate => _paymentUpdateController.stream;

  /// A booking involving this user changed (created, accepted, cancelled, ...).
  Stream<Map<String, dynamic>> get onBookingUpdate => _bookingUpdateController.stream;

  /// A new in-app notification was created for this user.
  Stream<Map<String, dynamic>> get onNotification => _notificationController.stream;
  Stream<Map<String, dynamic>> get onRead => _readController.stream;
  Stream<Map<String, dynamic>> get onDelivered => _deliveredController.stream;
  Stream<Map<String, dynamic>> get onTyping => _typingController.stream;
  Stream<Map<String, dynamic>> get onPresence => _presenceController.stream;
  bool get isConnected => _socket?.connected ?? false;

  ChatSocketService._internal() {
    _registerLifecycleObserver();
  }

  void _registerLifecycleObserver() {
    if (!_isObserverRegistered) {
      WidgetsBinding.instance.addObserver(this);
      _isObserverRegistered = true;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.detached) {
      if (_socket != null && _socket!.connected) {
        debugPrint('[SOCKET LIFECYCLE] App backgrounded/detached -> disconnecting socket intentionally');
        disconnect();
      }
    } else if (state == AppLifecycleState.resumed) {
      _isIntentionalDisconnect = false;
      connect();
    }
  }

  Future<void>? _connecting;

  /// Connects (or returns the in-flight attempt). Several parts of the app call
  /// this at once (auth, inbox, chat screen); they all share one socket.
  Future<void> connect() {
    if (_socket != null && _socket!.connected) return Future.value();
    return _connecting ??= _connect().whenComplete(() => _connecting = null);
  }

  Future<void> _connect() async {
    final token = await ApiClient.getToken();
    if (token == null || token.trim().isEmpty) {
      debugPrint('[SOCKET] Skip connect: No token available (user not logged in)');
      return;
    }

    _isIntentionalDisconnect = false;
    final socketUrl = ApiConfig.rootUrl;
    debugPrint('[SOCKET] Connecting to $socketUrl...');

    // Clean up any stale socket instance to prevent duplicate connections or listeners
    if (_socket != null) {
      _cleanSocketListeners();
      _socket?.disconnect();
      _socket?.dispose();
      _socket = null;
    }

    // Resolve once the first connection attempt settles, so callers can
    // join rooms right after `await connect()`.
    final ready = Completer<void>();
    void settle() {
      if (!ready.isCompleted) ready.complete();
    }

    try {
      _socket = io.io(
        socketUrl,
        io.OptionBuilder()
            .setTransports(['websocket'])
            .disableAutoConnect()
            // A fresh manager per connect, so a re-login never reuses the
            // previous account's cached connection/auth.
            .enableForceNew()
            .setAuth({'token': token})
            .enableReconnection()
            .setReconnectionAttempts(5)
            .setReconnectionDelay(1000)
            .setReconnectionDelayMax(10000)
            .setTimeout(10000)
            .build(),
      );

      _socket!.onConnect((_) {
        debugPrint('[SOCKET] Connected successfully to $socketUrl (ID: ${_socket?.id})');
        _connectionController.add(true);
        settle();
      });

      _socket!.onDisconnect((reason) {
        debugPrint('[SOCKET] Disconnected, reason: $reason (intentional: $_isIntentionalDisconnect)');
        _connectionController.add(false);
      });

      _socket!.onConnectError((err) {
        if (!_isIntentionalDisconnect) {
          debugPrint('[SOCKET ERROR] Connection error: $err');
        }
        _connectionController.add(false);
        settle();
      });

      _socket!.onError((err) {
        if (!_isIntentionalDisconnect) {
          debugPrint('[SOCKET ERROR] General error: $err');
        }
      });

      _socket!.on('reconnect_attempt', (attempt) {
        debugPrint('[SOCKET] Reconnection attempt #$attempt of 5 (exponential backoff)');
      });

      _socket!.on('reconnect_failed', (_) {
        debugPrint('[SOCKET ERROR] Maximum reconnection attempts (5) reached. Reconnection halted.');
      });

      _socket!.on('message_received', (data) => _messageController.add(_asMap(data)));

      _socket!.on('inbox:update', (data) {
        final map = _asMap(data);
        // Only a real incoming message chimes (the sender also gets an update
        // with delta 0), and not when that chat is already open on screen.
        final isIncoming = ((map['unreadDelta'] as num?) ?? 0) > 0;
        final convId = map['conversationId']?.toString();
        if (isIncoming && (convId == null || convId != activeConversationId)) {
          _playNotificationSound();
        }
        _inboxUpdateController.add(map);
      });

      _socket!.on('conversation:read', (data) => _readController.add(_asMap(data)));
      _socket!.on('conversation:delivered', (data) => _deliveredController.add(_asMap(data)));
      _socket!.on('conversation:typing', (data) => _typingController.add(_asMap(data)));
      _socket!.on('presence:update', (data) => _presenceController.add(_asMap(data)));

      _socket!.on('feed:update', (data) => _feedUpdateController.add(_asMap(data)));
      _socket!.on('payment_update', (data) => _paymentUpdateController.add(_asMap(data)));
      _socket!.on('booking:update', (data) => _bookingUpdateController.add(_asMap(data)));
      _socket!.on('notification:new', (data) => _notificationController.add(_asMap(data)));

      _socket!.connect();
    } catch (e) {
      debugPrint('[SOCKET ERROR] Failed to initialize socket connection: $e');
      settle();
    }
    await ready.future.timeout(const Duration(seconds: 8), onTimeout: () {});
  }

  void _cleanSocketListeners() {
    if (_socket == null) return;
    _socket!.off('connect');
    _socket!.off('disconnect');
    _socket!.off('connect_error');
    _socket!.off('error');
    _socket!.off('reconnect_attempt');
    _socket!.off('reconnect_failed');
    _socket!.off('message_received');
    _socket!.off('inbox:update');
    _socket!.off('feed:update');
    _socket!.off('payment_update');
    _socket!.off('booking:update');
    _socket!.off('notification:new');
    _socket!.off('conversation:read');
    _socket!.off('conversation:delivered');
    _socket!.off('conversation:typing');
    _socket!.off('presence:update');
    _socket!.clearListeners();
  }

  /// Disconnects on purpose (e.g. app paused/backgrounded). Suppresses error logs and retry loops.
  void disconnect() {
    if (_socket == null) return;
    _isIntentionalDisconnect = true;
    _cleanSocketListeners();
    _socket?.disconnect();
    _connectionController.add(false);
  }

  /// Disconnects, clears all listeners, and releases socket instance (e.g. on user logout).
  void disconnectAndClear() {
    if (_socket == null) return;
    debugPrint('[SOCKET] Disconnecting and disposing socket (session cleared)');
    _isIntentionalDisconnect = true;
    _cleanSocketListeners();
    _socket?.disconnect();
    _socket?.dispose();
    _socket = null;
    _connectionController.add(false);
  }

  /// Sends throttled device location updates over the socket (only if connected).
  void sendLocationUpdate({
    required double latitude,
    required double longitude,
    String? city,
    bool force = false,
  }) {
    if (_socket == null || !_socket!.connected) {
      return;
    }

    final now = DateTime.now();
    if (!force && _lastLocationSentAt != null) {
      final elapsedSeconds = now.difference(_lastLocationSentAt!).inSeconds;
      if (elapsedSeconds < 30) {
        if (_lastSentLat != null && _lastSentLng != null) {
          final distanceMeters = Geolocator.distanceBetween(
            _lastSentLat!,
            _lastSentLng!,
            latitude,
            longitude,
          );
          if (distanceMeters < 500) {
            // Throttled: moved less than 500 meters within 30 seconds
            return;
          }
        } else {
          return;
        }
      }
    }

    _lastLocationSentAt = now;
    _lastSentLat = latitude;
    _lastSentLng = longitude;

    debugPrint('[SOCKET] Emitting location:update (lat: $latitude, lng: $longitude, city: $city)');
    _socket!.emit('location:update', {
      'latitude': latitude,
      'longitude': longitude,
      if (city != null) 'city': city,
      'timestamp': now.toIso8601String(),
    });
  }

  void _playNotificationSound() async {
    try {
      _audioPlayer ??= AudioPlayer();
      await _audioPlayer?.play(AssetSource('sounds/notification.mp3'));
    } catch (_) {
      // Audio errors ignored silently
    }
  }

  Future<Map<String, dynamic>> _emitWithAck(String event, Map<String, dynamic> payload) async {
    if (_socket == null || !_socket!.connected) {
      return {'success': false, 'message': 'Socket disconnected', 'offline': true};
    }
    final completer = Completer<Map<String, dynamic>>();
    _socket!.emitWithAck(event, payload, ack: (res) {
      if (completer.isCompleted) return;
      completer.complete(res is Map ? Map<String, dynamic>.from(res) : {'success': false, 'message': 'Unknown ack format'});
    });
    return completer.future.timeout(
      const Duration(seconds: 15),
      onTimeout: () => {'success': false, 'message': 'Timed out', 'offline': true},
    );
  }

  Future<Map<String, dynamic>> joinChannel(String bookingId, String channelType) =>
      _emitWithAck('join_channel', {'bookingId': bookingId, 'channelType': channelType});

  Future<Map<String, dynamic>> joinConversation(String conversationId) =>
      _emitWithAck('join_conversation', {'conversationId': conversationId});

  void leaveConversation(String conversationId) =>
      _socket?.emit('leave_conversation', {'conversationId': conversationId});

  Future<Map<String, dynamic>> sendMessage({
    required String bookingId,
    required String channelType,
    required String content,
    required String clientMessageId,
    String? messageType,
    Map<String, dynamic>? attachment,
  }) =>
      _emitWithAck('send_message', {
        'bookingId': bookingId,
        'channelType': channelType,
        'content': content,
        'clientMessageId': clientMessageId,
        if (messageType != null) 'messageType': messageType,
        if (attachment != null) 'attachment': attachment,
      });

  Future<Map<String, dynamic>> sendConversationMessage({
    required String conversationId,
    required String content,
    required String clientMessageId,
    String? messageType,
    Map<String, dynamic>? attachment,
  }) =>
      _emitWithAck('send_conversation_message', {
        'conversationId': conversationId,
        'content': content,
        'clientMessageId': clientMessageId,
        if (messageType != null) 'messageType': messageType,
        if (attachment != null) 'attachment': attachment,
      });

  /// Tell the other side we've seen everything (turns their ticks blue).
  void markConversationRead(String conversationId) =>
      _socket?.emit('conversation:read', {'conversationId': conversationId});

  void sendTyping(String conversationId, bool isTyping) =>
      _socket?.emit('conversation:typing', {'conversationId': conversationId, 'isTyping': isTyping});

  /// Subscribe to a user's online status; returns the current state.
  Future<Map<String, dynamic>> watchPresence(String userId) =>
      _emitWithAck('presence:watch', {'userId': userId});

  Future<void> markChannelRead(String channelId, int seq) async {
    if (_socket != null && _socket!.connected) {
      _socket!.emit('channel:read', {
        'channelId': channelId,
        'seq': seq,
      });
    }
  }

  void dispose() {
    if (_isObserverRegistered) {
      WidgetsBinding.instance.removeObserver(this);
      _isObserverRegistered = false;
    }
    disconnectAndClear();
    _messageController.close();
    _connectionController.close();
    _inboxUpdateController.close();
    _feedUpdateController.close();
    _paymentUpdateController.close();
    _bookingUpdateController.close();
    _notificationController.close();
    _readController.close();
    _deliveredController.close();
    _typingController.close();
    _presenceController.close();
    _audioPlayer?.dispose();
  }
}
