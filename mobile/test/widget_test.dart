import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:pixelmatch_mobile/main.dart';
import 'package:pixelmatch_mobile/providers/auth_provider.dart';
import 'package:pixelmatch_mobile/providers/chat_inbox_provider.dart';
import 'package:pixelmatch_mobile/services/chat_socket_service.dart';

class TestHttpOverrides extends HttpOverrides {}

void main() {
  setUpAll(() {
    HttpOverrides.global = TestHttpOverrides();
    SharedPreferences.setMockInitialValues({'has_seen_onboarding': true});
  });

  testWidgets('PixelMatchApp builds smoke test', (WidgetTester tester) async {
    final chatSocketService = ChatSocketService();
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider(create: (_) => AuthProvider()),
          ChangeNotifierProvider(create: (_) => ChatInboxProvider(socketService: chatSocketService)),
        ],
        child: const PixelMatchApp(),
      ),
    );
    // Elapse past the splash screen timer (2 seconds)
    await tester.pump(const Duration(seconds: 3));
    expect(find.byType(PixelMatchApp), findsOneWidget);
  });
}
