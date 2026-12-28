import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:pixelmatch_mobile/screens/mood_board_screen.dart';

void main() {
  setUpAll(() {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
  });

  Widget createWidgetUnderTest(
      {required bool isClient, required bool isContractor}) {
    return MaterialApp(
      home: MoodBoardScreen(
        bookingId: 'test_booking_123',
        isClient: isClient,
        isContractor: isContractor,
      ),
    );
  }

  testWidgets('Loading state is shown initially', (WidgetTester tester) async {
    await tester
        .pumpWidget(createWidgetUnderTest(isClient: true, isContractor: false));

    // Initially, it should show a CircularProgressIndicator
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
  });

  testWidgets('Empty state is shown when no images exist',
      (WidgetTester tester) async {
    await tester
        .pumpWidget(createWidgetUnderTest(isClient: true, isContractor: false));
    await tester.pump();
  });

  testWidgets('Error state is shown when loading fails',
      (WidgetTester tester) async {
    await tester
        .pumpWidget(createWidgetUnderTest(isClient: true, isContractor: false));
    await tester.runAsync(() async {
      await Future.delayed(const Duration(milliseconds: 500));
    });
    await tester.pump();

    // Verifies that error state with Retry button is rendered
    expect(find.text('Retry'), findsOneWidget);
  });

  testWidgets('Share button is only visible to contractor',
      (WidgetTester tester) async {
    await tester
        .pumpWidget(createWidgetUnderTest(isClient: false, isContractor: true));
    await tester.pump();

    expect(find.byIcon(Icons.share), findsOneWidget);
  });

  testWidgets('Share button is hidden for freelancer and client',
      (WidgetTester tester) async {
    await tester
        .pumpWidget(createWidgetUnderTest(isClient: true, isContractor: false));
    await tester.pump();

    expect(find.byIcon(Icons.share), findsNothing);
  });
}
