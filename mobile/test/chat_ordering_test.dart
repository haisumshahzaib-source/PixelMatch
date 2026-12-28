import 'package:flutter_test/flutter_test.dart';
import 'package:pixelmatch_mobile/providers/chat_provider.dart';

ChatMessageItem m(String id, DateTime t, {int? seq, bool confirmed = true, String sender = 'a'}) => ChatMessageItem(
      id: id,
      clientMessageId: id,
      content: id,
      senderId: sender,
      senderName: sender,
      createdAt: t,
      seq: seq,
      isConfirmed: confirmed,
      status: confirmed ? MessageStatus.sent : MessageStatus.sending,
    );

void main() {
  final t0 = DateTime.utc(2026, 12, 6, 10);

  test('stored messages sort by server time, then seq', () {
    final list = [
      m('c', t0.add(const Duration(seconds: 2)), seq: 3),
      m('a', t0, seq: 1),
      m('b2', t0.add(const Duration(seconds: 1)), seq: 2),
      m('b1', t0.add(const Duration(seconds: 1)), seq: 1), // same ms, lower seq first
    ]..sort(ChatProvider.compareMessages);
    expect(list.map((e) => e.id), ['a', 'b1', 'b2', 'c']);
  });

  test('pending (optimistic) messages always stay below stored ones', () {
    // Phone clock 1h behind the server: pending must still be last
    final list = [
      m('pending', t0.subtract(const Duration(hours: 1)), confirmed: false),
      m('stored2', t0.add(const Duration(seconds: 5)), seq: 2),
      m('stored1', t0, seq: 1),
    ]..sort(ChatProvider.compareMessages);
    expect(list.map((e) => e.id), ['stored1', 'stored2', 'pending']);
  });

  test('receipt status: sent → delivered → read, sender ignored', () {
    expect(ChatMessageItem.receiptStatus('me', [], []), MessageStatus.sent);
    expect(ChatMessageItem.receiptStatus('me', ['me'], ['me']), MessageStatus.sent);
    expect(ChatMessageItem.receiptStatus('me', [], ['you']), MessageStatus.delivered);
    expect(ChatMessageItem.receiptStatus('me', ['you'], ['you']), MessageStatus.read);
  });

  test('fromJson reads image attachment and receipts', () {
    final msg = ChatMessageItem.fromJson({
      '_id': 'x1',
      'clientMessageId': 'img_1',
      'sender': {'_id': 'me', 'fullName': 'Me'},
      'content': '',
      'messageType': 'image',
      'attachment': {'url': 'https://res.cloudinary.com/demo/a.jpg'},
      'readBy': [{'_id': 'you'}],
      'deliveredTo': ['you'],
      'seq': 7,
      'createdAt': '2026-12-06T10:00:00.000Z',
    });
    expect(msg.isImage, true);
    expect(msg.attachmentUrl, 'https://res.cloudinary.com/demo/a.jpg');
    expect(msg.status, MessageStatus.read);
    expect(msg.seq, 7);
    expect(msg.isConfirmed, true);
  });
}
