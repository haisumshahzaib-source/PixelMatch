import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// Public link for a profile (photographer profile id, or user id for clients).
String profileShareLink(String id) => 'https://pixelmatch.app/profile/$id';

/// Share sheet used by every "Share profile" button. Each option always
/// gives feedback: copying never fails, and when another app can't be
/// opened the link is copied instead so the person can paste it.
Future<void> showShareProfileSheet(
  BuildContext context, {
  required String name,
  required String id,
  bool own = false,
}) async {
  final messenger = ScaffoldMessenger.of(context);
  if (id.isEmpty) {
    messenger.showSnackBar(const SnackBar(content: Text('This profile is still loading. Try again in a moment.')));
    return;
  }
  final link = profileShareLink(id);
  final text = own ? 'Check out my PixelMatch profile: $link' : 'Check out $name on PixelMatch: $link';

  Future<void> copy({String? note}) async {
    await Clipboard.setData(ClipboardData(text: text));
    messenger.showSnackBar(SnackBar(
      content: Text(note ?? 'Profile link copied. Paste it anywhere to share.'),
      behavior: SnackBarBehavior.floating,
    ));
  }

  const bg = Color(0xFF16161E);
  const sub = Color(0xFF9CA3AF);

  await showModalBottomSheet<void>(
    context: context,
    backgroundColor: bg,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (ctx) {
      Widget option(IconData icon, String label, Future<void> Function() onTap, {Color color = Colors.white}) => ListTile(
            minVerticalPadding: 14,
            leading: Icon(icon, color: color),
            title: Text(label, style: GoogleFonts.outfit(color: Colors.white, fontSize: 15)),
            onTap: () async {
              Navigator.pop(ctx);
              await onTap();
            },
          );
      return SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 18, 20, 4),
              child: Text(own ? 'Share your profile' : 'Share $name',
                  style: GoogleFonts.outfit(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: SelectableText(link, style: GoogleFonts.outfit(color: sub, fontSize: 12)),
            ),
            option(Icons.link_rounded, 'Copy link', () => copy()),
            option(Icons.chat_rounded, 'Send on WhatsApp', () async {
              final uri = Uri.parse('https://wa.me/?text=${Uri.encodeComponent(text)}');
              bool ok = false;
              try {
                ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
              } catch (_) {}
              if (!ok) await copy(note: "Couldn't open WhatsApp, so the link was copied instead.");
            }, color: const Color(0xFF25D366)),
            option(Icons.ios_share_rounded, 'More options…', () async {
              try {
                final result = await Share.share(text, subject: own ? 'My PixelMatch profile' : '$name on PixelMatch');
                if (result.status == ShareResultStatus.unavailable) {
                  await copy(note: 'Sharing isn\'t available here, so the link was copied instead.');
                }
              } catch (_) {
                await copy(note: 'Sharing isn\'t available here, so the link was copied instead.');
              }
            }),
            const SizedBox(height: 8),
          ],
        ),
      );
    },
  );
}
