import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:image_picker/image_picker.dart';
import '../core/network/api_client.dart';

/// Delivery categories in the order the client sees them.
const List<String> kAlbumCategories = [
  'solo_half',
  'solo_full',
  'couple_half',
  'couple_full',
  'unsorted',
];

const Map<String, String> kAlbumCategoryLabels = {
  'solo_half': 'Solo · Half body',
  'solo_full': 'Solo · Full body',
  'couple_half': 'Couple · Half body',
  'couple_full': 'Couple · Full body',
  'unsorted': 'Unsorted',
};

const Map<String, String> kUnsortedReasonLabels = {
  'low_confidence': "Auto-sort wasn't sure",
  'other': 'Not a solo or couple shot, or framing unclear',
  'error': "Couldn't be sorted. Choose a category",
};

/// Backend minimum; the server enforces it too.
const int kMinDeliveryPhotos = 20;

/// Upload request size (backend accepts up to 10 files per request).
const int kAlbumUploadBatchSize = 10;

class AlbumService {
  /// Returns the album, or null when nothing has been uploaded/delivered yet.
  static Future<Map<String, dynamic>?> getAlbum(String bookingId) async {
    final res = await ApiClient.get('/albums/$bookingId');
    if (res.statusCode == 200) return jsonDecode(res.body)['data'];
    if (res.statusCode == 404) return null;
    throw Exception(_message(res, 'Failed to load photos'));
  }

  static MediaType _imageType(String filename) {
    final ext = filename.split('.').last.toLowerCase();
    if (ext == 'png') return MediaType('image', 'png');
    if (ext == 'webp') return MediaType('image', 'webp');
    return MediaType('image', 'jpeg');
  }

  /// Uploads [files] in batches, reporting how many have been sent.
  static Future<void> uploadPhotos(
    String bookingId,
    List<XFile> files, {
    void Function(int uploaded, int total)? onProgress,
  }) async {
    final uri = Uri.parse('${ApiClient.baseUrl}/albums/$bookingId/photos');
    final token = await ApiClient.getToken();
    var uploaded = 0;
    onProgress?.call(0, files.length);
    for (var i = 0; i < files.length; i += kAlbumUploadBatchSize) {
      final batch = files.skip(i).take(kAlbumUploadBatchSize).toList();
      final request = http.MultipartRequest('POST', uri);
      if (token != null) request.headers['Authorization'] = 'Bearer $token';
      for (final file in batch) {
        request.files.add(http.MultipartFile.fromBytes(
          'photos',
          await file.readAsBytes(),
          filename: file.name,
          contentType: _imageType(file.name),
        ));
      }
      final response = await http.Response.fromStream(
        await request.send().timeout(const Duration(minutes: 2)),
      );
      if (response.statusCode != 201) {
        throw Exception(_message(response, 'Upload failed after $uploaded photo(s)'));
      }
      uploaded += batch.length;
      onProgress?.call(uploaded, files.length);
    }
  }

  /// Starts auto-sorting. Throws with the server's message on 400/409/503.
  static Future<void> startSort(String bookingId) async {
    final res = await ApiClient.post('/albums/$bookingId/sort', {});
    if (res.statusCode != 202) throw Exception(_message(res, 'Could not start sorting'));
  }

  /// Saves categories and order. [photos] must list every photo in display order.
  static Future<void> saveOrder(String bookingId, List<Map<String, dynamic>> photos) async {
    final res = await ApiClient.put('/albums/$bookingId/order', {
      'photos': photos
          .map((p) => {'photoId': p['_id'], 'category': p['category'] ?? 'unsorted'})
          .toList(),
    });
    if (res.statusCode != 200) throw Exception(_message(res, 'Could not save order'));
  }

  static Future<void> sendToClient(String bookingId) async {
    final res = await ApiClient.post('/albums/$bookingId/deliver', {});
    if (res.statusCode != 200) throw Exception(_message(res, 'Could not send photos'));
  }

  static String _message(http.Response res, String fallback) {
    try {
      final body = jsonDecode(res.body);
      if (body is Map && body['message'] is String) return body['message'];
    } catch (_) {}
    return fallback;
  }
}

/// Photos grouped by category, each group in its current order.
Map<String, List<Map<String, dynamic>>> groupAlbumPhotos(List<dynamic> photos) {
  final groups = {for (final c in kAlbumCategories) c: <Map<String, dynamic>>[]};
  final sorted = photos.map((p) => Map<String, dynamic>.from(p as Map)).toList()
    ..sort((a, b) => ((a['sortIndex'] ?? 0) as num).compareTo((b['sortIndex'] ?? 0) as num));
  for (final p in sorted) {
    final category = groups.containsKey(p['category']) ? p['category'] as String : 'unsorted';
    p['category'] = category;
    groups[category]!.add(p);
  }
  return groups;
}

/// Flatten groups back into delivery order.
List<Map<String, dynamic>> flattenAlbumGroups(Map<String, List<Map<String, dynamic>>> groups) =>
    [for (final c in kAlbumCategories) ...groups[c]!];

/// Why the photographer cannot send yet, or null when sending is allowed.
String? albumSendBlocker({
  required int total,
  required int unsorted,
  bool busy = false,
}) {
  if (total < kMinDeliveryPhotos) {
    return 'Upload at least $kMinDeliveryPhotos photos to send (${kMinDeliveryPhotos - total} more needed).';
  }
  if (unsorted > 0) return 'Move $unsorted Unsorted photo(s) into a category to send.';
  if (busy) return 'Please wait…';
  return null;
}
