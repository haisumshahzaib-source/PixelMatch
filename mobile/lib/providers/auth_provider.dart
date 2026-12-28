import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/network/api_client.dart';
import '../config/api_config.dart';
import '../services/fcm_notification_service.dart';
import '../services/chat_socket_service.dart';

// ─────────────────────────────────────────────────────────────────────────────
// AuthProvider — state management for authentication (email + Google OAuth)
// Uses google_sign_in v7 singleton API.
// ─────────────────────────────────────────────────────────────────────────────
class AuthProvider extends ChangeNotifier {
  // ── State ──────────────────────────────────────────────────────────────────
  Map<String, dynamic>? _user;
  bool _isLoading = false;
  bool _isGoogleLoading = false;
  String? _error;
  String? _lastDevOtp;

  // ── Public getters ─────────────────────────────────────────────────────────
  Map<String, dynamic>? get user => _user;
  bool get isLoading => _isLoading;
  bool get isGoogleLoading => _isGoogleLoading;

  /// Which one-tap demo account is signing in right now ('client' /
  /// 'photographer'), or null. Development servers only.
  String? _demoLoadingRole;
  String? get demoLoadingRole => _demoLoadingRole;
  bool get isAuthenticated => _user != null;
  String? get error => _error;
  String? get lastDevOtp => _lastDevOtp;

  /// Set when the server could not email the password-reset code (development
  /// servers without SMTP): tells the person where the code went instead.
  String? _resetNotice;
  String? get resetNotice => _resetNotice;

  // ── Account mode (Fiverr-style client <-> photographer switch) ─────────────
  /// Primary account role stored on the user: client | photographer | admin.
  String get role => _user?['role']?.toString() ?? 'client';

  /// The side of the marketplace the user is acting on right now.
  /// Use this (not [role]) to decide which screens and actions to show.
  String get mode => _user?['activeMode']?.toString() ?? role;
  bool get isPhotographerMode => mode == 'photographer';
  bool get canSwitchMode => _user != null && role != 'admin';

  bool _isSwitchingMode = false;
  bool get isSwitchingMode => _isSwitchingMode;

  /// Switches to [target] ('client' | 'photographer'). Returns the server
  /// message on success, or throws with the error message.
  Future<String> switchMode(String target) async {
    _isSwitchingMode = true;
    notifyListeners();
    try {
      final res = await ApiClient.post('/users/switch-mode', {'mode': target});
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 200 || body['success'] != true) {
        throw Exception(body['message'] ?? 'Could not switch mode');
      }
      final token = await ApiClient.getToken() ?? '';
      await _saveSession(token, Map<String, dynamic>.from(body['data'] as Map));
      return body['message']?.toString() ?? 'Mode switched';
    } finally {
      _isSwitchingMode = false;
      notifyListeners();
    }
  }

  // ── Google Sign-In (v7 singleton) ──────────────────────────────────────────
  // v7 uses GoogleSignIn.instance — call initialize() once, then authenticate()
  final _googleAndroidClientId =
      '998228974237-853sojt34d7lh2fi8m1ibg12tb1b4ms9.apps.googleusercontent.com';
  final _googleWebClientId =
      '998228974237-1n06vb43i2dgd3npqrmhl9s1u09eshmp.apps.googleusercontent.com';

  StreamSubscription<GoogleSignInAuthenticationEvent>? _googleAuthSub;
  bool _googleInitialized = false;

  // ─────────────────────────────────────────────────────────────────────────
  AuthProvider() {
    _loadUserFromStorage();
    _initGoogleSignIn();
  }

  @override
  void dispose() {
    _googleAuthSub?.cancel();
    super.dispose();
  }

  // ── Init Google Sign-In (runs once at startup) ─────────────────────────────
  void _initGoogleSignIn() {
    GoogleSignIn.instance
        .initialize(
      clientId: kIsWeb ? _googleWebClientId : _googleAndroidClientId,
      serverClientId: _googleWebClientId,
    )
        .then((_) {
      _googleInitialized = true;
      // Listen for authentication events (lightweight / silent sign-in)
      _googleAuthSub = GoogleSignIn.instance.authenticationEvents.listen(
        (GoogleSignInAuthenticationEvent event) {
          if (event is GoogleSignInAuthenticationEventSignIn) {
            _onGoogleAuthEvent(event.user);
          }
        },
        onError: (_) {},
      );
      // Try silent / lightweight sign-in only if user is not already authenticated
      if (_user == null) {
        GoogleSignIn.instance
            .attemptLightweightAuthentication()
            ?.catchError((_) => null);
      }
    }).catchError((_) {
      // Google SDK unavailable (e.g. running in environment without it)
    });
  }

  // Called by the stream when a user is authenticated silently or after signIn()
  Future<void> _onGoogleAuthEvent(GoogleSignInAccount googleUser) async {
    // If we already have a session, skip
    if (_user != null) return;
    await _exchangeGoogleUserWithBackend(googleUser);
  }

  // ── Persist / restore session ──────────────────────────────────────────────
  Future<void> _loadUserFromStorage() async {
    final prefs = await SharedPreferences.getInstance();
    final userRaw = prefs.getString(ApiClient.userKey);
    if (userRaw != null) {
      try {
        final parsed = jsonDecode(userRaw) as Map<String, dynamic>;
        if (parsed['role']?.toString().toLowerCase() == 'admin') {
          await ApiClient.clearSession();
          _user = null;
        } else {
          _user = parsed;
          ChatSocketService.instance.connect();
        }
        notifyListeners();
      } catch (_) {}
    }
  }

  // ── Email / Password Login ─────────────────────────────────────────────────
  Future<bool> login(String emailOrUsername, String password) async {
    _setLoading(true);
    try {
      final cleanEmail = emailOrUsername.trim().toLowerCase();
      final cleanPassword = password.trim();

      final res = await ApiClient.post('/auth/login', {
        'email': cleanEmail,
        'emailOrUsername': cleanEmail,
        'password': cleanPassword,
      });
      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if (res.statusCode == 200 && body['success'] == true) {
        final token = body['tokens']?['accessToken'] ?? body['token'] ?? '';
        if (token.isEmpty) {
          _error = 'Invalid token received';
          return false;
        }
        final userData =
            body['data']?['user'] ?? body['user'] ?? <String, dynamic>{};
        final userMap = Map<String, dynamic>.from(userData as Map);
        if (userMap['role']?.toString().toLowerCase() == 'admin') {
          _error =
              'Administrator accounts must sign in using the web dashboard.';
          return false;
        }
        await _saveSession(token, userMap);
        return true;
      } else {
        _error = body['message'] as String? ?? 'Login failed';
        return false;
      }
    } catch (e) {
      _error = 'Network error: $e';
      return false;
    } finally {
      _setLoading(false);
    }
  }

  // ── Demo login (development servers only) ─────────────────────────────────
  /// The one-tap accounts the server offers, e.g. [{role: client, name: ...}].
  /// Empty when the server has demo login switched off (always in production).
  static Future<List<Map<String, dynamic>>> fetchDemoAccounts() async {
    try {
      final res = await ApiClient.get('/auth/demo-login');
      if (res.statusCode != 200) return const [];
      final body = jsonDecode(res.body);
      if (body is! Map || body['enabled'] != true || body['data'] is! List) return const [];
      return [
        for (final a in body['data'] as List)
          if (a is Map) Map<String, dynamic>.from(a),
      ];
    } catch (_) {
      return const [];
    }
  }

  /// Sign in to the server's demo client or photographer account. No password
  /// lives in the app: the development server issues the session itself.
  Future<bool> loginAsDemo(String role) async {
    if (_demoLoadingRole != null) return false;
    _demoLoadingRole = role;
    _error = null;
    notifyListeners();
    try {
      final res = await ApiClient.post('/auth/demo-login', {'role': role});
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 200 && body['success'] == true) {
        final token = (body['tokens']?['accessToken'] ?? body['token'] ?? '').toString();
        if (token.isEmpty) {
          _error = 'Invalid token received';
          return false;
        }
        final userMap = Map<String, dynamic>.from((body['user'] ?? <String, dynamic>{}) as Map);
        await _saveSession(token, userMap, refreshToken: body['tokens']?['refreshToken']?.toString());
        return true;
      }
      _error = body['message']?.toString() ?? 'Demo login failed';
      return false;
    } catch (e) {
      _error = "Couldn't reach the server. Is the backend running?";
      return false;
    } finally {
      _demoLoadingRole = null;
      notifyListeners();
    }
  }

  // ── Send OTP (Registration Email Verification) ────────────────────────────
  /// Posts to /auth/send-otp for the given [email]. The backend generates a
  /// 6-digit numeric OTP, stores it in the OTP collection, and emails it.
  /// Returns true on success (200). Sets [error] on failure.
  Future<bool> sendOTP(String email) async {
    _setLoading(true);
    try {
      final res = await ApiClient.post('/auth/send-otp', {'email': email});
      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if (res.statusCode == 200 && body['success'] == true) {
        _lastDevOtp = body['devOtp']?.toString();
        return true;
      } else {
        _error = body['message'] as String? ?? 'Failed to send OTP';
        return false;
      }
    } catch (e) {
      _error = 'Network error: $e';
      return false;
    } finally {
      _setLoading(false);
    }
  }

  // ── Email / Password Sign-Up ───────────────────────────────────────────────
  /// Registers a new user. Requires [otp] emailed by [sendOTP] (FR-1 BR-1).
  Future<bool> signUp({
    required String fullName,
    required String email,
    required String username,
    required String password,
    required String role,
    required String otp,
  }) async {
    _setLoading(true);
    try {
      final res = await ApiClient.post('/auth/signup', {
        'fullName': fullName,
        'email': email,
        'username': username,
        'password': password,
        'role': role,
        'otp': otp,
      });
      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if (res.statusCode == 201 && body['success'] == true) {
        // Auto-login: backend returns accessToken on successful registration
        final token = body['tokens']?['accessToken'] ?? body['token'];
        final userData = body['data'] as Map<String, dynamic>?;
        if (token != null && userData != null) {
          await _saveSession(token.toString(), userData);
        }
        return true;
      } else {
        _error = body['message'] as String? ?? 'Sign up failed';
        return false;
      }
    } catch (e) {
      _error = 'Network error: $e';
      return false;
    } finally {
      _setLoading(false);
    }
  }

  // ── Forgot Password (OTP) ──────────────────────────────────────────────────
  Future<bool> forgotPasswordOTP(String email) async {
    _setLoading(true);
    try {
      final cleanEmail = email.trim().toLowerCase();
      final res =
          await ApiClient.post('/auth/forgot-password', {'email': cleanEmail});
      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if (res.statusCode == 200 && body['success'] == true) {
        _resetNotice =
            body['emailDelivered'] == false ? body['message']?.toString() : null;
        return true;
      } else {
        _error = body['message'] as String? ?? 'Request failed';
        return false;
      }
    } catch (e) {
      _error = 'Network error: $e';
      return false;
    } finally {
      _setLoading(false);
    }
  }

  // ── Verify OTP ─────────────────────────────────────────────────────────────
  Future<bool> verifyOTP(String email, String otp) async {
    _setLoading(true);
    try {
      final cleanEmail = email.trim().toLowerCase();
      final cleanOtp = otp.trim();
      final res = await ApiClient.post('/auth/verify-otp', {
        'email': cleanEmail,
        'otp': cleanOtp,
      });
      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if (res.statusCode == 200 && body['success'] == true) {
        return true;
      } else {
        _error = body['message'] as String? ?? 'Invalid verification code';
        return false;
      }
    } catch (e) {
      _error = 'Network error: $e';
      return false;
    } finally {
      _setLoading(false);
    }
  }

  // ── Reset Password ─────────────────────────────────────────────────────────
  Future<bool> resetPassword(String email, String otp, String password) async {
    _setLoading(true);
    try {
      final cleanEmail = email.trim().toLowerCase();
      final cleanOtp = otp.trim();
      final cleanPassword = password.trim();

      final res = await ApiClient.post('/auth/reset-password', {
        'email': cleanEmail,
        'otp': cleanOtp,
        'password': cleanPassword,
        'confirmPassword': cleanPassword,
      });
      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if (res.statusCode == 200 && body['success'] == true) {
        return true;
      } else {
        _error = body['message'] as String? ?? 'Reset failed';
        return false;
      }
    } catch (e) {
      _error = 'Network error: $e';
      return false;
    } finally {
      _setLoading(false);
    }
  }

  // ── Real Google OAuth (v7 API) ─────────────────────────────────────────────
  /// Shows the Google Sign-In popup → exchanges with our backend → stores JWT.
  Future<bool> loginWithGoogle() async {
    if (!_googleInitialized) {
      _error = 'Google Sign-In is not ready yet. Please try again.';
      notifyListeners();
      return false;
    }

    _isGoogleLoading = true;
    _error = null;
    notifyListeners();

    try {
      // v7: use authenticate() when supportsAuthenticate() returns true
      if (GoogleSignIn.instance.supportsAuthenticate()) {
        // authenticate() triggers the auth stream → _onGoogleAuthEvent fires
        // We wait for the stream event by completing a completer
        final completer = Completer<bool>();

        // One-time listener: resolve when the auth event arrives
        late StreamSubscription<GoogleSignInAuthenticationEvent> sub;
        sub = GoogleSignIn.instance.authenticationEvents.listen(
          (GoogleSignInAuthenticationEvent event) async {
            if (event is GoogleSignInAuthenticationEventSignIn) {
              await sub.cancel();
              final ok = await _exchangeGoogleUserWithBackend(event.user);
              if (!completer.isCompleted) completer.complete(ok);
            }
          },
          onError: (e) {
            if (!completer.isCompleted) {
              _error = 'Google auth error: $e';
              completer.complete(false);
            }
          },
        );

        // Trigger the actual popup
        await GoogleSignIn.instance.authenticate();

        // Wait up to 60 seconds for the stream event
        final ok = await completer.future.timeout(
          const Duration(seconds: 60),
          onTimeout: () {
            _error = 'Google sign-in timed out';
            return false;
          },
        );
        return ok;
      } else {
        // On Flutter Web: FedCM / GIS doesn't support programmatic authenticate().
        // Fall back to the backend's real Google OAuth redirect flow.
        // Pass this app's origin as redirect_to so the backend sends the token
        // back here instead of to the React frontend.
        final appOrigin = kIsWeb
            ? Uri.base.origin // e.g. http://localhost:62020
            : 'pixelmatch://auth'; // deep-link scheme for native

        final backendHost = ApiConfig.rootUrl;

        final backendOAuthUrl = Uri.parse(
          '$backendHost/api/v1/auth/google?redirect_to=${Uri.encodeComponent(appOrigin)}',
        );

        if (kIsWeb) {
          await launchUrl(
            backendOAuthUrl,
            mode: LaunchMode.platformDefault,
            webOnlyWindowName: '_self',
          );
        } else {
          if (await canLaunchUrl(backendOAuthUrl)) {
            await launchUrl(backendOAuthUrl,
                mode: LaunchMode.externalApplication);
          }
        }
        // After Google auth, the backend redirects with a short-lived one-time
        // code. The app exchanges that code for application tokens.
        _error = null;
        return false;
      }
    } catch (e) {
      if (e.toString().contains('cancel') || e.toString().contains('Cancel')) {
        _error = 'Google sign in was cancelled';
      } else {
        _error = 'Google sign in error: $e';
      }
      return false;
    } finally {
      _isGoogleLoading = false;
      notifyListeners();
    }
  }

  /// Exchange a Google user account with our backend and return true on success.
  Future<bool> _exchangeGoogleUserWithBackend(
      GoogleSignInAccount googleUser) async {
    try {
      // The backend verifies this signed token and takes the identity from it.
      final idToken = googleUser.authentication.idToken;
      if (idToken == null || idToken.isEmpty) {
        _error = 'Google did not return a sign-in token. Please try again.';
        return false;
      }
      final res = await ApiClient.post('/auth/google', {'idToken': idToken});

      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if ((res.statusCode == 200 || res.statusCode == 201) &&
          body['success'] == true) {
        final token = body['tokens']?['accessToken'] ?? body['token'] ?? '';
        if (token.isEmpty) {
          _error = 'Invalid token received from Google exchange';
          return false;
        }
        final userData =
            body['data']?['user'] ?? body['user'] ?? <String, dynamic>{};
        final userMap = Map<String, dynamic>.from(userData as Map);
        if (userMap['role']?.toString().toLowerCase() == 'admin') {
          _error =
              'Administrator accounts must sign in using the web dashboard.';
          return false;
        }
        await _saveSession(token, userMap);
        return true;
      } else {
        _error = body['message'] as String? ?? 'Google sign in failed';
        return false;
      }
    } catch (e) {
      _error = 'Backend exchange error: $e';
      return false;
    }
  }

  // ── OAuth redirect token handler ───────────────────────────────────────────
  /// Exchange the short-lived OAuth redirect code for application tokens.
  Future<bool> handleOAuthCode(String code) async {
    if (code.isEmpty) return false;
    _isGoogleLoading = true;
    notifyListeners();
    try {
      final res = await ApiClient.post('/auth/oauth/exchange', {'code': code});
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      final token = body['tokens']?['accessToken']?.toString() ?? '';
      final refreshToken = body['tokens']?['refreshToken']?.toString();
      final rawUser = body['data']?['user'] ?? <String, dynamic>{};
      if (res.statusCode != 200 || body['success'] != true || token.isEmpty) {
        _error = body['message']?.toString() ?? 'OAuth sign-in failed';
        return false;
      }
      final userMap = Map<String, dynamic>.from(rawUser as Map);
      if (userMap['role']?.toString().toLowerCase() == 'admin') {
        _error = 'Administrator accounts must sign in using the web dashboard.';
        return false;
      }
      await _saveSession(token, userMap, refreshToken: refreshToken);
      return true;
    } catch (e) {
      _error = 'OAuth code exchange failed: $e';
      return false;
    } finally {
      _isGoogleLoading = false;
      notifyListeners();
    }
  }

  /// Called by main.dart when the app starts with ?token=...&refreshToken=...
  /// in the URL (Flutter Web OAuth redirect flow).
  Future<bool> handleOAuthRedirect(String token,
      {Map<String, dynamic>? user}) async {
    if (token.isEmpty) return false;
    _isGoogleLoading = true;
    notifyListeners();
    try {
      // If caller has a user payload use it; otherwise fetch from /auth/me
      Map<String, dynamic> userData = user ?? {};
      if (userData.isEmpty) {
        // Temporarily store token so the API client can attach it
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString(ApiClient.tokenKey, token);
        try {
          final res = await ApiClient.get('/auth/me');
          final body = jsonDecode(res.body) as Map<String, dynamic>;
          if (res.statusCode == 200 && body['success'] == true) {
            userData =
                (body['data'] ?? body['user'] ?? {}) as Map<String, dynamic>;
          }
        } catch (_) {}
      }
      final userMap = Map<String, dynamic>.from(userData as Map);
      if (userMap['role']?.toString().toLowerCase() == 'admin') {
        _error = 'Administrator accounts must sign in using the web dashboard.';
        return false;
      }
      await _saveSession(token, userMap);
      return true;
    } catch (e) {
      _error = 'OAuth redirect error: $e';
      return false;
    } finally {
      _isGoogleLoading = false;
      notifyListeners();
    }
  }

  bool _isLoggingOut = false;

  // ── Logout ─────────────────────────────────────────────────────────────────
  Future<void> logout() async {
    if (_isLoggingOut) return;

    // Idempotency check: if no session exists, return immediately without API calls or notifications
    final token = await ApiClient.getToken();
    if (_user == null && (token == null || token.trim().isEmpty)) {
      return;
    }

    _isLoggingOut = true;
    try {
      // 1. Unregister FCM token before clearing the session (only if token exists)
      if (token != null && token.trim().isNotEmpty) {
        try {
          await FCMNotificationService()
              .unregisterTokenFromBackend()
              .timeout(const Duration(seconds: 3));
        } catch (_) {}
      }

      // 2. Disconnect and dispose socket
      ChatSocketService.instance.disconnectAndClear();

      // 3. Clear session
      await ApiClient.clearSession();
      _user = null;

      // 4. Sign out of Google silently
      try {
        if (_googleInitialized) {
          await GoogleSignIn.instance.disconnect();
        }
      } catch (_) {}

      notifyListeners();
    } finally {
      _isLoggingOut = false;
    }
  }

  /// Update user profile data in memory and storage immediately
  Future<void> updateUserData(Map<String, dynamic> updatedData) async {
    _user = {...?_user, ...updatedData};
    final token = await ApiClient.getToken() ?? '';
    await ApiClient.saveSession(token, _user!);
    notifyListeners();
  }

  // ── Private helpers ────────────────────────────────────────────────────────
  void _setLoading(bool val) {
    if (_isLoading == val) return;
    _isLoading = val;
    notifyListeners();
  }

  Future<void> _saveSession(String token, Map<String, dynamic> userData,
      {String? refreshToken}) async {
    _user = userData;
    await ApiClient.saveSession(token, userData, refreshToken: refreshToken);
    notifyListeners();

    // Connect socket on new authenticated session
    ChatSocketService.instance.connect();

    // Register this device's push notification token with backend
    try {
      await FCMNotificationService().syncTokenToBackend();
    } catch (_) {}
  }

  /// After a profile edit: copy the changed fields (name, phone, avatar…)
  /// into the signed-in user so every screen shows them, and persist it.
  Future<void> mergeUser(Map<String, dynamic> fields) async {
    if (_user == null) return;
    const keys = ['fullName', 'phone', 'address', 'avatar', 'bio'];
    final next = Map<String, dynamic>.from(_user!);
    for (final k in keys) {
      if (fields.containsKey(k)) next[k] = fields[k];
    }
    _user = next;
    final token = await ApiClient.getToken();
    if (token != null) await ApiClient.saveSession(token, next);
    notifyListeners();
  }
}
