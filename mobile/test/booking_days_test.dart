import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pixelmatch_mobile/shared/booking_days.dart';
import 'package:pixelmatch_mobile/shared/widgets/booking_time_picker.dart';

void main() {
  test('eventDaysOf: missing, bad or out-of-range values count as 1', () {
    expect(eventDaysOf({}), 1);
    expect(eventDaysOf({'eventDays': 3}), 3);
    expect(eventDaysOf({'eventDays': '2'}), 2);
    expect(eventDaysOf({'eventDays': 0}), 1);
    expect(eventDaysOf({'eventDays': 9}), 1);
    expect(eventDaysOf(null), 1);
  });

  test('date ranges read naturally, also across months and years', () {
    expect(eventDateRange(DateTime(2026, 12, 20), 1), '20 Dec');
    expect(eventDateRange(DateTime(2026, 12, 20), 3), '20–22 Dec');
    expect(eventDateRange(DateTime(2026, 12, 30), 3), '30 Dec – 1 Jan');
    expect(eventDaysLabel({'eventDate': '2026-12-20T00:00:00.000Z', 'eventDays': 3}), '3-day event · 20–22 Dec');
    expect(eventDaysLabel({'eventDate': '2026-12-20T00:00:00.000Z'}), isNull);
  });

  test('describeBookingWhen shows the whole span for a multi-day event', () {
    final one = {'eventDate': '2026-12-20T00:00:00.000Z', 'startTime': '18:30', 'timeSlot': 'evening', 'timeZone': 'Asia/Karachi'};
    expect(describeBookingWhen(one), startsWith('Sun, Dec 20, 2026 • 6:30 PM'));
    expect(describeBookingWhen(one), isNot(contains('daily')));
    final three = {...one, 'eventDays': 3};
    expect(describeBookingWhen(three), startsWith('Sun, Dec 20 – Tue, Dec 22, 2026 (3 days) • 6:30 PM daily'));
    final newYear = {...one, 'eventDate': '2026-12-31T00:00:00.000Z', 'eventDays': 2};
    expect(describeBookingWhen(newYear), startsWith('Thu, Dec 31, 2026 – Fri, Jan 1, 2027 (2 days)'));
  });

  testWidgets('EventDaysPicker offers 1–7 days and reports the choice', (tester) async {
    var picked = 1;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: StatefulBuilder(builder: (context, setState) => EventDaysPicker(
            value: picked,
            onChanged: (d) => setState(() => picked = d),
          ))),
    ));
    expect(find.byType(ChoiceChip), findsNWidgets(7));
    await tester.tap(find.text('3 days'));
    await tester.pump();
    expect(picked, 3);
    final size = tester.getSize(find.byType(ChoiceChip).first);
    expect(size.height, greaterThanOrEqualTo(44));
  });
}
