import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/network/api_client.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Photographer profile setup guide.
//
// The backend owns the checklist (GET /photographers/me/completeness and the
// PROFILE_INCOMPLETE chat error both return the same `steps` array), so this
// file only renders it. Screens decide what each step's button opens.
// ─────────────────────────────────────────────────────────────────────────────

class _G {
  static const bg      = Color(0xFF16161E);
  static const surface = Color(0xFF1E1E2A);
  static const border  = Color(0xFF262636);
  static const accent  = Color(0xFF7C3AED);
  static const accent2 = Color(0xFFDB2777);
  static const text    = Color(0xFFF3F4F6);
  static const sub     = Color(0xFF9CA3AF);
  static const green   = Color(0xFF22C55E);
}

/// Parsed completeness payload from the API.
class ProfileCompleteness {
  final bool isComplete;
  final int percent;
  final int completed;
  final int total;
  final List<ProfileSetupStep> steps;

  /// What is still needed to accept bookings (null if the API didn't send it).
  final ProfileCompleteness? booking;

  const ProfileCompleteness({
    required this.isComplete,
    required this.percent,
    required this.completed,
    required this.total,
    required this.steps,
    this.booking,
  });

  factory ProfileCompleteness.fromJson(Map<String, dynamic> json) {
    final steps = (json['steps'] as List? ?? [])
        .whereType<Map>()
        .map((s) => ProfileSetupStep.fromJson(Map<String, dynamic>.from(s)))
        .toList();
    return ProfileCompleteness(
      isComplete: json['isComplete'] == true,
      percent: (json['percent'] as num?)?.toInt() ?? 0,
      completed: (json['completed'] as num?)?.toInt() ?? steps.where((s) => s.done).length,
      total: (json['total'] as num?)?.toInt() ?? steps.length,
      steps: steps,
      booking: json['booking'] is Map
          ? ProfileCompleteness.fromJson(Map<String, dynamic>.from(json['booking'] as Map))
          : null,
    );
  }

  ProfileSetupStep? get nextStep {
    for (final s in steps) {
      if (!s.done) return s;
    }
    return null;
  }

  /// Signed-in photographer's checklist, or null if unavailable
  /// (client mode, offline, no profile yet).
  static Future<ProfileCompleteness?> fetchMine() async {
    try {
      final res = await ApiClient.get('/photographers/me/completeness');
      if (res.statusCode != 200) return null;
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (body['success'] != true || body['data'] is! Map) return null;
      return ProfileCompleteness.fromJson(Map<String, dynamic>.from(body['data']));
    } catch (_) {
      return null;
    }
  }
}

class ProfileSetupStep {
  final String key;
  final String label;
  final String hint;
  final bool done;

  const ProfileSetupStep({required this.key, required this.label, required this.hint, required this.done});

  factory ProfileSetupStep.fromJson(Map<String, dynamic> json) => ProfileSetupStep(
        key: json['key']?.toString() ?? '',
        label: json['label']?.toString() ?? '',
        hint: json['hint']?.toString() ?? '',
        done: json['done'] == true,
      );

  IconData get icon {
    switch (key) {
      case 'avatar':     return Icons.account_circle_outlined;
      case 'bio':        return Icons.edit_note_rounded;
      case 'categories': return Icons.local_offer_outlined;
      case 'location':   return Icons.location_on_outlined;
      case 'packages':   return Icons.inventory_2_outlined;
      case 'pricing':    return Icons.sell_outlined;
      case 'phone':      return Icons.phone_outlined;
      case 'equipment':  return Icons.camera_alt_outlined;
      case 'portfolio':  return Icons.photo_library_outlined;
      default:           return Icons.check_circle_outline;
    }
  }
}

/// Shows the checklist as a bottom sheet.
/// Resolves to the key of the step the user tapped, or null if dismissed.
Future<String?> showProfileSetupGuide(
  BuildContext context,
  ProfileCompleteness completeness, {
  String title = 'Finish your profile',
  String subtitle = 'A few quick steps and you are ready to chat with clients.',
}) {
  return showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    backgroundColor: _G.bg,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) => _SetupGuideSheet(
      completeness: completeness,
      title: title,
      subtitle: subtitle,
    ),
  );
}

class _SetupGuideSheet extends StatelessWidget {
  final ProfileCompleteness completeness;
  final String title;
  final String subtitle;

  const _SetupGuideSheet({required this.completeness, required this.title, required this.subtitle});

  @override
  Widget build(BuildContext context) {
    final next = completeness.nextStep;
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.85),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 36, height: 4,
                  margin: const EdgeInsets.only(bottom: 18),
                  decoration: BoxDecoration(color: _G.border, borderRadius: BorderRadius.circular(2)),
                ),
              ),
              Row(
                children: [
                  _ProgressRing(percent: completeness.percent, size: 56),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title,
                            style: GoogleFonts.outfit(fontSize: 19, fontWeight: FontWeight.bold, color: _G.text)),
                        const SizedBox(height: 4),
                        Text(subtitle, style: GoogleFonts.outfit(fontSize: 13, color: _G.sub, height: 1.35)),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Padding(
                padding: const EdgeInsets.only(left: 70),
                child: Text('${completeness.completed} of ${completeness.total} done',
                    style: GoogleFonts.outfit(fontSize: 12, color: _G.accent, fontWeight: FontWeight.w600)),
              ),
              const SizedBox(height: 16),
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: completeness.steps.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (ctx, i) {
                    final step = completeness.steps[i];
                    return _StepTile(
                      step: step,
                      index: i + 1,
                      isNext: next != null && step.key == next.key,
                      onTap: step.done ? null : () => Navigator.pop(ctx, step.key),
                    );
                  },
                ),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                height: 50,
                child: next == null
                    ? ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: _G.green,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          elevation: 0,
                        ),
                        onPressed: () => Navigator.pop(context),
                        child: Text("You're all set, let's go!",
                            style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white)),
                      )
                    : DecoratedBox(
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(colors: [_G.accent, _G.accent2]),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.transparent,
                            shadowColor: Colors.transparent,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          onPressed: () => Navigator.pop(context, next.key),
                          child: Text('Next: ${next.label}',
                              style: GoogleFonts.outfit(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white)),
                        ),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StepTile extends StatelessWidget {
  final ProfileSetupStep step;
  final int index;
  final bool isNext;
  final VoidCallback? onTap;

  const _StepTile({required this.step, required this.index, required this.isNext, this.onTap});

  @override
  Widget build(BuildContext context) {
    final borderColor = isNext ? _G.accent : _G.border;
    return Material(
      color: step.done ? _G.surface.withValues(alpha: 0.5) : _G.surface,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: borderColor, width: isNext ? 1.4 : 0.8),
          ),
          child: Row(
            children: [
              Container(
                width: 36, height: 36,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: step.done ? _G.green.withValues(alpha: 0.15) : _G.accent.withValues(alpha: 0.15),
                ),
                child: Icon(step.done ? Icons.check_rounded : step.icon,
                    size: 19, color: step.done ? _G.green : _G.accent),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(step.label,
                        style: GoogleFonts.outfit(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: step.done ? _G.sub : _G.text,
                          decoration: step.done ? TextDecoration.lineThrough : null,
                          decorationColor: _G.sub,
                        )),
                    if (!step.done) ...[
                      const SizedBox(height: 2),
                      Text(step.hint, style: GoogleFonts.outfit(fontSize: 12, color: _G.sub, height: 1.3)),
                    ],
                  ],
                ),
              ),
              if (!step.done) const Icon(Icons.chevron_right_rounded, color: _G.sub, size: 22),
            ],
          ),
        ),
      ),
    );
  }
}

/// Compact progress card shown on the photographer's own profile and in chat.
class ProfileProgressBanner extends StatelessWidget {
  final ProfileCompleteness completeness;
  final VoidCallback onContinue;
  final String? message;

  const ProfileProgressBanner({
    super.key,
    required this.completeness,
    required this.onContinue,
    this.message,
  });

  @override
  Widget build(BuildContext context) {
    final next = completeness.nextStep;
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        gradient: LinearGradient(
          colors: [_G.accent.withValues(alpha: 0.18), _G.accent2.withValues(alpha: 0.10)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        border: Border.all(color: _G.accent.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          _ProgressRing(percent: completeness.percent, size: 46),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(message ?? 'Your profile is ${completeness.percent}% complete',
                    style: GoogleFonts.outfit(fontSize: 14, fontWeight: FontWeight.bold, color: _G.text)),
                const SizedBox(height: 2),
                Text(next != null ? 'Next: ${next.label}' : 'All steps done',
                    style: GoogleFonts.outfit(fontSize: 12, color: _G.sub)),
              ],
            ),
          ),
          const SizedBox(width: 8),
          TextButton(
            style: TextButton.styleFrom(
              backgroundColor: _G.accent,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: onContinue,
            child: Text('Continue',
                style: GoogleFonts.outfit(fontSize: 13, fontWeight: FontWeight.w600, color: Colors.white)),
          ),
        ],
      ),
    );
  }
}

class _ProgressRing extends StatelessWidget {
  final int percent;
  final double size;

  const _ProgressRing({required this.percent, required this.size});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size, height: size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          SizedBox(
            width: size, height: size,
            child: CircularProgressIndicator(
              value: percent / 100,
              strokeWidth: 4,
              backgroundColor: _G.border,
              valueColor: AlwaysStoppedAnimation(percent >= 100 ? _G.green : _G.accent),
            ),
          ),
          Text('$percent%',
              style: GoogleFonts.outfit(fontSize: size * 0.26, fontWeight: FontWeight.bold, color: _G.text)),
        ],
      ),
    );
  }
}
