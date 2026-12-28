import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import '../shared/widgets/booking_time_picker.dart';
import '../shared/booking_days.dart';

/// Propose a new date/time for a booking. Nothing changes until the other
/// person accepts; this screen says so up front and shows the exact new time
/// before sending. Returns `true` when a request was sent.
class RescheduleBookingScreen extends StatefulWidget {
  final Map<String, dynamic> booking;

  /// Name of the person who has to accept ("the photographer", "Ayesha"...).
  final String otherPartyName;

  const RescheduleBookingScreen({super.key, required this.booking, required this.otherPartyName});

  @override
  State<RescheduleBookingScreen> createState() => _RescheduleBookingScreenState();
}

class _RescheduleBookingScreenState extends State<RescheduleBookingScreen> {
  static const _violet = Color(0xFF7C3AED);
  static const _card = Color(0xFF16161E);
  static const _border = Color(0xFF262636);
  static const _sub = Color(0xFF9CA3AF);

  late DateTime _date;
  late String _slot;
  late String _start;
  late int _duration;
  late final String _zone;
  late final DateTime _origDate;
  late final String _origStart;
  late final int _origDuration;
  final _reasonCtrl = TextEditingController();
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final b = widget.booking;
    final today = DateTime.now();
    final todayDate = DateTime(today.year, today.month, today.day);
    final parsed = DateTime.tryParse((b['eventDate'] ?? '').toString().padRight(10).substring(0, 10).trim());
    _origDate = parsed == null ? todayDate : DateTime(parsed.year, parsed.month, parsed.day);
    _origStart = (b['startTime'] ?? '10:00').toString();
    _origDuration = (b['duration'] is num) ? (b['duration'] as num).round().clamp(1, 12) : 2;
    _zone = (b['timeZone'] ?? defaultBookingTimeZone()).toString();

    _date = _origDate.isBefore(todayDate) ? todayDate : _origDate;
    _start = _origStart;
    _duration = _origDuration;
    _slot = _slotFor(_start);
  }

  @override
  void dispose() {
    _reasonCtrl.dispose();
    super.dispose();
  }

  String _slotFor(String hhmm) {
    final p = hhmm.split(':');
    final minutes = (int.tryParse(p[0]) ?? 10) * 60 + (p.length > 1 ? int.tryParse(p[1]) ?? 0 : 0);
    for (final s in kBookingSlots) {
      if (minutes >= s.startMinutes && minutes < s.endMinutes) return s.key;
    }
    return kBookingSlots.first.key;
  }

  bool get _unchanged =>
      _date.year == _origDate.year &&
      _date.month == _origDate.month &&
      _date.day == _origDate.day &&
      _start == _origStart &&
      _duration == _origDuration;

  String get _newWhen =>
      '${DateFormat('EEE, d MMM yyyy').format(_date)} · ${formatHhmm(_start)} · ${_duration}h';

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(now.year, now.month, now.day),
      lastDate: now.add(const Duration(days: 365)),
      helpText: 'Pick the new shoot date',
    );
    if (picked != null) setState(() { _date = picked; _error = null; });
  }

  Future<void> _send() async {
    if (_sending || _unchanged) return;
    setState(() { _sending = true; _error = null; });
    try {
      final res = await ApiClient.post('/bookings/${widget.booking['_id'] ?? widget.booking['id']}/reschedule', {
        'proposedDate': DateFormat('yyyy-MM-dd').format(_date),
        'proposedStartTime': _start,
        'proposedDuration': _duration,
        'reason': _reasonCtrl.text.trim(),
      });
      Map<String, dynamic> body = {};
      try { body = Map<String, dynamic>.from(jsonDecode(res.body) as Map); } catch (_) {}
      if (!mounted) return;
      if (res.statusCode == 200 && body['success'] == true) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text('Request sent. ${widget.otherPartyName} will be asked to accept the new time.'),
          backgroundColor: Colors.green.shade700,
        ));
        Navigator.of(context).pop(true);
      } else {
        setState(() => _error = (body['message'] ?? "Couldn't send the request. Please try again.").toString());
      }
    } catch (_) {
      if (mounted) setState(() => _error = "Couldn't reach the server. Check your connection and try again.");
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Widget _sectionLabel(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 8, top: 4),
        child: Text(text,
            style: GoogleFonts.outfit(color: _sub, fontSize: 12.5, fontWeight: FontWeight.w600, letterSpacing: 0.3)),
      );

  @override
  Widget build(BuildContext context) {
    final zone = bookingZoneById(_zone);
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        title: Text('Request a new time',
            style: GoogleFonts.outfit(color: Colors.white, fontWeight: FontWeight.bold)),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                children: [
                  // Current time, so people compare rather than remember.
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: _card,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: _border),
                    ),
                    child: Row(children: [
                      const Icon(Icons.event_note_rounded, color: _sub),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('Currently booked for',
                              style: GoogleFonts.outfit(color: _sub, fontSize: 12)),
                          const SizedBox(height: 2),
                          Text(
                            '${describeBookingWhen(widget.booking)}'
                            '${widget.booking['duration'] != null ? ' · ${widget.booking['duration']}h${eventDaysOf(widget.booking) > 1 ? ' per day' : ''}' : ''}',
                            style: GoogleFonts.outfit(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600),
                          ),
                        ]),
                      ),
                    ]),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF60A5FA).withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      const Icon(Icons.info_outline_rounded, color: Color(0xFF60A5FA), size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Nothing changes yet. ${widget.otherPartyName} gets a notification and the booking '
                          'moves only if they accept.'
                          '${eventDaysOf(widget.booking) > 1 ? ' The event keeps its ${eventDaysOf(widget.booking)} days, starting on the new date.' : ''}',
                          style: GoogleFonts.outfit(color: const Color(0xFFBFDBFE), fontSize: 12.5, height: 1.35),
                        ),
                      ),
                    ]),
                  ),
                  const SizedBox(height: 20),

                  _sectionLabel(eventDaysOf(widget.booking) > 1 ? 'NEW FIRST DAY' : 'NEW DATE'),
                  Material(
                    color: _card,
                    borderRadius: BorderRadius.circular(12),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: _sending ? null : _pickDate,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: _border),
                        ),
                        child: Row(children: [
                          const Icon(Icons.calendar_month_rounded, color: Color(0xFFC4B5FD)),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(DateFormat('EEEE, d MMMM yyyy').format(_date),
                                style: GoogleFonts.outfit(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600)),
                          ),
                          Text('Change', style: GoogleFonts.outfit(color: const Color(0xFFC4B5FD), fontWeight: FontWeight.w600)),
                        ]),
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),

                  BookingTimePicker(
                    date: _date,
                    slotKey: _slot,
                    startTime: _start,
                    timeZone: _zone,
                    showZone: false,
                    onSlotChanged: (k) => setState(() {
                      _slot = k;
                      final times = bookingSlotByKey(k)!.startTimes;
                      if (!times.contains(_start)) _start = times.first;
                      _error = null;
                    }),
                    onTimeChanged: (t) => setState(() { _start = t; _error = null; }),
                    onZoneChanged: (_) {},
                  ),
                  const SizedBox(height: 6),
                  Text('Times are in ${zone.label} (${zone.gmt}), the booking\'s time zone.',
                      style: GoogleFonts.outfit(color: _sub, fontSize: 12)),
                  const SizedBox(height: 18),

                  _sectionLabel('DURATION'),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                    decoration: BoxDecoration(
                      color: _card,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: _border),
                    ),
                    child: Row(children: [
                      IconButton(
                        tooltip: 'One hour less',
                        onPressed: _duration > 1 ? () => setState(() => _duration--) : null,
                        icon: const Icon(Icons.remove_rounded),
                        color: Colors.white,
                      ),
                      Expanded(
                        child: Text('$_duration ${_duration == 1 ? 'hour' : 'hours'}',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.outfit(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600)),
                      ),
                      IconButton(
                        tooltip: 'One hour more',
                        onPressed: _duration < 12 ? () => setState(() => _duration++) : null,
                        icon: const Icon(Icons.add_rounded),
                        color: Colors.white,
                      ),
                    ]),
                  ),
                  const SizedBox(height: 18),

                  _sectionLabel('REASON (OPTIONAL)'),
                  TextField(
                    controller: _reasonCtrl,
                    maxLength: 200,
                    maxLines: 2,
                    style: GoogleFonts.outfit(color: Colors.white),
                    decoration: InputDecoration(
                      hintText: 'e.g. The venue moved our hall timing',
                      hintStyle: GoogleFonts.outfit(color: _sub),
                      filled: true,
                      fillColor: _card,
                      counterStyle: GoogleFonts.outfit(color: _sub, fontSize: 11),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.red.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.redAccent.withValues(alpha: 0.5)),
                      ),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        const Icon(Icons.error_outline_rounded, color: Colors.redAccent, size: 18),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(_error!, style: GoogleFonts.outfit(color: Colors.redAccent, fontSize: 13)),
                        ),
                      ]),
                    ),
                  ],
                ],
              ),
            ),

            // Sticky summary + action: always shows exactly what will be sent.
            Container(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              decoration: const BoxDecoration(
                color: _card,
                border: Border(top: BorderSide(color: _border)),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(_unchanged ? 'Pick a different date, time or duration' : 'New time',
                    style: GoogleFonts.outfit(color: _sub, fontSize: 12)),
                const SizedBox(height: 2),
                Text(_newWhen,
                    style: GoogleFonts.outfit(
                        color: _unchanged ? _sub : Colors.white, fontSize: 15, fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                SizedBox(
                  height: 50,
                  child: ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _violet,
                      foregroundColor: Colors.white,
                      disabledBackgroundColor: _violet.withValues(alpha: 0.3),
                      disabledForegroundColor: Colors.white54,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    onPressed: _sending || _unchanged ? null : _send,
                    icon: _sending
                        ? const SizedBox(
                            width: 18, height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Icon(Icons.send_rounded, size: 18),
                    label: Text(_sending ? 'Sending…' : 'Send request',
                        style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold)),
                  ),
                ),
              ]),
            ),
          ],
        ),
      ),
    );
  }
}
