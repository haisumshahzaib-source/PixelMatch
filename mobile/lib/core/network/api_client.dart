import 'dart:convert';
import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../config/api_config.dart';

class ApiClient {
  static final _onUnauthorizedController = StreamController<void>.broadcast();
  static Stream<void> get onUnauthorized => _onUnauthorizedController.stream;

  /// Centralized API Base URL (defaults to workstation LAN IP or --dart-define)
  static String get baseUrl => ApiConfig.baseUrl;

  /// Converts API media URLs into URLs reachable by the current client.
  /// Development uploads may contain the backend machine's LAN/container
  /// address; the API root is the reliable route when using adb reverse.
  static String mediaUrl(String? value) {
    final raw = value?.trim() ?? '';
    if (raw.isEmpty) return '';
    final parsed = Uri.tryParse(raw);
    if (raw.startsWith('/')) return '${ApiConfig.rootUrl}$raw';
    if (parsed == null || !parsed.hasScheme || parsed.host.isEmpty) return raw;
    if (parsed.path.contains('/uploads/')) {
      return '${ApiConfig.rootUrl}${parsed.path}${parsed.hasQuery ? '?${parsed.query}' : ''}';
    }
    return raw;
  }

  static const String tokenKey = 'pm_access_token';
  static const String refreshTokenKey = 'pm_refresh_token';
  static const String userKey  = 'pm_user_profile';

  static const _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
  );

  /// Securely retrieve access token using hardware-backed keystore/keychain
  static Future<String?> getToken() async {
    try {
      final secureToken = await _secureStorage.read(key: tokenKey);
      if (secureToken != null) return secureToken;

      // Migration fallback from legacy unencrypted SharedPreferences
      final prefs = await SharedPreferences.getInstance();
      final legacy = prefs.getString(tokenKey);
      if (legacy != null) {
        await _secureStorage.write(key: tokenKey, value: legacy);
        await prefs.remove(tokenKey);
        return legacy;
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SecureStorage] Fallback read due to: $e');
      }
      final prefs = await SharedPreferences.getInstance();
      return prefs.getString(tokenKey);
    }
    return null;
  }

  /// Securely retrieve refresh token
  static Future<String?> getRefreshToken() async {
    try {
      return await _secureStorage.read(key: refreshTokenKey);
    } catch (_) {
      return null;
    }
  }

  /// Securely persist session tokens in FlutterSecureStorage
  static Future<void> saveSession(String token, Map<String, dynamic> user, {String? refreshToken}) async {
    try {
      await _secureStorage.write(key: tokenKey, value: token);
      if (refreshToken != null) {
        await _secureStorage.write(key: refreshTokenKey, value: refreshToken);
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SecureStorage] Write error: $e');
      }
      // Non-keystore fallback
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(tokenKey, token);
    }

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(userKey, jsonEncode(user));
  }

  /// Clear tokens and user session securely
  static Future<void> clearSession() async {
    try {
      await _secureStorage.delete(key: tokenKey);
      await _secureStorage.delete(key: refreshTokenKey);
    } catch (_) {}

    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(tokenKey);
    await prefs.remove(refreshTokenKey);
    await prefs.remove(userKey);
  }

  static Future<Map<String, String>> _headers() async {
    final token = await getToken();
    return {
      'Content-Type' : 'application/json',
      'Accept'        : 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  /// Redact sensitive keys from log output to prevent leakage in release/device logs
  static Map<String, dynamic> _sanitizeForLog(Map<String, dynamic> body) {
    final sanitized = Map<String, dynamic>.from(body);
    const sensitiveKeys = ['password', 'confirmPassword', 'currentPassword', 'newPassword', 'token', 'refreshToken', 'otp'];
    for (final k in sensitiveKeys) {
      if (sanitized.containsKey(k)) {
        sanitized[k] = '***REDACTED***';
      }
    }
    return sanitized;
  }

  static const List<String> _excludedFrom401Handling = [
    '/auth/login',
    '/auth/logout',
    '/auth/fcm-token',
    '/auth/google',
  ];

  static void _handle401(String url) async {
    // Do not trigger global logout on authentication or token exchange endpoints
    for (final excluded in _excludedFrom401Handling) {
      if (url.contains(excluded)) {
        return;
      }
    }

    // Do nothing if no token exists (user is not logged in)
    final token = await getToken();
    if (token == null || token.trim().isEmpty) {
      return;
    }

    // Token existed but was rejected as unauthorized -> trigger session expiration
    _onUnauthorizedController.add(null);
  }

  static http.Response _handleResponse(http.Response res, String url) {
    final bodyPreview = res.body.length > 500 ? '${res.body.substring(0, 500)}... (truncated)' : res.body;
    if (res.statusCode >= 400) {
      if (kDebugMode) {
        debugPrint('[API ERROR] $url returned ${res.statusCode} | body: $bodyPreview');
      }
      if (res.statusCode == 401) {
        _handle401(url);
      }
    } else {
      if (kDebugMode) {
        debugPrint('[API SUCCESS] $url (${res.statusCode}) | body: $bodyPreview');
      }
    }
    return res;
  }

  static const _timeout = Duration(seconds: 15);

  static Future<http.Response> get(String endpoint) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    if (kDebugMode) {
      debugPrint('[API GET] $uri');
    }
    try {
      final res = await http.get(uri, headers: await _headers()).timeout(_timeout);
      return _handleResponse(res, uri.toString());
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[API EXCEPTION] GET $uri failed: $e');
      }
      rethrow;
    }
  }

  static Future<http.Response> post(String endpoint, Map<String, dynamic> body) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    if (kDebugMode) {
      debugPrint('[API POST] $uri | body: ${_sanitizeForLog(body)}');
    }
    try {
      final res = await http.post(uri, headers: await _headers(), body: jsonEncode(body)).timeout(_timeout);
      return _handleResponse(res, uri.toString());
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[API EXCEPTION] POST $uri failed: $e');
      }
      rethrow;
    }
  }

  static Future<http.Response> put(String endpoint, Map<String, dynamic> body) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    if (kDebugMode) {
      debugPrint('[API PUT] $uri | body: ${_sanitizeForLog(body)}');
    }
    try {
      final res = await http.put(uri, headers: await _headers(), body: jsonEncode(body)).timeout(_timeout);
      return _handleResponse(res, uri.toString());
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[API EXCEPTION] PUT $uri failed: $e');
      }
      rethrow;
    }
  }

  static Future<http.Response> patch(String endpoint, Map<String, dynamic> body) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    if (kDebugMode) {
      debugPrint('[API PATCH] $uri | body: ${_sanitizeForLog(body)}');
    }
    try {
      final res = await http.patch(uri, headers: await _headers(), body: jsonEncode(body)).timeout(_timeout);
      return _handleResponse(res, uri.toString());
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[API EXCEPTION] PATCH $uri failed: $e');
      }
      rethrow;
    }
  }

  static Future<http.Response> delete(String endpoint, {Map<String, dynamic>? body}) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    if (kDebugMode) {
      debugPrint('[API DELETE] $uri');
    }
    try {
      final res = await http
          .delete(uri, headers: await _headers(), body: body != null ? jsonEncode(body) : null)
          .timeout(_timeout);
      return _handleResponse(res, uri.toString());
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[API EXCEPTION] DELETE $uri failed: $e');
      }
      rethrow;
    }
  }

  /// Multipart request with text fields and an optional image file.
  /// Works for both POST (create) and PUT (update) endpoints.
  static Future<http.Response> multipart(
      String method,
      String endpoint, {
      Map<String, String>? fields,
      String fileField = 'image',
      List<int>? fileBytes,
      String? fileName,
  }) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    final request = http.MultipartRequest(method, uri);
    final h = await _headers();
    h.remove('Content-Type'); // Let http client set the multipart boundary
    request.headers.addAll(h);
    if (fields != null) request.fields.addAll(fields);

    if (fileBytes != null) {
      final name = (fileName == null || fileName.isEmpty) ? 'upload.jpg' : fileName;
      final ext = name.split('.').last.toLowerCase();
      final mimeType = ext == 'png' ? 'png' : ext == 'webp' ? 'webp' : 'jpeg';
      request.files.add(http.MultipartFile.fromBytes(
        fileField,
        fileBytes,
        filename: name.replaceAll(RegExp(r'[^a-zA-Z0-9.\-_]'), '_'),
        contentType: MediaType('image', mimeType),
      ));
    }

    final streamed = await request.send().timeout(const Duration(seconds: 60));
    return _handleResponse(await http.Response.fromStream(streamed), uri.toString());
  }

  static Future<http.Response> multipartPostBytes(
      String endpoint, {
      required String fileField,
      required List<int> fileBytes,
      required String fileName,
      Map<String, String>? fields,
      Duration? timeout,
  }) async {
    final limit = timeout ?? _timeout;
    final uri = Uri.parse('$baseUrl$endpoint');
    if (kDebugMode) {
      debugPrint('[API MULTIPART POST] $uri | file: $fileName (${fileBytes.length} bytes)');
    }
    try {
      final request = http.MultipartRequest('POST', uri);
      final h = await _headers();
      h.remove('Content-Type'); // Let http client set the multipart boundary
      request.headers.addAll(h);

      if (fields != null) {
        request.fields.addAll(fields);
      }

      // Determine content type from filename extension
      final ext = fileName.split('.').last.toLowerCase();
      String mimeType = 'jpeg';
      if (ext == 'png') {
        mimeType = 'png';
      } else if (ext == 'webp') {
        mimeType = 'webp';
      }

      // Sanitize filename to prevent multipart boundary breaking on web
      final safeFileName = fileName.replaceAll(RegExp(r'[^a-zA-Z0-9.\-_]'), '_');

      request.files.add(http.MultipartFile.fromBytes(
        fileField,
        fileBytes,
        filename: safeFileName,
        contentType: MediaType('image', mimeType),
      ));

      final streamedResponse = await request.send().timeout(limit);
      final response = await http.Response.fromStream(streamedResponse).timeout(limit);
      return _handleResponse(response, uri.toString());
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[API EXCEPTION] MULTIPART POST $uri failed: $e');
      }
      rethrow;
    }
  }
}
