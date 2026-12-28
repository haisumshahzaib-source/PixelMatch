import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Shown instead of an empty state when a list failed to load, so users can
/// tell "nothing here" apart from "couldn't reach the server".
class LoadErrorView extends StatelessWidget {
  final String title;
  final VoidCallback onRetry;

  const LoadErrorView({super.key, required this.title, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.cloud_off_rounded, color: Colors.redAccent, size: 44),
            const SizedBox(height: 12),
            Text(title,
                textAlign: TextAlign.center,
                style: GoogleFonts.outfit(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Text('Check your connection and try again.',
                textAlign: TextAlign.center,
                style: GoogleFonts.outfit(color: const Color(0xFFA0A0AB), fontSize: 13)),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh_rounded, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }
}
