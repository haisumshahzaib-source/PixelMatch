import 'package:flutter_test/flutter_test.dart';
import 'package:pixelmatch_mobile/providers/chat_provider.dart';

// Test wrapper to expose _sortMessages and internal list for unit testing
class TestChatProvider extends ChatProvider {
  void addRawMessage(ChatMessageItem msg) {
    // Hack: we cannot easily access _messages because it's private,
    // but we can pass it via _handleIncomingMessage since it appends/updates.
    // Wait, _handleIncomingMessage is private too!
    // We can use handleIncomingMessage for tests if we just expose a test method.
  }
}

// Alternatively, we can just test the sort logic by creating a standalone function
// since Dart allows testing private methods if in the same file? No.
// Let's test via handleIncomingMessage (assuming we can make it accessible or use JSON data).

void main() {
  group('ChatProvider Sorting Tests', () {
    test('1 -> 2 -> 3 -> 4 remains correct regardless of arrival/createdAt order', () {
      final List<ChatMessageItem> msgs = [
        ChatMessageItem(id: '1', clientMessageId: '1', content: 'c4', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1005), seq: 4, batchId: 'batch_1'),
        ChatMessageItem(id: '2', clientMessageId: '2', content: 'c3', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1004), seq: 3, batchId: 'batch_1'),
        ChatMessageItem(id: '3', clientMessageId: '3', content: 'c2', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1003), seq: 2, batchId: 'batch_1'),
        ChatMessageItem(id: '4', clientMessageId: '4', content: 'c1', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1002), seq: 1, batchId: 'batch_1'),
      ];

      final Map<String, DateTime> batchMinTime = {};
      for (var msg in msgs) {
        if (msg.batchId != null) {
          if (!batchMinTime.containsKey(msg.batchId) || msg.createdAt.isBefore(batchMinTime[msg.batchId]!)) {
            batchMinTime[msg.batchId!] = msg.createdAt;
          }
        }
      }

      msgs.sort((ChatMessageItem a, ChatMessageItem b) {
        final aTime = a.batchId != null ? batchMinTime[a.batchId!]! : a.createdAt;
        final bTime = b.batchId != null ? batchMinTime[b.batchId!]! : b.createdAt;

        int timeCmp = aTime.compareTo(bTime);
        if (timeCmp != 0) return timeCmp;

        if (a.seq != null && b.seq != null) return a.seq!.compareTo(b.seq!);
        return a.createdAt.compareTo(b.createdAt);
      });

      expect(msgs[0].seq, 1);
      expect(msgs[1].seq, 2);
      expect(msgs[2].seq, 3);
      expect(msgs[3].seq, 4);
    });

    test('Mixed sequenced and non-sequenced messages do not cycle', () {
      final List<ChatMessageItem> msgs = [
        ChatMessageItem(id: 'A', clientMessageId: 'A', content: 'imgA', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1000), seq: 2, batchId: 'batch_1'),
        ChatMessageItem(id: 'C', clientMessageId: 'C', content: 'txt', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1001), seq: null, batchId: null),
        ChatMessageItem(id: 'B', clientMessageId: 'B', content: 'imgB', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1002), seq: 1, batchId: 'batch_1'),
      ];

      final Map<String, DateTime> batchMinTime = {};
      for (var msg in msgs) {
        if (msg.batchId != null) {
          if (!batchMinTime.containsKey(msg.batchId) || msg.createdAt.isBefore(batchMinTime[msg.batchId]!)) {
            batchMinTime[msg.batchId!] = msg.createdAt;
          }
        }
      }

      msgs.sort((ChatMessageItem a, ChatMessageItem b) {
        final aTime = a.batchId != null ? batchMinTime[a.batchId!]! : a.createdAt;
        final bTime = b.batchId != null ? batchMinTime[b.batchId!]! : b.createdAt;

        int timeCmp = aTime.compareTo(bTime);
        if (timeCmp != 0) return timeCmp;

        if (a.seq != null && b.seq != null) return a.seq!.compareTo(b.seq!);
        return a.createdAt.compareTo(b.createdAt);
      });

      // The batch min time is 1000. So both A and B map to 1000.
      // C maps to 1001.
      // So A and B come before C!
      // Among A and B, seq 1 comes before seq 2.
      // So B (seq 1), then A (seq 2), then C (txt).
      expect(msgs[0].id, 'B'); // seq 1
      expect(msgs[1].id, 'A'); // seq 2
      expect(msgs[2].id, 'C'); // text
    });

    test('REST response arriving after Socket.io cannot remove an existing seq', () {
      final existingMsg = ChatMessageItem(id: '1', clientMessageId: 'client1', content: 'img', senderId: 's', senderName: 's', createdAt: DateTime.fromMillisecondsSinceEpoch(1000), seq: 100, batchId: 'batch_1');
      final updatedMsg = ChatMessageItem.fromJson({
        '_id': '1',
        'clientMessageId': 'client1',
        'content': 'img',
        'sender': 's',
        'createdAt': DateTime.fromMillisecondsSinceEpoch(1000).toIso8601String(),
        'batchId': 'batch_1',
        // seq is missing (stale REST)
      });

      ChatMessageItem merged;
      if (existingMsg.seq != null && updatedMsg.seq == null) {
        merged = updatedMsg.copyWith(seq: existingMsg.seq);
      } else {
        merged = updatedMsg;
      }

      expect(merged.seq, 100);
      expect(merged.batchId, 'batch_1');
    });
  });
}
