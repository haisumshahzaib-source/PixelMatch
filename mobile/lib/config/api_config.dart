import 'package:flutter/foundation.dart';

/// Centralized API and Backend Network Configuration for PixelMatch Mobile.
///
/// Supports build-time configuration via `--dart-define=API_BASE_URL=...`
/// Defaults to the developer's computer LAN IP on physical devices,
/// localhost on web, and provides the Android emulator host (10.0.2.2).
class ApiConfig {
  static const String port = '5000';
  static const String emulatorHost = '10.0.2.2';

  /// Compile-time override passed via `--dart-define=API_BASE_URL=http://...`
  static const String _envBaseUrl = String.fromEnvironment('API_BASE_URL');

  /// Base API endpoint ending in `/api/v1`
  static String get baseUrl {
    if (!kDebugMode && _envBaseUrl.isEmpty) {
      throw StateError(
          'Release builds require --dart-define=API_BASE_URL=https://...');
    }
    if (_envBaseUrl.isNotEmpty) {
      final normalized = _normalizeBaseUrl(_envBaseUrl);
      // Plain HTTP is allowed only for this machine (local testing of a built app).
      final isLoopback = RegExp(r'^http://(localhost|127\.0\.0\.1)(:\d+)?/').hasMatch(normalized);
      if (!kDebugMode && !normalized.startsWith('https://') && !isLoopback) {
        throw StateError('Release API_BASE_URL must use HTTPS.');
      }
      return normalized;
    }

    if (kIsWeb) {
      return 'http://localhost:$port/api/v1';
    }

    // Default for local development with adb reverse tcp:5000 tcp:5000
    return 'http://127.0.0.1:$port/api/v1';
  }

  /// Root host URL without the `/api/v1` or `/api` path suffix
  /// (used for WebSockets and OAuth redirects)
  static String get rootUrl {
    var base = baseUrl.trim();
    while (base.endsWith('/')) {
      base = base.substring(0, base.length - 1);
    }
    if (base.endsWith('/api/v1')) {
      return base.substring(0, base.length - '/api/v1'.length);
    }
    if (base.endsWith('/api')) {
      return base.substring(0, base.length - '/api'.length);
    }
    return base;
  }

  /// Android emulator loopback base URL
  static String get emulatorBaseUrl => 'http://$emulatorHost:$port/api/v1';

  /// Normalize URL to ensure it has no trailing slash and includes `/api/v1`
  static String _normalizeBaseUrl(String url) {
    var trimmed = url.trim();
    while (trimmed.endsWith('/')) {
      trimmed = trimmed.substring(0, trimmed.length - 1);
    }
    final parsed = Uri.tryParse(trimmed);
    if (parsed == null || !parsed.hasScheme || parsed.host.isEmpty) {
      throw StateError('API_BASE_URL must be a valid absolute URL.');
    }
    if (!trimmed.endsWith('/api/v1')) {
      trimmed = '$trimmed/api/v1';
    }
    return trimmed;
  }
}
