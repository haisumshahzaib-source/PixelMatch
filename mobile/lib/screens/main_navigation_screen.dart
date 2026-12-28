import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../core/theme/app_theme.dart';
import '../providers/auth_provider.dart';
import 'home_screen.dart';
import 'search_screen.dart';
import 'print_store_screen.dart';
import 'user_profile_screen.dart';
import 'photographer_profile_screen.dart';

import 'bookings_screen.dart';

// ─────────────────────────────────────────────────────────────────────────────
// MainNavigationScreen — role-aware bottom navigation.
// • Client    → Profile tab shows UserProfileScreen (Instagram-style account)
// • Photographer → Profile tab shows PhotographerProfileScreen in own-profile
//   mode (same screen clients see, but with Edit/Upload controls active)
// • Booking tab → BookingsScreen for client/photographer booking management (FR-5)
// ─────────────────────────────────────────────────────────────────────────────
class MainNavigationScreen extends StatefulWidget {
  const MainNavigationScreen({super.key});

  /// Back from a tab page: close the page if one was pushed on top,
  /// otherwise switch to the Home tab. Never pops the main screen itself
  /// (that leaves an empty, white app).
  static void goBack(BuildContext context) {
    final nav = Navigator.of(context);
    if (nav.canPop()) {
      nav.pop();
      return;
    }
    context.findAncestorStateOfType<_MainNavigationScreenState>()?._goHome();
  }

  @override
  State<MainNavigationScreen> createState() => _MainNavigationScreenState();
}

class _MainNavigationScreenState extends State<MainNavigationScreen> {
  int _currentIndex = 0;

  void _goHome() {
    if (_currentIndex != 0) setState(() => _currentIndex = 0);
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthProvider>(context);
    // Active mode (client/photographer), not the primary role — see AuthProvider.switchMode
    final isPhotographer = auth.isPhotographerMode;

    // Resolve Profile tab widget based on mode
    final profileTab = isPhotographer
        ? const PhotographerProfileScreen() // own-profile mode (no photographerData passed)
        : const UserProfileScreen();

    final actualPages = <Widget>[
      const HomeScreen(),
      const SearchScreen(),
      const PrintStoreScreen(),
      const BookingsScreen(), // index 3 — Booking Management (FR-5)
      profileTab, // index 4 — Profile
    ];

    // The phone's back button on any tab but Home goes to Home instead of
    // closing the app's only screen.
    return PopScope(
      canPop: _currentIndex == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _goHome();
      },
      child: Scaffold(
        body: IndexedStack(
          // Remount every tab when the mode changes so nothing shows stale data
          key: ValueKey(auth.mode),
          index: _currentIndex,
          children: actualPages,
        ),
        bottomNavigationBar: SafeArea(
          child: Container(
            decoration: const BoxDecoration(
              color: AppColors.surface1,
              border:
                  Border(top: BorderSide(color: AppColors.border, width: 0.5)),
            ),
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _navItem(Icons.home_outlined, Icons.home, 'Home', 0),
                _navItem(Icons.search_outlined, Icons.search, 'Search', 1),
                _centerActionButton(),
                _navItem(Icons.book_online_outlined, Icons.book_online,
                    'Booking', 3),
                _navItem(Icons.person_outline, Icons.person, 'Profile', 4),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _navItem(IconData icon, IconData activeIcon, String label, int index) {
    final isSelected = _currentIndex == index;
    return GestureDetector(
      onTap: () => setState(() => _currentIndex = index),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            isSelected ? activeIcon : icon,
            color: isSelected ? AppColors.primaryBlue : AppColors.textMuted,
            size: 24,
          ),
          const SizedBox(height: 2),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 10,
              color: isSelected ? AppColors.primaryBlue : AppColors.textMuted,
              fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
            ),
          ),
        ],
      ),
    );
  }

  Widget _centerActionButton() {
    return GestureDetector(
      onTap: () => setState(() => _currentIndex = 2),
      child: Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: AppColors.primaryBlue,
          boxShadow: [
            BoxShadow(
              color: AppColors.primaryBlue.withValues(alpha: 0.4),
              blurRadius: 10,
              spreadRadius: 2,
            ),
          ],
        ),
        child: const Icon(Icons.storefront, color: Colors.white, size: 26),
      ),
    );
  }
}
