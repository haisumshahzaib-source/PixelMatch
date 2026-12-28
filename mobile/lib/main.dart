import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:app_links/app_links.dart';
import 'package:provider/provider.dart';
import 'dart:async';
import 'core/theme/app_theme.dart';
import 'providers/auth_provider.dart';
import 'screens/splash_onboarding_screen.dart';

import 'providers/chat_inbox_provider.dart';
import 'services/chat_socket_service.dart';
import 'core/network/api_client.dart';
import 'screens/auth_screen.dart';
import 'screens/main_navigation_screen.dart';
import 'services/fcm_notification_service.dart';

final GlobalKey<NavigatorState> navigatorKey = GlobalKey<NavigatorState>();

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await FCMNotificationService().initialize();
  } catch (error) {
    debugPrint('[FCM] Initialization skipped: $error');
  }
  final chatSocketService = ChatSocketService();

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()),
        ChangeNotifierProvider(
            create: (_) => ChatInboxProvider(socketService: chatSocketService)),
      ],
      child: const PixelMatchApp(),
    ),
  );
}

class PixelMatchApp extends StatefulWidget {
  const PixelMatchApp({super.key});

  @override
  State<PixelMatchApp> createState() => _PixelMatchAppState();
}

class _PixelMatchAppState extends State<PixelMatchApp> {
  late final StreamSubscription<void> _unauthSub;
  StreamSubscription<Uri>? _deepLinkSub;

  @override
  void initState() {
    super.initState();

    _unauthSub = ApiClient.onUnauthorized.listen((_) async {
      if (!mounted) return;
      final auth = Provider.of<AuthProvider>(context, listen: false);
      // Run cleanup and navigation only on a real transition from logged-in to logged-out
      if (!auth.isAuthenticated) return;

      await auth.logout();
      if (!mounted) return;
      navigatorKey.currentState?.pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const AuthScreen()),
        (route) => false,
      );
    });

    // ── Flutter Web: consume the one-time OAuth authorization code ────────────
    if (kIsWeb) {
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        final uri = Uri.base;
        final code = uri.queryParameters['code'];
        // refreshToken is stored by the backend in the JWT payload;
        // the mobile client only needs the access token for API calls.

        if (code != null && code.isNotEmpty) {
          final auth = Provider.of<AuthProvider>(context, listen: false);
          final ok = await auth.handleOAuthCode(code);

          if (ok && navigatorKey.currentState != null) {
            // Clean the token out of the URL bar (cosmetic — prevents accidental refresh reuse)
            // ignore: avoid_web_libraries_in_flutter
            // We use pushReplacement at the Navigator level instead.
            navigatorKey.currentState!.pushAndRemoveUntil(
              MaterialPageRoute(builder: (_) => const MainNavigationScreen()),
              (route) => false,
            );
          }
        }
      });
    } else {
      _initializeDeepLinks();
    }
  }

  Future<void> _initializeDeepLinks() async {
    final links = AppLinks();
    try {
      final initial = await links.getInitialLink();
      if (initial != null) await _handleDeepLink(initial);
    } catch (error) {
      debugPrint('[OAuth] Initial deep link unavailable: $error');
    }
    _deepLinkSub = links.uriLinkStream.listen(_handleDeepLink);
  }

  Future<void> _handleDeepLink(Uri uri) async {
    final code = uri.queryParameters['code'];
    if (!mounted ||
        uri.scheme != 'pixelmatch' ||
        uri.host != 'auth' ||
        code == null ||
        code.isEmpty) {
      return;
    }
    final auth = Provider.of<AuthProvider>(context, listen: false);
    if (await auth.handleOAuthCode(code) && mounted) {
      navigatorKey.currentState?.pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const MainNavigationScreen()),
        (route) => false,
      );
    }
  }

  @override
  void dispose() {
    _unauthSub.cancel();
    _deepLinkSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: navigatorKey,
      title: 'PixelMatch',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.darkTheme,
      home: const SplashOnboardingScreen(),
    );
  }
}
