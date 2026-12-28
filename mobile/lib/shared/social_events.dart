import 'package:flutter/foundation.dart';

/// In-app signal that the signed-in user followed or unfollowed someone.
/// Profile screens are kept alive in the bottom navigation, so they listen
/// to this to refresh their Followers / Following counts quietly.
class SocialEvents {
  SocialEvents._();
  static final ValueNotifier<int> follows = ValueNotifier<int>(0);
  static void followChanged() => follows.value++;
}
