import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/chat_provider.dart';
import '../core/theme/app_theme.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'package:image_picker/image_picker.dart';
import 'dart:convert';
import 'dart:typed_data';
import '../core/network/api_client.dart';
import '../providers/auth_provider.dart';
import '../shared/widgets/profile_setup_guide.dart';
import 'photographer_profile_screen.dart';

class ChatScreen extends StatefulWidget {
  final String bookingId;
  final String currentUserId;
  final String initialChannel; // 'CLIENT' or 'TEAM'
  final bool showTeamTab;
  final bool isConversation;
  final String? chatTitle;
  final String? chatAvatar;
  final String? chatUserId;

  const ChatScreen({
    super.key,
    required this.bookingId,
    required this.currentUserId,
    this.initialChannel = 'CLIENT',
    this.showTeamTab = true,
    this.isConversation = false,
    this.chatTitle,
    this.chatAvatar,
    this.chatUserId,
  });

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final TextEditingController _messageController = TextEditingController();
  final ScrollController _scrollController = ScrollController();
  late ChatProvider _chatProvider;

  @override
  void initState() {
    super.initState();
    _chatProvider = ChatProvider();
    _chatProvider.initialize(
      widget.bookingId,
      initialChannel: widget.initialChannel,
      isConversation: widget.isConversation,
      currentUserId: widget.currentUserId,
      partnerUserId: widget.chatUserId,
    );

    _scrollController.addListener(_onScroll);
    _chatProvider.addListener(_onProviderChanged);
    _checkProfileGate();
  }

  // ── Photographer profile gate (direct conversations only) ────────────────
  // Photographers must finish their profile before messaging. We check up
  // front so the guide shows before they type, and also react if the server
  // refuses a send (e.g. they removed a package in another tab).
  ProfileCompleteness? _myCompleteness;
  bool _guideOpen = false;

  bool get _actingAsPhotographer {
    final auth = Provider.of<AuthProvider>(context, listen: false);
    return auth.mode == 'photographer';
  }

  bool get _isGated =>
      widget.isConversation && _myCompleteness != null && !_myCompleteness!.isComplete;

  Future<void> _checkProfileGate() async {
    if (!widget.isConversation || !_actingAsPhotographer) return;
    final c = await ProfileCompleteness.fetchMine();
    if (mounted) setState(() => _myCompleteness = c);
  }

  void _onProviderChanged() {
    final gate = _chatProvider.profileGate;
    if (gate == null) return;
    final blockedText = _chatProvider.consumeProfileGate();
    if (blockedText != null && _messageController.text.isEmpty) {
      _messageController.text = blockedText; // don't lose what they typed
    }
    final c = gate.isNotEmpty ? ProfileCompleteness.fromJson(gate) : null;
    setState(() => _myCompleteness = c ?? _myCompleteness);
    WidgetsBinding.instance.addPostFrameCallback((_) => _openProfileGuide());
  }

  Future<void> _openProfileGuide() async {
    if (_guideOpen || !mounted) return;
    final c = _myCompleteness ?? await ProfileCompleteness.fetchMine();
    if (c == null || !mounted) return;
    _guideOpen = true;
    final stepKey = await showProfileSetupGuide(
      context,
      c,
      title: 'Complete your profile to message',
      subtitle: 'Clients reply more when they can see your work, gear and prices. '
          'Finish these steps and your message is ready to send.',
    );
    _guideOpen = false;
    if (stepKey == null || !mounted) return;

    await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => PhotographerProfileScreen(setupStep: stepKey)),
    );
    if (!mounted) return;

    final fresh = await ProfileCompleteness.fetchMine();
    if (!mounted) return;
    setState(() => _myCompleteness = fresh);
    if (fresh != null && fresh.isComplete) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text("You're all set. Go ahead and send your message!"),
        backgroundColor: Color(0xFF22C55E),
      ));
    } else if (fresh != null) {
      _openProfileGuide(); // keep guiding through the remaining steps
    }
  }

  void _onScroll() {
    if (_scrollController.position.pixels <= 100 &&
        !_chatProvider.isLoading &&
        _chatProvider.hasMoreHistory) {
      _chatProvider.fetchHistory(isLoadMore: true);
    }
  }

  @override
  void dispose() {
    _chatProvider.removeListener(_onProviderChanged);
    _messageController.dispose();
    _scrollController.dispose();
    _chatProvider.dispose();
    super.dispose();
  }

  void _sendMessage() {
    final text = _messageController.text;
    if (text.trim().isEmpty) return;
    if (_isGated) {
      _openProfileGuide(); // keep the text in the box
      return;
    }

    _chatProvider.sendMessage(text, senderId: widget.currentUserId);
    _chatProvider.onComposerChanged('');
    _messageController.clear();
    setState(() {});
    
    // Auto-scroll to bottom after sending (since reverse: true, bottom is 0.0)
    Future.delayed(const Duration(milliseconds: 100), () {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          0.0,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _pickAndSendImage() async {
    if (_isGated) {
      _openProfileGuide();
      return;
    }
    final picker = ImagePicker();
    final picked = await picker.pickMultiImage(imageQuality: 85, maxWidth: 2048, limit: 10);
    if (picked.isNotEmpty) {
      // Read all bytes first so the photos go out in exactly the picked order
      final images = <({Uint8List bytes, String name})>[];
      for (final f in picked) {
        images.add((bytes: await f.readAsBytes(), name: f.name));
      }
      // A photographer's batch goes out in album delivery order (solo half,
      // solo full, couple half, couple full); everyone else's in picked order.
      _chatProvider.sendImages(images,
          senderId: widget.currentUserId, sortForDelivery: _actingAsPhotographer && images.length > 1);
      
      // Auto-scroll to bottom
      Future.delayed(const Duration(milliseconds: 100), () {
        if (_scrollController.hasClients) {
          _scrollController.animateTo(
            0.0,
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOut,
          );
        }
      });
    }
  }

  Future<void> _viewProfile() async {
    if (widget.chatUserId == null) return;
    try {
      final res = await ApiClient.get('/users/public/${widget.chatUserId}');
      if (!mounted) return;
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final user = body['data'];
        
        // If photographer, go to photographer profile
        if (user['role'] == 'photographer' && user['photographerProfile'] != null) {
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => PhotographerProfileScreen(
                photographerData: {'user': user, ...user['photographerProfile']},
              ),
            ),
          );
          return;
        }

        // Otherwise just show a modal
        showModalBottomSheet(
          context: context,
          backgroundColor: const Color(0xFF16161E),
          shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
          builder: (ctx) => Container(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                CircleAvatar(
                  radius: 40,
                  backgroundImage: user['avatar'] != null ? NetworkImage(user['avatar']) : null,
                  child: user['avatar'] == null ? const Icon(Icons.person, size: 40) : null,
                ),
                const SizedBox(height: 16),
                Text(user['fullName'] ?? 'Client', style: GoogleFonts.outfit(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                Text(user['role']?.toUpperCase() ?? 'CLIENT', style: const TextStyle(color: AppColors.primaryBlue, fontSize: 14, fontWeight: FontWeight.w600)),
                const SizedBox(height: 32),
              ],
            ),
          ),
        );
      }
    } catch (e) {
      // Ignored
    }
  }

  void _confirmClearChat() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF16161E),
        title: const Text('Clear Chat', style: TextStyle(color: Colors.white)),
        content: const Text('Are you sure you want to clear this chat? It will only be removed for you.', style: TextStyle(color: AppColors.textMuted)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel', style: TextStyle(color: Colors.white)),
          ),
          TextButton(
            onPressed: () {
              Navigator.pop(ctx);
              _chatProvider.clearChat().then((_) {
                if (mounted) Navigator.pop(context);
              });
            },
            child: const Text('Clear', style: TextStyle(color: Colors.redAccent)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider.value(
      value: _chatProvider,
      child: Scaffold(
        backgroundColor: const Color(0xFF0D0D11),
        appBar: AppBar(
          backgroundColor: const Color(0xFF0D0D11),
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back, color: Colors.white),
            onPressed: () => Navigator.pop(context),
          ),
          title: GestureDetector(
            onTap: _viewProfile,
            child: Row(
              children: [
                if (widget.chatAvatar != null) ...[
                  CircleAvatar(
                    radius: 18,
                    backgroundColor: const Color(0xFF252536),
                    backgroundImage: NetworkImage(widget.chatAvatar!),
                  ),
                  const SizedBox(width: 10),
                ],
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.chatTitle ?? (widget.isConversation ? 'Chat' : 'Booking Chat'),
                      style: GoogleFonts.outfit(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600),
                    ),
                    if (widget.isConversation)
                      Consumer<ChatProvider>(builder: (ctx, p, _) {
                        final label = _presenceText(p);
                        if (label.isEmpty) return const SizedBox.shrink();
                        final live = p.partnerTyping || p.partnerOnline;
                        return Row(children: [
                          if (p.partnerOnline && !p.partnerTyping) ...[
                            Container(
                              width: 7,
                              height: 7,
                              decoration: const BoxDecoration(color: Color(0xFF22C55E), shape: BoxShape.circle),
                            ),
                            const SizedBox(width: 5),
                          ],
                          Text(label,
                              style: TextStyle(
                                  color: p.partnerTyping
                                      ? const Color(0xFFA78BFA)
                                      : (live ? const Color(0xFF9CA3AF) : AppColors.textMuted),
                                  fontSize: 12,
                                  fontStyle: p.partnerTyping ? FontStyle.italic : FontStyle.normal)),
                        ]);
                      }),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            PopupMenuButton<String>(
              icon: const Icon(Icons.more_horiz, color: Colors.white),
              color: const Color(0xFF16161E),
              onSelected: (val) {
                if (val == 'clear') _confirmClearChat();
                if (val == 'profile') _viewProfile();
              },
              itemBuilder: (ctx) => [
                if (widget.chatUserId != null)
                  const PopupMenuItem(
                    value: 'profile',
                    child: Text('View Profile', style: TextStyle(color: Colors.white)),
                  ),
                const PopupMenuItem(
                  value: 'clear',
                  child: Text('Delete Chat', style: TextStyle(color: Colors.redAccent)),
                ),
              ],
            ),
          ],
          bottom: (!widget.isConversation && widget.showTeamTab)
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(48),
                  child: Consumer<ChatProvider>(
                    builder: (ctx, provider, _) => Row(
                      children: [
                        Expanded(
                          child: InkWell(
                            onTap: () => provider.switchChannel('CLIENT'),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                border: Border(
                                  bottom: BorderSide(
                                    color: provider.activeChannel == 'CLIENT'
                                        ? AppColors.primaryBlue
                                        : Colors.transparent,
                                    width: 2,
                                  ),
                                ),
                              ),
                              child: Text(
                                'Client Chat',
                                style: TextStyle(
                                  fontWeight: provider.activeChannel == 'CLIENT'
                                      ? FontWeight.bold
                                      : FontWeight.normal,
                                  color: provider.activeChannel == 'CLIENT'
                                      ? AppColors.primaryBlue
                                      : AppColors.textSecondary,
                                ),
                              ),
                            ),
                          ),
                        ),
                        Expanded(
                          child: InkWell(
                            onTap: () => provider.switchChannel('TEAM'),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                border: Border(
                                  bottom: BorderSide(
                                    color: provider.activeChannel == 'TEAM'
                                        ? AppColors.primaryBlue
                                        : Colors.transparent,
                                    width: 2,
                                  ),
                                ),
                              ),
                              child: Text(
                                'Team Chat',
                                style: TextStyle(
                                  fontWeight: provider.activeChannel == 'TEAM'
                                      ? FontWeight.bold
                                      : FontWeight.normal,
                                  color: provider.activeChannel == 'TEAM'
                                      ? AppColors.primaryBlue
                                      : AppColors.textSecondary,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : null,
        ),
        body: Consumer<ChatProvider>(
          builder: (context, provider, _) {
            return Column(
              children: [
                // ── Connection Status Banner ──────────────────────────────
                if (provider.connectionState == ChatConnectionState.disconnected)
                  Container(
                    width: double.infinity,
                    color: Colors.amber[800],
                    padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 12),
                    child: const Text(
                      'Offline - Reconnecting...',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                    ),
                  ),

                // ── Main Content Area ─────────────────────────────────────
                Expanded(
                  child: provider.isLoading && provider.messages.isEmpty
                      ? const Center(child: CircularProgressIndicator())
                      : provider.hasError
                          ? Center(
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  const Icon(Icons.error_outline, size: 48, color: Colors.red),
                                  const SizedBox(height: 12),
                                  Text(
                                    widget.isConversation ? "Couldn't load this conversation" : 'Booking or channel not found',
                                    style: const TextStyle(color: Colors.white),
                                  ),
                                  const SizedBox(height: 12),
                                  ElevatedButton(
                                    onPressed: () => widget.isConversation
                                        ? provider.initialize(widget.bookingId,
                                            isConversation: true,
                                            currentUserId: widget.currentUserId,
                                            partnerUserId: widget.chatUserId)
                                        : provider.switchChannel(provider.activeChannel),
                                    child: const Text('Retry'),
                                  ),
                                ],
                              ),
                            )
                          : provider.messages.isEmpty
                              ? Center(
                                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                                    Container(
                                      width: 64,
                                      height: 64,
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF7C3AED).withValues(alpha: 0.15),
                                        shape: BoxShape.circle,
                                      ),
                                      child: const Icon(Icons.chat_bubble_outline_rounded, color: Color(0xFFA78BFA), size: 28),
                                    ),
                                    const SizedBox(height: 14),
                                    const Text('No messages yet',
                                        style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
                                    const SizedBox(height: 4),
                                    const Text('Say hi and share what you have in mind.',
                                        style: TextStyle(color: AppColors.textSecondary, fontSize: 13)),
                                  ]),
                                )
                              : _buildMessageList(provider),
                ),

                // ── Read-Only Warning / Input Bar ─────────────────────────
                if (provider.isReadOnly)
                  Container(
                    width: double.infinity,
                    color: AppColors.surface1,
                    padding: const EdgeInsets.all(12),
                    child: const Text(
                      'This channel is read-only because the booking is completed or cancelled.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: AppColors.textMuted, fontSize: 12),
                    ),
                  )
                else ...[
                  if (_isGated)
                    ProfileProgressBanner(
                      completeness: _myCompleteness!,
                      message: 'Finish your profile to start messaging',
                      onContinue: _openProfileGuide,
                    ),
                  _buildInputBar(provider),
                ],
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _buildMessageList(ChatProvider provider) {
    final msgs = provider.messages; // already in display order (oldest → newest)
    final showTyping = provider.partnerTyping;
    final count = msgs.length + (showTyping ? 1 : 0);
    return ListView.builder(
      controller: _scrollController,
      reverse: true, // index 0 = newest, sits at the bottom
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      itemCount: count,
      itemBuilder: (ctx, index) {
        if (showTyping && index == 0) return _typingBubble();
        final i = msgs.length - 1 - (showTyping ? index - 1 : index);
        final msg = msgs[i];
        final prev = i > 0 ? msgs[i - 1] : null;
        final isMe = msg.senderId == widget.currentUserId;
        final local = msg.createdAt.toLocal();
        final newDay = prev == null || !_sameDay(prev.createdAt.toLocal(), local);
        final grouped = !newDay &&
            prev.senderId == msg.senderId &&
            local.difference(prev.createdAt.toLocal()).inMinutes < 3;
        return Column(
          key: ValueKey(msg.clientMessageId),
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (newDay) _dateChip(local),
            _buildMessageBubble(msg, isMe, provider, groupedWithPrev: grouped),
          ],
        );
      },
    );
  }

  // ── Message list helpers ──────────────────────────────────────────────────
  static const _myBubble = Color(0xFF7C3AED);
  static const _theirBubble = Color(0xFF262636);
  static const _readBlue = Color(0xFF53BDEB);

  static bool _sameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;

  String _dayLabel(DateTime d) {
    final now = DateTime.now();
    if (_sameDay(d, now)) return 'Today';
    if (_sameDay(d, now.subtract(const Duration(days: 1)))) return 'Yesterday';
    if (now.difference(d).inDays < 7) return DateFormat('EEEE').format(d);
    return DateFormat('d MMM yyyy').format(d);
  }

  String _presenceText(ChatProvider p) {
    if (p.partnerTyping) return 'typing…';
    if (p.partnerOnline) return 'Online';
    final seen = p.partnerLastSeen;
    if (seen == null) return '';
    final diff = DateTime.now().difference(seen);
    if (diff.inMinutes < 1) return 'Last seen just now';
    if (_sameDay(seen, DateTime.now())) return 'Last seen today at ${DateFormat('h:mm a').format(seen)}';
    return 'Last seen ${DateFormat('d MMM, h:mm a').format(seen)}';
  }

  Widget _dateChip(DateTime d) => Center(
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 10),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
          decoration: BoxDecoration(
            color: const Color(0xFF16161E),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFF262636)),
          ),
          child: Text(_dayLabel(d),
              style: const TextStyle(color: Color(0xFF9CA3AF), fontSize: 11.5, fontWeight: FontWeight.w600)),
        ),
      );

  Widget _typingBubble() => Padding(
        padding: const EdgeInsets.only(top: 4, bottom: 6),
        child: Row(children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: const BoxDecoration(
              color: _theirBubble,
              borderRadius: BorderRadius.only(
                topLeft: Radius.circular(18),
                topRight: Radius.circular(18),
                bottomRight: Radius.circular(18),
                bottomLeft: Radius.circular(4),
              ),
            ),
            child: const _TypingDots(),
          ),
        ]),
      );

  Widget _statusIcon(ChatMessageItem msg, ChatProvider provider, {bool onImage = false}) {
    final dim = onImage ? Colors.white : Colors.white70;
    switch (msg.status) {
      case MessageStatus.sending:
        return Icon(Icons.schedule_rounded, size: 13, color: dim);
      case MessageStatus.sent:
        return Icon(Icons.done_rounded, size: 15, color: dim);
      case MessageStatus.delivered:
        return Icon(Icons.done_all_rounded, size: 15, color: dim);
      case MessageStatus.read:
        return const Icon(Icons.done_all_rounded, size: 15, color: _readBlue);
      case MessageStatus.failed:
        return const Icon(Icons.error_outline_rounded, size: 14, color: Color(0xFFFCA5A5));
    }
  }

  Widget _metaRow(ChatMessageItem msg, bool isMe, ChatProvider provider, {bool onImage = false}) {
    final time = DateFormat('h:mm a').format(msg.createdAt.toLocal());
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Text(time,
          style: TextStyle(
              fontSize: 10.5,
              color: onImage ? Colors.white : (isMe ? Colors.white70 : const Color(0xFF9CA3AF)),
              fontWeight: FontWeight.w500)),
      if (isMe) ...[const SizedBox(width: 3), _statusIcon(msg, provider, onImage: onImage)],
    ]);
  }

  bool _hasPicture(ChatMessageItem msg) =>
      (msg.attachmentUrl != null && msg.attachmentUrl!.isNotEmpty) || msg.localBytes != null;

  /// Full-screen photo. Decoded at about twice the screen width (enough to zoom)
  /// instead of the original size, so large photos can't exhaust the phone's memory.
  void _openImage(ChatMessageItem msg) {
    if (!_hasPicture(msg)) return;
    final media = MediaQuery.of(context);
    final decodeWidth = (media.size.width * media.devicePixelRatio * 2).round().clamp(600, 2048);
    final url = msg.attachmentUrl;
    final Widget img = (url != null && url.isNotEmpty)
        ? Image.network(
            url,
            fit: BoxFit.contain,
            cacheWidth: decodeWidth,
            loadingBuilder: (ctx, child, progress) => progress == null
                ? child
                : const Center(child: CircularProgressIndicator(color: Colors.white54)),
            errorBuilder: (ctx, _, __) => const _ImageUnavailable(message: 'This photo could not be loaded'),
          )
        : Image.memory(
            msg.localBytes!,
            fit: BoxFit.contain,
            cacheWidth: decodeWidth,
            errorBuilder: (ctx, _, __) => const _ImageUnavailable(message: 'This photo could not be shown'),
          );
    Navigator.of(context).push(MaterialPageRoute(
      builder: (ctx) => Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(
          backgroundColor: Colors.black,
          iconTheme: const IconThemeData(color: Colors.white),
          title: Text(DateFormat('d MMM yyyy, h:mm a').format(msg.createdAt.toLocal()),
              style: const TextStyle(color: Colors.white, fontSize: 14)),
        ),
        body: SizedBox.expand(
          child: InteractiveViewer(minScale: 1, maxScale: 5, child: Center(child: img)),
        ),
      ),
    ));
  }

  Widget _imageContent(ChatMessageItem msg, bool isMe, ChatProvider provider) {
    // Thumbnails are 230 px wide: decode them at that size, not the photo's full size.
    final thumbWidth = (230 * MediaQuery.of(context).devicePixelRatio).round();
    Widget image;
    if (msg.localBytes != null && (msg.attachmentUrl == null || msg.isPending)) {
      image = Image.memory(
        msg.localBytes!,
        fit: BoxFit.cover,
        cacheWidth: thumbWidth,
        errorBuilder: (ctx, _, __) => const _ImageUnavailable(),
      );
    } else if (msg.attachmentUrl != null && msg.attachmentUrl!.isNotEmpty) {
      image = Image.network(
        msg.attachmentUrl!,
        fit: BoxFit.cover,
        cacheWidth: thumbWidth,
        loadingBuilder: (ctx, child, progress) => progress == null
            ? child
            : Container(
                color: const Color(0xFF1C1C26),
                alignment: Alignment.center,
                child: const SizedBox(
                    width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white54)),
              ),
        errorBuilder: (ctx, _, __) => const _ImageUnavailable(),
      );
    } else {
      image = const _ImageUnavailable();
    }

    return GestureDetector(
      onTap: _hasPicture(msg) ? () => _openImage(msg) : null,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: SizedBox(
          width: 230,
          height: 260,
          child: Stack(fit: StackFit.expand, children: [
            Semantics(label: 'Photo', button: _hasPicture(msg), child: image),
            if (msg.status == MessageStatus.sending)
              Container(
                color: Colors.black38,
                alignment: Alignment.center,
                child: const SizedBox(
                    width: 30, height: 30, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white)),
              ),
            // Gradient so the time/ticks stay readable on any photo
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: 40,
              child: Container(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Colors.black54],
                  ),
                ),
              ),
            ),
            Positioned(right: 8, bottom: 6, child: _metaRow(msg, isMe, provider, onImage: true)),
          ]),
        ),
      ),
    );
  }

  Widget _buildMessageBubble(ChatMessageItem msg, bool isMe, ChatProvider provider, {bool groupedWithPrev = false}) {
    final radius = BorderRadius.only(
      topLeft: const Radius.circular(18),
      topRight: const Radius.circular(18),
      bottomLeft: Radius.circular(isMe ? 18 : 4),
      bottomRight: Radius.circular(isMe ? 4 : 18),
    );

    final Widget body = msg.isImage
        ? Container(
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(color: isMe ? _myBubble : _theirBubble, borderRadius: radius),
            child: _imageContent(msg, isMe, provider),
          )
        : Container(
            constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.74),
            padding: const EdgeInsets.fromLTRB(12, 8, 10, 6),
            decoration: BoxDecoration(color: isMe ? _myBubble : _theirBubble, borderRadius: radius),
            child: Wrap(
              alignment: WrapAlignment.end,
              crossAxisAlignment: WrapCrossAlignment.end,
              spacing: 8,
              runSpacing: 2,
              children: [
                Text(msg.content, style: const TextStyle(color: Colors.white, fontSize: 15, height: 1.35)),
                Padding(padding: const EdgeInsets.only(top: 2), child: _metaRow(msg, isMe, provider)),
              ],
            ),
          );

    return Padding(
      padding: EdgeInsets.only(top: groupedWithPrev ? 2 : 8),
      child: Column(
        crossAxisAlignment: isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          if (!isMe && !widget.isConversation && !groupedWithPrev)
            Padding(
              padding: const EdgeInsets.only(left: 4, bottom: 4),
              child: Text(msg.senderName,
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.textSecondary)),
            ),
          Opacity(opacity: msg.status == MessageStatus.failed ? 0.75 : 1, child: body),
          if (isMe && msg.status == MessageStatus.failed)
            GestureDetector(
              onTap: () => provider.retrySendMessage(msg),
              child: const Padding(
                padding: EdgeInsets.only(top: 4, right: 2),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.refresh_rounded, size: 14, color: Color(0xFFF87171)),
                  SizedBox(width: 3),
                  Text('Not sent · Tap to retry', style: TextStyle(fontSize: 11.5, color: Color(0xFFF87171))),
                ]),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildInputBar(ChatProvider provider) {
    final sort = provider.photoSort;
    return Column(mainAxisSize: MainAxisSize.min, children: [
      if (sort != null)
        Semantics(
          liveRegion: true,
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            color: const Color(0xFF16161E),
            child: Row(children: [
              const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Sorting photos ${sort.done}/${sort.total} (solo first, then couples). This can take a minute…',
                  style: const TextStyle(color: Color(0xFF9CA3AF), fontSize: 12.5),
                ),
              ),
            ]),
          ),
        ),
      _buildComposer(provider),
    ]);
  }

  Widget _buildComposer(ChatProvider provider) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
      decoration: const BoxDecoration(
        color: Color(0xFF0D0D11),
        border: Border(top: BorderSide(color: Color(0xFF1C1C26))),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(
              child: Container(
                decoration: BoxDecoration(
                  color: const Color(0xFF16161E),
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: const Color(0xFF262636), width: 1),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    IconButton(
                      tooltip: 'Send photos',
                      icon: const Icon(Icons.add_photo_alternate_outlined, color: Color(0xFF9CA3AF), size: 22),
                      onPressed: _pickAndSendImage,
                    ),
                    Expanded(
                      child: TextField(
                        controller: _messageController,
                        textCapitalization: TextCapitalization.sentences,
                        minLines: 1,
                        maxLines: 5,
                        style: const TextStyle(color: Colors.white, fontSize: 15),
                        decoration: const InputDecoration(
                          hintText: 'Message…',
                          hintStyle: TextStyle(color: AppColors.textMuted, fontSize: 15),
                          border: InputBorder.none,
                          enabledBorder: InputBorder.none,
                          focusedBorder: InputBorder.none,
                          filled: false,
                          isDense: true,
                          contentPadding: EdgeInsets.fromLTRB(0, 13, 12, 13),
                        ),
                        onChanged: (t) {
                          provider.onComposerChanged(t);
                          setState(() {}); // toggle send button state
                        },
                        onSubmitted: (_) => _sendMessage(),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 8),
            GestureDetector(
              onTap: _sendMessage,
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 150),
                width: 46,
                height: 46,
                decoration: BoxDecoration(
                  color: _messageController.text.trim().isEmpty ? const Color(0xFF252536) : _myBubble,
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.send_rounded, color: Colors.white, size: 20),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TypingDots extends StatefulWidget {
  const _TypingDots();
  @override
  State<_TypingDots> createState() => _TypingDotsState();
}

class _TypingDotsState extends State<_TypingDots> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (ctx, _) => Row(
        mainAxisSize: MainAxisSize.min,
        children: List.generate(3, (i) {
          final t = ((_c.value * 3) - i).clamp(0.0, 1.0);
          final lift = (t < 0.5 ? t : 1 - t) * 2; // 0→1→0
          return Container(
            margin: const EdgeInsets.symmetric(horizontal: 2),
            child: Transform.translate(
              offset: Offset(0, -3 * lift),
              child: Container(
                width: 7,
                height: 7,
                decoration: BoxDecoration(
                  color: Color.lerp(const Color(0xFF6B7280), const Color(0xFFD1D5DB), lift),
                  shape: BoxShape.circle,
                ),
              ),
            ),
          );
        }),
      ),
    );
  }
}

/// Shown in place of a chat photo that has no file, failed to download or can't be decoded.
class _ImageUnavailable extends StatelessWidget {
  final String message;
  const _ImageUnavailable({this.message = 'Image unavailable'});

  @override
  Widget build(BuildContext context) {
    return Container(
      color: const Color(0xFF1C1C26),
      alignment: Alignment.center,
      padding: const EdgeInsets.all(12),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Icon(Icons.broken_image_outlined, color: Colors.white38, size: 32),
        const SizedBox(height: 6),
        Text(message,
            textAlign: TextAlign.center,
            style: const TextStyle(color: Colors.white54, fontSize: 12)),
      ]),
    );
  }
}
