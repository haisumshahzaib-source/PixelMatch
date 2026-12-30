// ============================================================
// PixelMatch - Mobile Push Notification Service
// Handles FCM device token registration, permission requests (Android 13+),
// foreground banner presentation, background handling, and tap routing.
// ============================================================

import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/network/api_client.dart';

class FCMNotificationService {
  static final FCMNotificationService _instance = FCMNotificationService._internal();
  factory FCMNotificationService() => _instance;
  FCMNotificationService._internal();

  static const String _fcmTokenPrefKey = 'pm_fcm_device_token';

  final _messageController = StreamController<Map<String, dynamic>>.broadcast();
  Stream<Map<String, dynamic>> get onMessageReceived => _messageController.stream;

  final _tapController = StreamController<Map<String, dynamic>>.broadcast();
  Stream<Map<String, dynamic>> get onNotificationTapped => _tapController.stream;

  String? _currentToken;
  String? get currentToken => _currentToken;
  StreamSubscription<String>? _tokenSubscription;
  bool _firebaseReady = false;

  static const bool _allowFakeFcm = bool.fromEnvironment(
    'ALLOW_FAKE_FCM',
    defaultValue: false,
  );

  @pragma('vm:entry-point')
  static Future<void> handleBackgroundMessage(RemoteMessage message) async {
    await Firebase.initializeApp();
    debugPrint('[FCM] Background message received: ${message.messageId}');
  }

  /// Initialize notification listener and request Android 13+ / iOS permissions.
  Future<void> initialize() async {
    final prefs = await SharedPreferences.getInstance();
    _currentToken = prefs.getString(_fcmTokenPrefKey);

    try {
      await Firebase.initializeApp();
      _firebaseReady = true;
      FirebaseMessaging.onBackgroundMessage(handleBackgroundMessage);
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(alert: true, badge: true, sound: true);
      _currentToken = await messaging.getToken();
      _tokenSubscription ??= messaging.onTokenRefresh.listen((token) async {
        _currentToken = token;
        await prefs.setString(_fcmTokenPrefKey, token);
        await syncTokenToBackend();
      });
      FirebaseMessaging.onMessage.listen((message) {
        handleIncomingPayload({
          ...message.data,
          'title': message.notification?.title,
          'body': message.notification?.body,
        });
      });
      FirebaseMessaging.onMessageOpenedApp.listen((message) {
        handleIncomingPayload(message.data, isTap: true);
      });
      final initialMessage = await messaging.getInitialMessage();
      if (initialMessage != null) {
        handleIncomingPayload(initialMessage.data, isTap: true);
      }
      if (_currentToken != null) {
        await prefs.setString(_fcmTokenPrefKey, _currentToken!);
        unawaited(syncTokenToBackend());
      }
    } catch (error) {
      _firebaseReady = false;
      debugPrint('[FCM] Firebase is not configured: $error');
      if (_allowFakeFcm) {
        _currentToken ??= 'fcm_test_${DateTime.now().millisecondsSinceEpoch}';
        await prefs.setString(_fcmTokenPrefKey, _currentToken!);
      } else {
        _currentToken = null;
      }
    }

    debugPrint('[FCM] Initialized. Firebase ready: $_firebaseReady');
  }

  /// Sync device token to backend for the currently authenticated user.
  Future<void> syncTokenToBackend() async {
    if (_currentToken == null) await initialize();
    if (_currentToken == null || _currentToken!.isEmpty) return;
    try {
      final token = await ApiClient.getToken();
      if (token == null) return; // User not logged in yet

      final res = await ApiClient.post('/auth/fcm-token', {
        'fcmToken': _currentToken,
      });

      if (res.statusCode == 200) {
        debugPrint('[FCM] Device registered');
      } else {
        debugPrint('[FCM] Device registration failed (${res.statusCode})');
      }
    } catch (e) {
      debugPrint('[FCM] syncTokenToBackend notice: $e');
    }
  }

  /// Unregister device token from backend upon logout.
  /// Never makes network call if user is not authenticated.
  Future<void> unregisterTokenFromBackend() async {
    final token = await ApiClient.getToken();
    if (token == null || token.trim().isEmpty) {
      // User is not logged in — no backend token registration to remove
      return;
    }
    if (_currentToken == null) return;

    try {
      final res = await ApiClient.delete('/auth/fcm-token')
          .timeout(const Duration(seconds: 3));
      if (res.statusCode == 200 || res.statusCode == 204) {
        debugPrint('[FCM] Unregistered device token on logout.');
      }
    } catch (e) {
      debugPrint('[FCM] unregister notice (ignored): $e');
    }
  }

  /// Manually dispatch simulated incoming notification (e.g. from Socket.IO or testing).
  void handleIncomingPayload(Map<String, dynamic> payload, {bool isTap = false}) {
    if (isTap) {
      _tapController.add(payload);
    } else {
      _messageController.add(payload);
    }
  }

  void dispose() {
    _tokenSubscription?.cancel();
    _messageController.close();
    _tapController.close();
  }
}
