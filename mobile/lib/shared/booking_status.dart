import 'package:flutter/material.dart';

/// One place that says how a booking status looks and reads, so the
/// bookings list, booking details and messages never disagree.
class BookingStatusStyle {
  final String label; // short pill text, e.g. "CANCELLED"
  final String headline; // sentence for the details screen
  final Color fg;
  final Color bg;
  final IconData icon;
  const BookingStatusStyle(this.label, this.headline, this.fg, this.bg, this.icon);
}

String normalizeBookingStatus(dynamic raw) {
  final s = (raw ?? 'pending').toString().toLowerCase().trim();
  if (s == 'teamforming') return 'team_forming';
  if (s == 'active') return 'in_progress';
  if (s == 'declined' || s == 'denied') return 'rejected';
  return s.isEmpty ? 'pending' : s;
}

BookingStatusStyle bookingStatusStyle(dynamic raw) {
  switch (normalizeBookingStatus(raw)) {
    case 'accepted':
      return const BookingStatusStyle('ACCEPTED', 'Accepted by the photographer',
          Color(0xFF34D399), Color(0x2234D399), Icons.check_circle_outline_rounded);
    case 'confirmed':
      return const BookingStatusStyle('CONFIRMED', 'Confirmed',
          Color(0xFF34D399), Color(0x2234D399), Icons.verified_outlined);
    case 'team_forming':
      return const BookingStatusStyle('TEAM FORMING', 'Accepted: the photographer is building a team',
          Color(0xFF60A5FA), Color(0x2260A5FA), Icons.groups_outlined);
    case 'in_progress':
      return const BookingStatusStyle('IN PROGRESS', 'The shoot is in progress',
          Color(0xFF60A5FA), Color(0x2260A5FA), Icons.camera_alt_outlined);
    case 'delivered':
      return const BookingStatusStyle('DELIVERED', 'Photos delivered: waiting for the client to confirm',
          Color(0xFFC4B5FD), Color(0x22C4B5FD), Icons.photo_library_outlined);
    case 'completed':
      return const BookingStatusStyle('COMPLETED', 'Completed',
          Color(0xFFA78BFA), Color(0x22A78BFA), Icons.task_alt_rounded);
    case 'rejected':
      return const BookingStatusStyle('DECLINED', 'Declined by the photographer',
          Color(0xFFF87171), Color(0x22F87171), Icons.block_rounded);
    case 'cancelled':
      return const BookingStatusStyle('CANCELLED', 'Cancelled',
          Color(0xFFF87171), Color(0x22F87171), Icons.cancel_outlined);
    case 'pending':
    default:
      return const BookingStatusStyle('PENDING', 'Waiting for the photographer to reply',
          Color(0xFFFBBF24), Color(0x22FBBF24), Icons.hourglass_top_rounded);
  }
}

/// What to tell the person who just changed a booking's status.
String bookingStatusChangedMessage(String newStatus, {required bool byPhotographer}) {
  switch (normalizeBookingStatus(newStatus)) {
    case 'accepted':
      return 'Booking accepted. The client has been notified and can now pay.';
    case 'rejected':
      return 'Booking request declined. The client has been notified.';
    case 'cancelled':
      return byPhotographer
          ? 'Booking cancelled. The client has been notified.'
          : 'Booking request cancelled. The photographer has been notified.';
    case 'completed':
      return byPhotographer
          ? 'Booking marked as completed.'
          : 'Booking completed. You can now leave a review.';
    default:
      return 'Booking updated.';
  }
}
