import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:image_picker/image_picker.dart';
import '../core/network/api_client.dart';

class MoodBoardService {
  static Future<Map<String, dynamic>> getBoard(String bookingId) async {
    final res = await ApiClient.get('/moodboards/$bookingId');
    if (res.statusCode == 200) {
      return jsonDecode(res.body)['data'];
    }
    throw Exception(jsonDecode(res.body)['message'] ?? 'Failed to load mood board');
  }

  static Future<Map<String, dynamic>> shareBoard(String bookingId, List<String> freelancerIds) async {
    final res = await ApiClient.post('/moodboards/$bookingId/share', {
      'freelancerIds': freelancerIds,
    });
    if (res.statusCode == 200) {
      return jsonDecode(res.body)['data'];
    }
    throw Exception(jsonDecode(res.body)['message'] ?? 'Failed to share mood board');
  }

  static Future<Map<String, dynamic>> deleteImage(String bookingId, String imageId) async {
    final res = await ApiClient.delete('/moodboards/$bookingId/images/$imageId');
    if (res.statusCode == 200) {
      return jsonDecode(res.body)['data'];
    }
    throw Exception(jsonDecode(res.body)['message'] ?? 'Failed to delete image');
  }

  /// Ask the server to (re)run AI style analysis for one image.
  /// Returns the image's new `aiAnalysis` map.
  static Future<Map<String, dynamic>> analyzeImage(String bookingId, String imageId) async {
    final res = await ApiClient.post('/moodboards/$bookingId/images/$imageId/retry-ai', {});
    final body = jsonDecode(res.body);
    if (res.statusCode == 200 && body['success'] == true) {
      final data = body['data'];
      return Map<String, dynamic>.from((data is Map && data['aiAnalysis'] is Map) ? data['aiAnalysis'] : (data ?? {}));
    }
    throw Exception(body['message'] ?? 'AI analysis failed');
  }

  static MediaType _imageType(String filename) {
    final ext = filename.split('.').last.toLowerCase();
    if (ext == 'png') return MediaType('image', 'png');
    if (ext == 'webp') return MediaType('image', 'webp');
    return MediaType('image', 'jpeg');
  }

  static Future<Map<String, dynamic>> uploadImages(String bookingId, List<XFile> imageFiles) async {
    final uri = Uri.parse('${ApiClient.baseUrl}/moodboards/$bookingId/upload');
    final request = http.MultipartRequest('POST', uri);
    
    final token = await ApiClient.getToken();
    if (token != null) {
      request.headers['Authorization'] = 'Bearer $token';
    }

    for (final XFile file in imageFiles) {
      // Send bytes (not a path) so this also works on Flutter web, and set the
      // MIME type explicitly — the backend only accepts jpeg/png/webp.
      request.files.add(http.MultipartFile.fromBytes(
        'images',
        await file.readAsBytes(),
        filename: file.name,
        contentType: _imageType(file.name),
      ));
    }

    final streamedResponse = await request.send();
    final response = await http.Response.fromStream(streamedResponse);
    
    if (response.statusCode == 207 || response.statusCode == 200) {
      return jsonDecode(response.body)['data'];
    }
    throw Exception(jsonDecode(response.body)['message'] ?? 'Failed to upload images');
  }
}
