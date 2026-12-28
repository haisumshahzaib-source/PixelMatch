import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// Multi-day events (e.g. Mehndi, Baraat, Walima): one place that says how
/// many days a booking runs and how that reads, so every screen agrees.
/// The server allows 1 to [maxEventDays] consecutive days, same start time
/// and hours each day.
const int maxEventDays = 7;

/// Days of a booking map from the API (old bookings count as 1).
int eventDaysOf(Map? booking) {
  final raw = booking?['eventDays'];
  final n = raw is num ? raw.toInt() : int.tryParse('${raw ?? ''}');
  return (n == null || n < 1 || n > maxEventDays) ? 1 : n;
}

/// The calendar day a date-only API value stands for (stored at UTC midnight).
DateTime? bookingDay(dynamic value) {
  if (value == null) return null;
  final d = DateTime.tryParse(value.toString());
  if (d == null) return null;
  final u = d.toUtc();
  return DateTime(u.year, u.month, u.day);
}

/// "20 Dec", "20–22 Dec", "30 Dec – 1 Jan".
String eventDateRange(DateTime first, int days) {
  if (days <= 1) return DateFormat('d MMM').format(first);
  final last = first.add(Duration(days: days - 1));
  if (first.month == last.month && first.year == last.year) {
    return '${first.day}–${DateFormat('d MMM').format(last)}';
  }
  return '${DateFormat('d MMM').format(first)} – ${DateFormat('d MMM').format(last)}';
}

/// "3-day event · 20–22 Dec" for a multi-day booking, null for a one-day one.
String? eventDaysLabel(Map? booking) {
  final days = eventDaysOf(booking);
  if (days <= 1) return null;
  final first = bookingDay(booking?['eventDate']);
  if (first == null) return '$days-day event';
  return '$days-day event · ${eventDateRange(first, days)}';
}

/// "How many days?" chips: 1 day … 7 days. Touch targets are at least 44 px.
class EventDaysPicker extends StatelessWidget {
  final int value;
  final ValueChanged<int> onChanged;
  final Color accent;
  final Color text;
  final Color muted;
  final Color border;

  const EventDaysPicker({
    super.key,
    required this.value,
    required this.onChanged,
    this.accent = const Color(0xFF7C3AED),
    this.text = Colors.white,
    this.muted = const Color(0xFF9CA3AF),
    this.border = const Color(0xFF2A2A3A),
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('How many days is the event?', style: TextStyle(color: muted, fontSize: 13)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (var d = 1; d <= maxEventDays; d++)
              Semantics(
                button: true,
                selected: d == value,
                label: d == 1 ? 'One-day event' : '$d-day event',
                child: ChoiceChip(
                  label: Text(d == 1 ? '1 day' : '$d days'),
                  selected: d == value,
                  onSelected: (_) => onChanged(d),
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  showCheckmark: false,
                  selectedColor: accent,
                  backgroundColor: Colors.transparent,
                  side: BorderSide(color: d == value ? accent : border),
                  labelStyle: TextStyle(
                    color: d == value ? Colors.white : text,
                    fontWeight: d == value ? FontWeight.w700 : FontWeight.w500,
                  ),
                ),
              ),
          ],
        ),
      ],
    );
  }
}
