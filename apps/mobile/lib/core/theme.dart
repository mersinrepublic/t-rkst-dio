import 'package:flutter/material.dart';

/// TÜRK STÜDİO — professional dark studio identity with warm copper/amber accent.
class TurkTheme {
  static const Color background = Color(0xFF0B0E13);
  static const Color surface = Color(0xFF141A22);
  static const Color surfaceAlt = Color(0xFF1D2530);
  static const Color border = Color(0xFF2A3442);
  static const Color accent = Color(0xFFE8A33D);
  static const Color accentBright = Color(0xFFF6C46D);
  static const Color accentSoft = Color(0x26E8A33D);
  static const Color success = Color(0xFF4BD08F);
  static const Color danger = Color(0xFFEF6A6A);
  static const Color info = Color(0xFF62A8EA);
  static const Color text = Color(0xFFF3F5F8);
  static const Color muted = Color(0xFF98A5B5);

  static const LinearGradient brandGradient = LinearGradient(
    colors: [Color(0xFFF4BC61), Color(0xFFE08A34), Color(0xFFC15E27)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  static const LinearGradient heroGradient = LinearGradient(
    colors: [Color(0xFF1B2533), Color(0xFF10151D)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  static ThemeData get dark => ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        scaffoldBackgroundColor: background,
        fontFamily: 'Roboto',
        colorScheme: const ColorScheme.dark(
          primary: accent,
          onPrimary: Color(0xFF14161B),
          secondary: accentBright,
          surface: surface,
          surfaceContainerHighest: surfaceAlt,
          error: danger,
          outline: border,
        ),
        dividerTheme: const DividerThemeData(color: border, thickness: 1, space: 1),
        appBarTheme: AppBarTheme(
          backgroundColor: surface.withAlpha(235),
          foregroundColor: text,
          elevation: 0,
          scrolledUnderElevation: 0,
          centerTitle: false,
          toolbarHeight: 62,
          titleTextStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: text, letterSpacing: 0.3),
          actionsIconTheme: const IconThemeData(color: muted),
        ),
        cardTheme: CardThemeData(
          color: surface,
          elevation: 0,
          margin: EdgeInsets.zero,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: border),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: surfaceAlt,
          contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: border)),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: border)),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: accent, width: 1.5)),
          labelStyle: const TextStyle(color: muted),
          hintStyle: const TextStyle(color: Color(0xFF6E7A8A)),
        ),
        elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
            backgroundColor: accent,
            foregroundColor: const Color(0xFF14161B),
            disabledBackgroundColor: border,
            disabledForegroundColor: muted,
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
          ),
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            backgroundColor: accent,
            foregroundColor: const Color(0xFF14161B),
            disabledBackgroundColor: border,
            disabledForegroundColor: muted,
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
          ),
        ),
        outlinedButtonTheme: OutlinedButtonThemeData(
          style: OutlinedButton.styleFrom(
            foregroundColor: text,
            side: const BorderSide(color: border),
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            textStyle: const TextStyle(fontWeight: FontWeight.w600),
          ),
        ),
        textButtonTheme: TextButtonThemeData(
          style: TextButton.styleFrom(foregroundColor: accent),
        ),
        chipTheme: ChipThemeData(
          backgroundColor: surfaceAlt,
          side: const BorderSide(color: border),
          labelStyle: const TextStyle(color: text, fontSize: 11),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
        snackBarTheme: SnackBarThemeData(
          backgroundColor: surfaceAlt,
          contentTextStyle: const TextStyle(color: text, fontSize: 13),
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: border)),
        ),
        dialogTheme: DialogThemeData(
          backgroundColor: surface,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: border)),
          titleTextStyle: const TextStyle(color: text, fontSize: 18, fontWeight: FontWeight.w700),
          contentTextStyle: const TextStyle(color: muted, fontSize: 14),
        ),
        bottomSheetTheme: const BottomSheetThemeData(
          backgroundColor: surface,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
        ),
        navigationBarTheme: NavigationBarThemeData(
          backgroundColor: surface,
          indicatorColor: accentSoft,
          labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
                color: states.contains(WidgetState.selected) ? accent : muted,
                fontSize: 12,
                fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
              )),
        ),
        bottomNavigationBarTheme: const BottomNavigationBarThemeData(
          backgroundColor: surface,
          selectedItemColor: accent,
          unselectedItemColor: muted,
        ),
        progressIndicatorTheme: const ProgressIndicatorThemeData(color: accent),
      );

  static Widget brandMark({double size = 34}) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(size * 0.28),
          gradient: brandGradient,
          boxShadow: [BoxShadow(color: accent.withAlpha(70), blurRadius: size * 0.45, offset: Offset(0, size * 0.12))],
        ),
        alignment: Alignment.center,
        child: Text('T', style: TextStyle(color: background, fontWeight: FontWeight.w900, fontSize: size * 0.6, letterSpacing: -1)),
      );

  static Widget notice(String message, {IconData icon = Icons.info_outline, Color color = accent}) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: color.withAlpha(24),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: color.withAlpha(80)),
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 10),
          Expanded(child: Text(message, style: const TextStyle(fontSize: 13, color: text, height: 1.45))),
        ]),
      );

  static Widget sectionTitle(String title, {Widget? trailing}) => Padding(
        padding: const EdgeInsets.only(top: 18, bottom: 10),
        child: Row(children: [
          Container(width: 3, height: 16, margin: const EdgeInsets.only(right: 9),
              decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(2))),
          Expanded(child: Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: text, letterSpacing: 0.2))),
          if (trailing != null) trailing,
        ]),
      );

  /// Reusable surface panel with subtle border and optional title/icon header.
  static Widget panel({required Widget child, EdgeInsetsGeometry padding = const EdgeInsets.all(16), Color? color}) =>
      Container(
        padding: padding,
        decoration: BoxDecoration(
          color: color ?? surface,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: border),
        ),
        child: child,
      );

  /// Compact feature/capability row used on the sign-in and home screens.
  static Widget featureTile(IconData icon, String title, String subtitle) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(children: [
          Container(
            width: 40, height: 40,
            decoration: BoxDecoration(color: accentSoft, borderRadius: BorderRadius.circular(11), border: Border.all(color: accent.withAlpha(60))),
            alignment: Alignment.center,
            child: Icon(icon, size: 20, color: accent),
          ),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(color: text, fontSize: 14, fontWeight: FontWeight.w600)),
            const SizedBox(height: 3),
            Text(subtitle, style: const TextStyle(color: muted, fontSize: 12, height: 1.35)),
          ])),
        ]),
      );

  static Widget statusBadge(String label, {Color color = success}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: color.withAlpha(28),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: color.withAlpha(90)),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 6, height: 6, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
          const SizedBox(width: 6),
          Text(label, style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w700)),
        ]),
      );
}
