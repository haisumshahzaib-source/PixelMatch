import 'package:flutter/material.dart';

class AppColors {
  // Brand
  static const Color brandBlue = Color(0xFF3478F6);
  static const Color brandViolet = Color(0xFF8B5CF6);
  static const Color brandPink = Color(0xFFEC4899);

  // Surfaces (True Dark Theme)
  static const Color bgDark = Color(0xFF0B0B0F);
  static const Color surface1 = Color(0xFF16161D);
  static const Color surface2 = Color(0xFF22222A);
  static const Color surface3 = Color(0xFF2D2D38);
  static const Color border = Color(0xFF32323D);
  static const Color borderFocus = Color(0xFF4A4A62);

  // Typography
  static const Color textPrimary = Color(0xFFFFFFFF);
  static const Color textSecondary = Color(0xFFA0A0AB);
  static const Color textMuted = Color(0xFF71717A);

  // Semantic
  static const Color error = Color(0xFFEF4444);
  static const Color success = Color(0xFF10B981);
  static const Color warning = Color(0xFFF59E0B);
  static const Color info = Color(0xFF3B82F6);

  static const LinearGradient primaryGradient = LinearGradient(
    colors: [brandBlue, brandViolet],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  // Legacy Aliases for un-migrated screens
  static const Color background = bgDark;
  static const Color primaryBlue = brandBlue;
  static const Color accentViolet = brandViolet;
  static const Color greenPositive = success;
  static const Color redNegative = error;
  static const Color ratingAmber = warning;
}

class AppSpacing {
  static const double xxs = 4.0;
  static const double xs = 8.0;
  static const double sm = 12.0;
  static const double md = 16.0;
  static const double lg = 24.0;
  static const double xl = 32.0;
  static const double xxl = 48.0;
  static const double xxxl = 64.0;
}

class AppRadii {
  static const double sm = 8.0;
  static const double md = 12.0;
  static const double lg = 16.0;
  static const double xl = 24.0;
  static const double pill = 999.0;
}

class AppDurations {
  static const Duration fast = Duration(milliseconds: 120);
  static const Duration normal = Duration(milliseconds: 200);
  static const Duration slow = Duration(milliseconds: 300);
}

class AppCurves {
  static const Curve easeOut = Curves.easeOutCubic;
  static const Curve easeIn = Curves.easeInCubic;
  static const Curve spring = Curves.fastLinearToSlowEaseIn;
}
