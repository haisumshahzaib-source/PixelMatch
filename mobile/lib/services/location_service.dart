import 'dart:async';
import 'dart:convert';
import 'package:geolocator/geolocator.dart';
import '../core/network/api_client.dart';

// ─────────────────────────────────────────────────────────────────────────────
// LocationService — live device location → "City, CC" label.
// GPS via geolocator (Android, iOS and web), city via the backend's offline
// reverse lookup (GET /locations/reverse), so no API keys are needed.
// ─────────────────────────────────────────────────────────────────────────────
class LocationException implements Exception {
  final String label; // short text suitable for the header
  final bool canOpenSettings;
  const LocationException(this.label, {this.canOpenSettings = false});
  @override
  String toString() => label;
}

class LiveLocationData {
  final Position position;
  final String city;
  const LiveLocationData({required this.position, required this.city});
}

class LocationService {
  static const _settings = LocationSettings(
    accuracy: LocationAccuracy.medium, // city-level is plenty and saves battery
    distanceFilter: 1000,              // only report moves of 1 km or more
  );

  /// Ensures location services + permission, asking the user if needed.
  static Future<void> ensurePermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      throw const LocationException('Turn on location', canOpenSettings: true);
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      throw const LocationException('Enable location');
    }
    if (permission == LocationPermission.deniedForever) {
      throw const LocationException('Enable location', canOpenSettings: true);
    }
  }

  /// Converts coordinates to a "City, CC" label using the backend.
  static Future<String> cityFor(Position p) async {
    try {
      final res = await ApiClient.get('/locations/reverse?lat=${p.latitude}&lng=${p.longitude}');
      if (res.statusCode != 200) return 'Location unavailable';
      final data = jsonDecode(res.body)['data'] as Map<String, dynamic>?;
      return data?['display_name']?.toString() ?? 'Location unavailable';
    } catch (_) {
      return 'Location unavailable';
    }
  }

  /// One-off fetch of current position and reverse-geocoded city.
  static Future<LiveLocationData> currentLiveLocation() async {
    await ensurePermission();
    Position position;
    try {
      position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.medium,
      ).timeout(const Duration(seconds: 15));
    } on TimeoutException {
      final last = await Geolocator.getLastKnownPosition();
      if (last != null) {
        position = last;
      } else {
        throw const LocationException('Location unavailable');
      }
    }
    final city = await cityFor(position);
    return LiveLocationData(position: position, city: city);
  }

  /// One-off fetch of the current city.
  static Future<String> currentCity() async {
    final live = await currentLiveLocation();
    return live.city;
  }

  /// Live position and city stream after ensuring permission is granted
  static Stream<LiveLocationData> liveUpdates() async* {
    await ensurePermission();
    await for (final position in Geolocator.getPositionStream(locationSettings: _settings)) {
      final city = await cityFor(position);
      yield LiveLocationData(position: position, city: city);
    }
  }

  /// Live city label updates while the app is open (only after permission is granted).
  static Stream<String> cityUpdates() => liveUpdates().map((l) => l.city).distinct();

  static Future<void> openSettings() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      await Geolocator.openLocationSettings();
    } else {
      await Geolocator.openAppSettings();
    }
  }
}
