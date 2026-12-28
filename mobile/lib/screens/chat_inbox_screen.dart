import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import '../providers/chat_inbox_provider.dart';
import '../providers/auth_provider.dart';
import 'chat_screen.dart';

class ChatInboxScreen extends StatefulWidget {
  const ChatInboxScreen({super.key});

  @override
  State<ChatInboxScreen> createState() => _ChatInboxScreenState();
}

class _ChatInboxScreenState extends State<ChatInboxScreen> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Always load on open; don't wait for the live socket to connect.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) Provider.of<ChatInboxProvider>(context, listen: false).fetchInbox();
    });
  }

  // New messages arrive live (inbox:update); this catches anything missed
  // while the app was in the background.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      Provider.of<ChatInboxProvider>(context, listen: false).fetchInbox();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  String _formatTime(String? dateStr) {
    if (dateStr == null) return '';
    final dt = DateTime.parse(dateStr).toLocal();
    final now = DateTime.now();
    final diff = now.difference(dt);
    if (diff.inDays > 7) {
      return '${dt.day}/${dt.month}/${dt.year}';
    } else if (diff.inDays > 0) {
      return '${diff.inDays}d ago';
    } else if (diff.inHours > 0) {
      return '${diff.inHours}h ago';
    } else if (diff.inMinutes > 0) {
      return '${diff.inMinutes}m ago';
    } else {
      return 'Just now';
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    final currentUserId = (auth.user?['_id'] ?? auth.user?['id'] ?? '').toString();
    Provider.of<ChatInboxProvider>(context, listen: false).currentUserId = currentUserId;

    return Scaffold(
      backgroundColor: const Color(0xFF0D0D12),
      appBar: AppBar(
        title: Text('Inbox', style: GoogleFonts.outfit(fontWeight: FontWeight.bold)),
        backgroundColor: const Color(0xFF0D0D12),
        elevation: 0,
      ),
      body: Consumer<ChatInboxProvider>(
        builder: (context, inbox, child) {
          if (inbox.channels.isEmpty && (inbox.isLoading || (!inbox.hasLoaded && !inbox.hasError))) {
            return const Center(child: CircularProgressIndicator(color: Color(0xFF0066FF)));
          }

          if (inbox.hasError && inbox.channels.isEmpty) {
            return Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.error_outline, color: Colors.red, size: 48),
                  const SizedBox(height: 12),
                  Text("Couldn't load your conversations", style: GoogleFonts.outfit(color: Colors.white, fontSize: 16)),
                  const SizedBox(height: 6),
                  Text('Check your connection and try again.',
                      style: GoogleFonts.outfit(color: const Color(0xFFA0A0AB), fontSize: 13)),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: inbox.fetchInbox,
                    child: const Text('Retry'),
                  ),
                ],
              ),
            );
          }

          if (inbox.channels.isEmpty) {
            // Scrollable so pull-to-refresh works on the empty state too.
            return RefreshIndicator(
              onRefresh: inbox.fetchInbox,
              color: AppColors.brandBlue,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  SizedBox(height: MediaQuery.of(context).size.height * 0.35),
                  Center(
                    child: Text(
                      'No conversations yet',
                      style: GoogleFonts.outfit(color: const Color(0xFFA0A0AB), fontSize: 16),
                    ),
                  ),
                ],
              ),
            );
          }

          return RefreshIndicator(
            onRefresh: inbox.fetchInbox,
            color: AppColors.brandBlue,
            child: ListView.builder(
              itemCount: inbox.channels.length,
              itemBuilder: (context, index) {
                final channel = inbox.channels[index];
                final bookingTitle = channel['bookingTitle'] ?? 'Booking';
                final channelType = channel['channelType'] ?? 'CLIENT';
                final isConversation = channel['isConversation'] == true;
                final lastMessage = channel['lastMessage'];
                final unreadCount = channel['unreadCount'] ?? 0;
                final isReadOnly = channel['readOnly'] == true;

                final counterparts = channel['counterparts'] is List ? channel['counterparts'] as List : const [];
                final partner = counterparts.isNotEmpty && counterparts[0] is Map ? counterparts[0] as Map : null;
                final partnerName = partner?['name']?.toString();
                final String? avatarUrl =
                    (partner?['avatar']?.toString().isNotEmpty ?? false) ? ApiClient.mediaUrl(partner!['avatar'].toString()) : null;
                final title = isConversation && partnerName != null ? partnerName : bookingTitle.toString();

                String displayMsg = '';
                bool lastIsMine = false;
                IconData? tickIcon;
                Color tickColor = const Color(0xFFA0A0AB);
                if (lastMessage is Map) {
                  final sender = lastMessage['sender'];
                  final senderId = (sender is Map ? (sender['_id'] ?? sender['id']) : (lastMessage['senderId'] ?? sender))
                      ?.toString();
                  final senderName = sender is Map
                      ? (sender['fullName'] ?? 'User')
                      : (lastMessage['senderName'] ?? 'User');
                  final isImage = lastMessage['messageType'] == 'image';
                  final content = isImage ? '📷 Photo' : (lastMessage['content'] ?? '').toString();
                  lastIsMine = senderId == currentUserId;
                  if (lastIsMine) {
                    displayMsg = isConversation ? content : 'You: $content';
                    if (isConversation) {
                      List ids(dynamic r) => r is List ? r.map((e) => e is Map ? e['_id'].toString() : e.toString()).toList() : [];
                      bool others(List l) => l.any((id) => id != currentUserId);
                      if (others(ids(lastMessage['readBy']))) {
                        tickIcon = Icons.done_all_rounded;
                        tickColor = const Color(0xFF53BDEB);
                      } else if (others(ids(lastMessage['deliveredTo']))) {
                        tickIcon = Icons.done_all_rounded;
                      } else {
                        tickIcon = Icons.done_rounded;
                      }
                    }
                  } else {
                    displayMsg = isConversation ? content : '$senderName: $content';
                  }
                }

                return InkWell(
                  onTap: () async {
                    if (isConversation) {
                      if (unreadCount > 0) inbox.markConversationRead(channel['channelId'].toString());
                    } else {
                      final seq = channel['seq'];
                      if (seq != null) inbox.markChannelRead(channel['channelId'], seq);
                    }
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => ChatScreen(
                          bookingId: (isConversation ? channel['channelId'] : channel['bookingId']).toString(),
                          currentUserId: currentUserId,
                          initialChannel: channelType,
                          showTeamTab: !isConversation,
                          isConversation: isConversation,
                          chatTitle: title,
                          chatAvatar: avatarUrl,
                          chatUserId: partner?['id']?.toString(),
                        ),
                      ),
                    );
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: const BoxDecoration(
                      border: Border(bottom: BorderSide(color: Color(0xFF16161F))),
                    ),
                    child: Row(
                      children: [
                        CircleAvatar(
                          radius: 26,
                          backgroundColor: const Color(0xFF252536),
                          backgroundImage: avatarUrl != null ? NetworkImage(avatarUrl) : null,
                          child: avatarUrl == null
                              ? Text(
                                  title.isNotEmpty ? title.trim()[0].toUpperCase() : '?',
                                  style: GoogleFonts.outfit(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w600),
                                )
                              : null,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      isConversation ? title : '$bookingTitle ($channelType)',
                                      style: GoogleFonts.outfit(
                                        color: Colors.white,
                                        fontWeight: unreadCount > 0 ? FontWeight.bold : FontWeight.w600,
                                        fontSize: 16,
                                      ),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  Row(
                                    children: [
                                      if (isReadOnly)
                                        Padding(
                                          padding: const EdgeInsets.only(right: 8.0),
                                          child: Text(
                                            'Read Only',
                                            style: GoogleFonts.outfit(
                                              color: const Color(0xFFA0A0AB),
                                              fontSize: 10,
                                              fontStyle: FontStyle.italic,
                                            ),
                                          ),
                                        ),
                                      Text(
                                        _formatTime(channel['lastMessageAt']),
                                        style: GoogleFonts.outfit(
                                          color: unreadCount > 0 ? const Color(0xFFA78BFA) : const Color(0xFFA0A0AB),
                                          fontSize: 12,
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  if (tickIcon != null) ...[
                                    Icon(tickIcon, size: 16, color: tickColor),
                                    const SizedBox(width: 3),
                                  ],
                                  Expanded(
                                    child: Text(
                                      displayMsg,
                                      style: GoogleFonts.outfit(
                                        color: unreadCount > 0 ? Colors.white : const Color(0xFFA0A0AB),
                                        fontSize: 14,
                                        fontWeight: unreadCount > 0 ? FontWeight.w500 : FontWeight.normal,
                                      ),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  if (unreadCount > 0)
                                    Container(
                                      margin: const EdgeInsets.only(left: 8),
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF7C3AED),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      constraints: const BoxConstraints(minWidth: 20),
                                      child: Center(
                                        child: Text(
                                          unreadCount > 99 ? '99+' : unreadCount.toString(),
                                          style: GoogleFonts.outfit(
                                            color: Colors.white,
                                            fontSize: 12,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
