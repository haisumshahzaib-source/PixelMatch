import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pixelmatch_mobile/screens/album_delivery_screen.dart';
import 'package:pixelmatch_mobile/services/album_service.dart';

void main() {
  Widget bar({required int total, int unsorted = 0, bool busy = false}) => MaterialApp(
        home: Scaffold(
          bottomNavigationBar: DeliveryActionBar(
            total: total,
            unsorted: unsorted,
            busy: busy,
            sortRunning: false,
            onAddPhotos: () {},
            onSort: () {},
            onSend: () {},
          ),
        ),
      );

  bool enabled(WidgetTester tester, String key) {
    final w = tester.widget<ButtonStyleButton>(find.byKey(Key(key)));
    return w.onPressed != null;
  }

  testWidgets('19 photos: counter 19/20, Sort and Send disabled, message shown', (tester) async {
    await tester.pumpWidget(bar(total: 19));
    expect(find.text('19/20 min'), findsOneWidget);
    expect(find.textContaining('Upload at least 20 photos to send (1 more needed)'), findsOneWidget);
    expect(enabled(tester, 'sortButton'), isFalse);
    expect(enabled(tester, 'sendButton'), isFalse);
  });

  testWidgets('20 photos with Unsorted: Sort enabled, Send disabled', (tester) async {
    await tester.pumpWidget(bar(total: 20, unsorted: 2));
    expect(find.text('20 photos'), findsOneWidget);
    expect(find.textContaining('Move 2 Unsorted photo(s)'), findsOneWidget);
    expect(enabled(tester, 'sortButton'), isTrue);
    expect(enabled(tester, 'sendButton'), isFalse);
  });

  testWidgets('22 photos, none Unsorted: Send enabled', (tester) async {
    await tester.pumpWidget(bar(total: 22));
    expect(find.text('22 photos'), findsOneWidget);
    expect(find.text('Ready to send.'), findsOneWidget);
    expect(enabled(tester, 'sendButton'), isTrue);
  });

  testWidgets('busy (saving/sorting) disables Sort and Send', (tester) async {
    await tester.pumpWidget(bar(total: 22, busy: true));
    expect(enabled(tester, 'sortButton'), isFalse);
    expect(enabled(tester, 'sendButton'), isFalse);
  });

  test('groups photos by category in delivery order, keeping sortIndex order', () {
    final groups = groupAlbumPhotos([
      {'_id': 'a', 'category': 'couple_full', 'sortIndex': 3},
      {'_id': 'b', 'category': 'solo_half', 'sortIndex': 1},
      {'_id': 'c', 'category': 'unsorted', 'sortIndex': 4},
      {'_id': 'd', 'category': 'solo_half', 'sortIndex': 0},
      {'_id': 'e', 'category': null, 'sortIndex': 2},
    ]);
    expect(groups.keys.toList(), kAlbumCategories);
    expect(groups['solo_half']!.map((p) => p['_id']), ['d', 'b']);
    expect(groups['unsorted']!.map((p) => p['_id']), ['e', 'c']);
    expect(flattenAlbumGroups(groups).map((p) => p['_id']), ['d', 'b', 'a', 'e', 'c']);
  });
}
