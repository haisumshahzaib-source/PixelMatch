// A photographer sending several photos in chat: they are uploaded and
// classified first, then sent in album delivery order (solo half, solo full,
// couple half, couple full, unsorted), keeping the picked order within a group.
// The HTTP server and the socket are fakes: nothing leaves the test.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pixelmatch_mobile/providers/chat_provider.dart';
import 'package:pixelmatch_mobile/services/chat_socket_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Records what is sent, in order, and stores each message with a rising seq.
class FakeSocket implements ChatSocketService {
  final sentUrls = <String>[];
  final failUrls = <String>{};
  var _seq = 0;

  @override
  bool get isConnected => true;
  @override
  String? activeConversationId;
  @override
  Future<void> connect() async {}
  @override
  Future<Map<String, dynamic>> joinConversation(String conversationId) async => {'success': true};
  @override
  Future<Map<String, dynamic>> watchPresence(String userId) async => {'success': true};
  @override
  void markConversationRead(String conversationId) {}

  @override
  Future<Map<String, dynamic>> sendConversationMessage({
    required String conversationId,
    required String content,
    required String clientMessageId,
    String? messageType,
    Map<String, dynamic>? attachment,
  }) async {
    final url = attachment?['url'] as String;
    if (failUrls.contains(url)) return {'success': false, 'message': 'Network error'};
    sentUrls.add(url);
    _seq++;
    return {
      'success': true,
      'data': {
        '_id': 'srv_$_seq',
        'clientMessageId': clientMessageId,
        'sender': {'_id': 'me', 'fullName': 'Me'},
        'content': '',
        'messageType': 'image',
        'attachment': {'url': url},
        'seq': _seq,
        'createdAt': DateTime.utc(2026, 12, 13, 10, 0, _seq).toIso8601String(),
      },
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) {
    final name = invocation.memberName.toString();
    if (invocation.isGetter && name.contains('"on')) return const Stream<Never>.empty();
    return null;
  }
}

/// Category from the file name: "solo_half_a.jpg" → rank 0 … "group_x.jpg" → unsorted.
const _ranks = {'solo_half': 0, 'solo_full': 1, 'couple_half': 2, 'couple_full': 3};

http.Client fakeServer({required List<bool> classifyFlags, Set<String> failUploads = const {}}) => MockClient((req) async {
      if (req.method == 'GET') return http.Response(jsonEncode({'success': true, 'data': []}), 200);
      final body = latin1.decode(req.bodyBytes);
      final fileName = RegExp(r'filename="([^"]+)"').firstMatch(body)!.group(1)!;
      final classify = body.contains('name="classify"');
      classifyFlags.add(classify);
      if (failUploads.contains(fileName)) {
        return http.Response(jsonEncode({'success': false, 'message': 'Upload failed'}), 500);
      }
      final key = _ranks.keys.firstWhere(fileName.startsWith, orElse: () => 'unsorted');
      final rank = _ranks[key] ?? 4;
      // A slow first photo must not change the final order.
      if (fileName.endsWith('_slow.jpg')) await Future<void>.delayed(const Duration(milliseconds: 50));
      return http.Response(
        jsonEncode({
          'success': true,
          'data': {
            'url': 'https://cdn.test/$fileName',
            'publicId': fileName,
            'bytes': 3,
            if (classify && !fileName.startsWith('noclass')) 'deliverySort': {'category': key, 'reason': null, 'rank': rank},
          },
        }),
        201,
      );
    });

List<({Uint8List bytes, String name})> photos(List<String> names) =>
    [for (final n in names) (bytes: Uint8List.fromList([1, 2, 3]), name: n)];

Future<(ChatProvider, FakeSocket)> openChat(http.Client client) async {
  final socket = FakeSocket();
  final provider = ChatProvider(socketService: socket);
  await http.runWithClient(
    () => provider.initialize('conv1', isConversation: true, currentUserId: 'me', partnerUserId: 'you'),
    () => client,
  );
  return (provider, socket);
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('photographer: sent in delivery order, picked order kept within a group', () async {
    final flags = <bool>[];
    final client = fakeServer(classifyFlags: flags);
    final (provider, socket) = await openChat(client);
    final picked = ['couple_full_a.jpg', 'group_x.jpg', 'solo_full_a_slow.jpg', 'couple_half_a.jpg', 'solo_half_a.jpg', 'solo_full_b.jpg', 'solo_half_b.jpg'];

    await http.runWithClient(() => provider.sendImages(photos(picked), senderId: 'me', sortForDelivery: true), () => client);

    expect(flags, everyElement(true), reason: 'every upload asks for classification');
    expect(socket.sentUrls.map((u) => u.split('/').last), [
      'solo_half_a.jpg',
      'solo_half_b.jpg',
      'solo_full_a_slow.jpg',
      'solo_full_b.jpg',
      'couple_half_a.jpg',
      'couple_full_a.jpg',
      'group_x.jpg',
    ]);
    expect(provider.messages.map((m) => m.attachmentUrl!.split('/').last).toList(),
        socket.sentUrls.map((u) => u.split('/').last).toList(),
        reason: 'the sender sees the same order the other person receives');
    expect(provider.photoSort, isNull, reason: 'the progress strip goes away');
  });

  test('a failed upload shows Retry; a photo without a category is still sent, last', () async {
    final flags = <bool>[];
    final client = fakeServer(classifyFlags: flags, failUploads: {'solo_half_bad.jpg'});
    final (provider, socket) = await openChat(client);

    await http.runWithClient(
      () => provider.sendImages(photos(['noclass_1.jpg', 'couple_full_a.jpg', 'solo_half_bad.jpg', 'solo_full_a.jpg']),
          senderId: 'me', sortForDelivery: true),
      () => client,
    );

    expect(socket.sentUrls.map((u) => u.split('/').last), ['solo_full_a.jpg', 'couple_full_a.jpg', 'noclass_1.jpg']);
    final failed = provider.messages.where((m) => m.status == MessageStatus.failed).toList();
    expect(failed, hasLength(1));
    expect(failed.single.localFileName, 'solo_half_bad.jpg');
  });

  test('a photo whose send fails stays in the chat as failed; the rest still go', () async {
    final flags = <bool>[];
    final client = fakeServer(classifyFlags: flags);
    final (provider, socket) = await openChat(client);
    socket.failUrls.add('https://cdn.test/solo_half_a.jpg');

    await http.runWithClient(
      () => provider.sendImages(photos(['couple_half_a.jpg', 'solo_half_a.jpg']), senderId: 'me', sortForDelivery: true),
      () => client,
    );

    expect(socket.sentUrls.map((u) => u.split('/').last), ['couple_half_a.jpg']);
    expect(provider.messages.where((m) => m.status == MessageStatus.failed), hasLength(1));
  });

  test('without sorting (client, or a single photo): picked order, no classification', () async {
    final flags = <bool>[];
    final client = fakeServer(classifyFlags: flags);
    final (provider, socket) = await openChat(client);

    await http.runWithClient(
      () => provider.sendImages(photos(['couple_full_a.jpg', 'solo_half_a.jpg']), senderId: 'me'),
      () => client,
    );
    await http.runWithClient(
      () => provider.sendImages(photos(['couple_half_z.jpg']), senderId: 'me', sortForDelivery: true),
      () => client,
    );

    expect(flags, everyElement(false));
    expect(socket.sentUrls.map((u) => u.split('/').last), ['couple_full_a.jpg', 'solo_half_a.jpg', 'couple_half_z.jpg']);
  });
}
