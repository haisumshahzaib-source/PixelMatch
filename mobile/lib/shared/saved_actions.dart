import 'package:flutter/material.dart';
import '../screens/saved_screen.dart';
import '../services/saved_service.dart';

/// What every bookmark icon does when tapped: save / un-save on the server
/// and tell the person where it went, with a shortcut to Profile > Saved.
Future<void> toggleSavedWithFeedback(BuildContext context, SavedKind kind, String? id) async {
  final messenger = ScaffoldMessenger.of(context);
  final navigator = Navigator.of(context);
  if (id == null || id.isEmpty) return;
  final wasSaved = SavedService.instance.isSaved(kind, id);
  try {
    await SavedService.instance.setSaved(kind, id, !wasSaved);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(SnackBar(
      behavior: SnackBarBehavior.floating,
      content: Text(wasSaved
          ? 'Removed from Saved'
          : 'Saved. Find it in Profile › Saved'),
      action: wasSaved
          ? null
          : SnackBarAction(
              label: 'View',
              onPressed: () => navigator.push(MaterialPageRoute(
                builder: (_) => SavedScreen(initialTab: kind == SavedKind.photographer ? 0 : 1),
              )),
            ),
    ));
  } catch (e) {
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(SnackBar(
      content: Text(e.toString().replaceFirst('Exception: ', '')),
      backgroundColor: const Color(0xFFEF4444),
    ));
  }
}
