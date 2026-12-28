import 'package:intl/intl.dart';

/// Shared display rules so every screen shows ratings, prices and fallback
/// avatars the same way, and never shows made-up values.

/// Formatted rating ("4.7"), or null when the photographer has no reviews yet
/// (callers then show a "New" pill instead of a star rating).
String? ratingText(Map<dynamic, dynamic> profile) {
  final reviews = (profile['totalReviews'] as num?) ?? 0;
  final rating = profile['averageRating'] as num?;
  if (reviews <= 0 || rating == null) return null;
  return rating.toStringAsFixed(1);
}

final NumberFormat _pkr = NumberFormat('#,##0', 'en_US');

/// "PKR 25,000", or "Price on request" when no price is set.
String formatPkr(dynamic value) {
  final amount = value is num ? value : num.tryParse('${value ?? ''}');
  if (amount == null || amount <= 0) return 'Price on request';
  return 'PKR ${_pkr.format(amount)}';
}

/// Initials avatar for people without a photo, seeded only from their name.
String initialsAvatarUrl(String? name) =>
    'https://api.dicebear.com/7.x/initials/png?seed=${Uri.encodeComponent((name == null || name.trim().isEmpty) ? '?' : name.trim())}';
