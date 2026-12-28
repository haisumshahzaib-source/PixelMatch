import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:pixelmatch_mobile/screens/chat_screen.dart';
import 'package:pixelmatch_mobile/providers/chat_provider.dart';

class TestHttpOverrides extends HttpOverrides {}

void main() {
  setUpAll(() {
    TestWidgetsFlutterBinding.ensureInitialized();
    HttpOverrides.global = TestHttpOverrides();
    SharedPreferences.setMockInitialValues({});
  });

  Widget createWidgetUnderTest() {
    return const MaterialApp(
      home: ChatScreen(
        bookingId: 'test_booking_999',
        currentUserId: 'user_123',
        initialChannel: 'CLIENT',
        showTeamTab: true,
      ),
    );
  }

  testWidgets('ChatScreen builds and shows channel tabs', (WidgetTester tester) async {
    await tester.pumpWidget(createWidgetUnderTest());
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.text('Booking Chat'), findsOneWidget);
    expect(find.text('Client Chat'), findsOneWidget);
    expect(find.text('Team Chat'), findsOneWidget);

    // Drain pending 15-second network timeout timer
    await tester.pump(const Duration(seconds: 16));
  });

  testWidgets('ChatMessageItem parses correctly from JSON', (WidgetTester tester) async {
    final json = {
      '_id': 'msg_001',
      'clientMessageId': 'c_001',
      'content': 'Hello Flutter Chat!',
      'seq': 1,
      'sender': {
        '_id': 'user_456',
        'fullName': 'Ayesha Client',
      },
      'createdAt': '2026-10-03T12:00:00.000Z',
    };

    final item = ChatMessageItem.fromJson(json);
    expect(item.id, 'msg_001');
    expect(item.content, 'Hello Flutter Chat!');
    expect(item.senderName, 'Ayesha Client');
    expect(item.seq, 1);
  });
}
