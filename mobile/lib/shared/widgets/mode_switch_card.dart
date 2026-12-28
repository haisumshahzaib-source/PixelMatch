import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import '../../core/theme/design_tokens.dart';
import '../../providers/auth_provider.dart';

// ─────────────────────────────────────────────────────────────────────────────
// ModeSwitchCard — Fiverr-style "switch to buying/selling" toggle.
// Shown on the user's own profile. Flipping it calls AuthProvider.switchMode;
// MainNavigationScreen keys its tabs on the mode, so the whole app swaps over.
// ─────────────────────────────────────────────────────────────────────────────
class ModeSwitchCard extends StatelessWidget {
  const ModeSwitchCard({super.key});

  Future<void> _toggle(BuildContext context, AuthProvider auth) async {
    final target = auth.isPhotographerMode ? 'client' : 'photographer';
    final messenger = ScaffoldMessenger.of(context);

    // First-time "become a photographer" deserves a confirmation step
    final hasProfile = auth.user?['photographerProfile'] != null;
    if (target == 'photographer' && !hasProfile) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          backgroundColor: AppColors.surface1,
          title: Text('Become a photographer?',
              style: GoogleFonts.outfit(color: AppColors.textPrimary, fontWeight: FontWeight.w700)),
          content: Text(
            'We\'ll create a photographer profile for you. Fill in your portfolio and '
            'packages — clients can book you once an admin approves your profile. '
            'You can switch back to client mode at any time.',
            style: GoogleFonts.outfit(color: AppColors.textSecondary, height: 1.4),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Continue')),
          ],
        ),
      );
      if (ok != true) return;
    }

    try {
      final msg = await auth.switchMode(target);
      messenger.showSnackBar(SnackBar(
        content: Text(msg),
        backgroundColor: AppColors.success,
        behavior: SnackBarBehavior.floating,
      ));
    } catch (e) {
      messenger.showSnackBar(SnackBar(
        content: Text(e.toString().replaceFirst('Exception: ', '')),
        backgroundColor: AppColors.error,
        behavior: SnackBarBehavior.floating,
      ));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    if (!auth.canSwitchMode) return const SizedBox.shrink();

    final photographer = auth.isPhotographerMode;
    final accent = photographer ? AppColors.brandViolet : AppColors.brandBlue;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: Material(
        color: AppColors.surface1,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: auth.isSwitchingMode ? null : () => _toggle(context, auth),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: accent.withValues(alpha: 0.35)),
            ),
            child: Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    photographer ? Icons.camera_alt_rounded : Icons.shopping_bag_rounded,
                    color: accent,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        photographer ? 'Photographer mode' : 'Client mode',
                        style: GoogleFonts.outfit(
                            fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.textPrimary),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        photographer
                            ? 'Switch to client to book & hire photographers'
                            : (auth.user?['photographerProfile'] != null
                                ? 'Switch to photographer to manage your gigs'
                                : 'Become a photographer & start getting booked'),
                        style: GoogleFonts.outfit(fontSize: 12, color: AppColors.textSecondary),
                      ),
                    ],
                  ),
                ),
                auth.isSwitchingMode
                    ? const SizedBox(
                        width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                    : Switch(
                        value: photographer,
                        activeThumbColor: AppColors.brandViolet,
                        inactiveThumbColor: AppColors.brandBlue,
                        onChanged: (_) => _toggle(context, auth),
                      ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
