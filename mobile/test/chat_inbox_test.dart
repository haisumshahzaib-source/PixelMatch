import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:pixelmatch_mobile/screens/chat_inbox_screen.dart';
import 'package:pixelmatch_mobile/providers/chat_inbox_provider.dart';
import 'package:pixelmatch_mobile/providers/auth_provider.dart';

class FakeChatInboxProvider extends ChangeNotifier implements ChatInboxProvider {
  @override
  int get totalUnreadCount => 0;

  @override
  bool get isLoading => false;

  @override
  bool get hasError => false;

  @override
  List<dynamic> get channels => [];

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets('Chat Inbox renders empty state initially', (WidgetTester tester) async {
    final fakeInbox = FakeChatInboxProvider();

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider(create: (_) => AuthProvider()),
          ChangeNotifierProvider<ChatInboxProvider>.value(value: fakeInbox),
        ],
        child: const MaterialApp(
          home: ChatInboxScreen(),
        ),
      ),
    );

    await tester.pump();

    expect(find.text('Inbox'), findsOneWidget);
    expect(find.text('No conversations yet'), findsOneWidget);
  });
}
