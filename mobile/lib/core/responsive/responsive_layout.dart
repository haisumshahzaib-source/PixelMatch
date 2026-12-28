import 'package:flutter/material.dart';

class ResponsiveLayout extends StatelessWidget {
  /// Width at which the layout switches from compact to medium.
  static const double mediumBreakpoint = 600;

  /// Width at which the layout switches from medium to expanded.
  static const double expandedBreakpoint = 1024;

  final Widget? _compact;
  final Widget? _medium;
  final Widget? _expanded;

  final WidgetBuilder? _compactBuilder;
  final WidgetBuilder? _mediumBuilder;
  final WidgetBuilder? _expandedBuilder;

  /// Original API (unchanged). All three widgets are built by the parent.
  /// If [medium] is null, [expanded] is used for medium widths.
  const ResponsiveLayout({
    super.key,
    required Widget compact,
    Widget? medium,
    required Widget expanded,
  })  : _compact = compact,
        _medium = medium,
        _expanded = expanded,
        _compactBuilder = null,
        _mediumBuilder = null,
        _expandedBuilder = null;

  /// Optional lazy variant: only the active layout is built.
  /// If [mediumBuilder] is null, [expandedBuilder] is used for medium widths.
  const ResponsiveLayout.builder({
    super.key,
    required WidgetBuilder compactBuilder,
    WidgetBuilder? mediumBuilder,
    required WidgetBuilder expandedBuilder,
  })  : _compact = null,
        _medium = null,
        _expanded = null,
        _compactBuilder = compactBuilder,
        _mediumBuilder = mediumBuilder,
        _expandedBuilder = expandedBuilder;

  // Screen-width helpers (same signatures and behavior as before).
  static bool isCompact(BuildContext context) =>
      MediaQuery.sizeOf(context).width < mediumBreakpoint;

  static bool isMedium(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    return width >= mediumBreakpoint && width < expandedBreakpoint;
  }

  static bool isExpanded(BuildContext context) =>
      MediaQuery.sizeOf(context).width >= expandedBreakpoint;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth;

        if (width >= expandedBreakpoint) {
          return _expanded ?? _expandedBuilder!(context);
        }
        if (width >= mediumBreakpoint) {
          final medium = _medium;
          if (medium != null) return medium;
          final mediumBuilder = _mediumBuilder;
          if (mediumBuilder != null) return mediumBuilder(context);
          return _expanded ?? _expandedBuilder!(context);
        }
        return _compact ?? _compactBuilder!(context);
      },
    );
  }
}