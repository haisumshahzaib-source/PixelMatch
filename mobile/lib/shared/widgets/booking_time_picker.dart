import 'package:flutter/material.dart';
import '../booking_days.dart';
import 'package:google_fonts/google_fonts.dart';

/// Parts of the day a client can book. Mirrors backend utils/bookingTime.js.
class BookingTimeSlot {
  final String key;
  final String label;
  final String range;
  final IconData icon;
  final int startMinutes;
  final int endMinutes;
  const BookingTimeSlot(this.key, this.label, this.range, this.icon, this.startMinutes, this.endMinutes);

  /// Bookable start times every 30 minutes inside the slot.
  List<String> get startTimes => [
        for (var m = startMinutes; m < endMinutes; m += 30)
          '${(m ~/ 60).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}',
      ];
}

const kBookingSlots = <BookingTimeSlot>[
  BookingTimeSlot('morning', 'Morning', '6 AM – 12 PM', Icons.wb_twilight_rounded, 6 * 60, 12 * 60),
  BookingTimeSlot('noon', 'Noon', '12 – 4 PM', Icons.wb_sunny_rounded, 12 * 60, 16 * 60),
  BookingTimeSlot('evening', 'Evening', '4 – 8 PM', Icons.wb_cloudy_rounded, 16 * 60, 20 * 60),
  BookingTimeSlot('night', 'Night', '8 PM – 12 AM', Icons.nightlight_round, 20 * 60, 24 * 60),
];

BookingTimeSlot? bookingSlotByKey(String? key) {
  for (final s in kBookingSlots) {
    if (s.key == key) return s;
  }
  return null;
}

class BookingTimeZone {
  final String id;
  final String label;
  /// Standard offset in minutes (used for display and to pick a default).
  final int offsetMinutes;
  final bool observesDst;
  const BookingTimeZone(this.id, this.label, this.offsetMinutes, {this.observesDst = false});

  String get gmt {
    final sign = offsetMinutes >= 0 ? '+' : '-';
    final abs = offsetMinutes.abs();
    final h = abs ~/ 60, m = abs % 60;
    return 'GMT$sign$h${m == 0 ? '' : ':${m.toString().padLeft(2, '0')}'}';
  }
}

const kBookingTimeZones = <BookingTimeZone>[
  BookingTimeZone('Asia/Karachi', 'Pakistan (Karachi, Lahore)', 300),
  BookingTimeZone('Asia/Dubai', 'UAE (Dubai)', 240),
  BookingTimeZone('Asia/Riyadh', 'Saudi Arabia (Riyadh)', 180),
  BookingTimeZone('Asia/Qatar', 'Qatar (Doha)', 180),
  BookingTimeZone('Asia/Kolkata', 'India', 330),
  BookingTimeZone('Asia/Dhaka', 'Bangladesh', 360),
  BookingTimeZone('Europe/Istanbul', 'Türkiye', 180),
  BookingTimeZone('Europe/London', 'UK (London)', 0, observesDst: true),
  BookingTimeZone('Europe/Berlin', 'Central Europe', 60, observesDst: true),
  BookingTimeZone('America/New_York', 'US Eastern', -300, observesDst: true),
  BookingTimeZone('America/Chicago', 'US Central', -360, observesDst: true),
  BookingTimeZone('America/Los_Angeles', 'US Pacific', -480, observesDst: true),
  BookingTimeZone('America/Toronto', 'Canada (Toronto)', -300, observesDst: true),
  BookingTimeZone('Australia/Sydney', 'Australia (Sydney)', 600, observesDst: true),
  BookingTimeZone('UTC', 'UTC', 0),
];

/// Best guess for the device's zone from its current offset; Pakistan otherwise.
String defaultBookingTimeZone() {
  final offset = DateTime.now().timeZoneOffset.inMinutes;
  for (final z in kBookingTimeZones) {
    if (!z.observesDst && z.offsetMinutes == offset) return z.id;
  }
  return 'Asia/Karachi';
}

BookingTimeZone bookingZoneById(String id) =>
    kBookingTimeZones.firstWhere((z) => z.id == id, orElse: () => kBookingTimeZones.first);

/// "6:30 PM" from "18:30"
String formatHhmm(String hhmm) {
  final parts = hhmm.split(':');
  final h = int.tryParse(parts[0]) ?? 0;
  final m = parts.length > 1 ? parts[1] : '00';
  final h12 = h % 12 == 0 ? 12 : h % 12;
  return '$h12:$m ${h < 12 ? 'AM' : 'PM'}';
}

/// Time-of-day + start time + time zone picker used in the booking sheet.
class BookingTimePicker extends StatelessWidget {
  final DateTime date;
  final String slotKey;
  final String startTime;
  final String timeZone;
  final ValueChanged<String> onSlotChanged;
  final ValueChanged<String> onTimeChanged;
  final ValueChanged<String> onZoneChanged;

  /// Hide the zone dropdown when the zone is fixed (e.g. rescheduling keeps
  /// the booking's own zone).
  final bool showZone;

  static const _card = Color(0xFF16161E);
  static const _chip = Color(0xFF252536);
  static const _border = Color(0xFF262636);
  static const _violet = Color(0xFF7C3AED);
  static const _text = Color(0xFFF3F4F6);
  static const _sub = Color(0xFF9CA3AF);

  const BookingTimePicker({
    super.key,
    required this.date,
    required this.slotKey,
    required this.startTime,
    required this.timeZone,
    required this.onSlotChanged,
    required this.onTimeChanged,
    required this.onZoneChanged,
    this.showZone = true,
  });

  /// Disable start times already gone today, when the zone is the device's own.
  bool _isPast(String hhmm) {
    final now = DateTime.now();
    if (date.year != now.year || date.month != now.month || date.day != now.day) return false;
    final zone = bookingZoneById(timeZone);
    if (zone.observesDst || zone.offsetMinutes != now.timeZoneOffset.inMinutes) return false;
    final p = hhmm.split(':').map(int.parse).toList();
    return p[0] * 60 + p[1] <= now.hour * 60 + now.minute;
  }

  Widget _label(String t) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Text(t, style: GoogleFonts.outfit(color: _sub, fontSize: 12.5, fontWeight: FontWeight.w600, letterSpacing: 0.3)),
      );

  @override
  Widget build(BuildContext context) {
    final slot = bookingSlotByKey(slotKey) ?? kBookingSlots.first;
    final zone = bookingZoneById(timeZone);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _label('TIME OF DAY'),
        Row(
          children: [
            for (final s in kBookingSlots) ...[
              Expanded(
                child: GestureDetector(
                  onTap: () => onSlotChanged(s.key),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 150),
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    decoration: BoxDecoration(
                      color: s.key == slot.key ? _violet.withValues(alpha: 0.18) : _chip,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: s.key == slot.key ? _violet : _border, width: s.key == slot.key ? 1.4 : 1),
                    ),
                    child: Column(children: [
                      Icon(s.icon, size: 20, color: s.key == slot.key ? const Color(0xFFC4B5FD) : _sub),
                      const SizedBox(height: 4),
                      Text(s.label,
                          style: GoogleFonts.outfit(
                              color: s.key == slot.key ? _text : _sub, fontSize: 12.5, fontWeight: FontWeight.w600)),
                      Text(s.range, style: GoogleFonts.outfit(color: _sub, fontSize: 9.5)),
                    ]),
                  ),
                ),
              ),
              if (s != kBookingSlots.last) const SizedBox(width: 6),
            ],
          ],
        ),
        const SizedBox(height: 14),
        _label('START TIME'),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final t in slot.startTimes)
              Builder(builder: (_) {
                final past = _isPast(t);
                final selected = t == startTime;
                return GestureDetector(
                  onTap: past ? null : () => onTimeChanged(t),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                    decoration: BoxDecoration(
                      color: selected ? _violet : _chip,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: selected ? _violet : _border),
                    ),
                    child: Text(
                      formatHhmm(t),
                      style: GoogleFonts.outfit(
                        color: past ? _sub.withValues(alpha: 0.35) : (selected ? Colors.white : _text),
                        fontSize: 12.5,
                        fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                        decoration: past ? TextDecoration.lineThrough : null,
                      ),
                    ),
                  ),
                );
              }),
          ],
        ),
        if (showZone) ...[
        const SizedBox(height: 14),
        _label('TIME ZONE'),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          decoration: BoxDecoration(color: _chip, borderRadius: BorderRadius.circular(10), border: Border.all(color: _border)),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              value: zone.id,
              isExpanded: true,
              dropdownColor: _card,
              icon: const Icon(Icons.public_rounded, color: _sub, size: 18),
              style: GoogleFonts.outfit(color: _text, fontSize: 13.5),
              items: [
                for (final z in kBookingTimeZones)
                  DropdownMenuItem(
                    value: z.id,
                    child: Text('${z.label}  ·  ${z.gmt}', overflow: TextOverflow.ellipsis),
                  ),
              ],
              onChanged: (v) {
                if (v != null) onZoneChanged(v);
              },
            ),
          ),
        ),
        ],
      ],
    );
  }
}

/// "Sat, Dec 20, 2026 • 6:30 PM · Evening (GMT+5)" for a booking from the API;
/// a multi-day event reads "Sat, Dec 20 – Mon, Dec 22, 2026 (3 days) • 6:30 PM daily · …".
/// Uses the booking's own local start time and zone, so it reads the same
/// for both people no matter where their phone is.
String describeBookingWhen(Map booking) {
  final raw = booking['eventDate']?.toString();
  if (raw == null || raw.length < 10) return 'Date TBD';
  final day = DateTime.tryParse(raw.substring(0, 10));
  if (day == null) return 'Date TBD';
  final months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  final weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  final days = eventDaysOf(booking);
  final String date;
  if (days > 1) {
    final last = DateTime(day.year, day.month, day.day + days - 1);
    final from = '${weekdays[day.weekday - 1]}, ${months[day.month - 1]} ${day.day}${day.year != last.year ? ', ${day.year}' : ''}';
    date = '$from – ${weekdays[last.weekday - 1]}, ${months[last.month - 1]} ${last.day}, ${last.year} ($days days)';
  } else {
    date = '${weekdays[day.weekday - 1]}, ${months[day.month - 1]} ${day.day}, ${day.year}';
  }
  final start = booking['startTime']?.toString();
  if (start == null || !RegExp(r'^\d{2}:\d{2}$').hasMatch(start)) return date;
  final slot = bookingSlotByKey(booking['timeSlot']?.toString());
  final tz = booking['timeZone']?.toString();
  final zone = tz == null ? null : kBookingTimeZones.where((z) => z.id == tz).firstOrNull;
  final zoneText = zone != null ? zone.gmt : (tz ?? '');
  final extra = [if (slot != null) slot.label, if (zoneText.isNotEmpty) '($zoneText)'].join(' ');
  return '$date • ${formatHhmm(start)}${days > 1 ? ' daily' : ''}${extra.isEmpty ? '' : ' · $extra'}';
}
