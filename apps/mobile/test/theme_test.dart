import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:turk_studio/core/theme.dart';

void main() {
  testWidgets('TÜRK STÜDİO brand mark renders the T monogram', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: Center(child: TurkTheme.brandMark(size: 48)))));
    expect(find.text('T'), findsOneWidget);
  });

  testWidgets('notice widget shows its message and section title renders', (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: TurkTheme.dark,
      home: Scaffold(
        body: Column(children: [
          TurkTheme.sectionTitle('Başlık'),
          TurkTheme.notice('Gerçek veri'),
        ]),
      ),
    ));
    expect(find.text('Başlık'), findsOneWidget);
    expect(find.text('Gerçek veri'), findsOneWidget);
  });

  test('dark theme uses the studio palette', () {
    final theme = TurkTheme.dark;
    expect(theme.scaffoldBackgroundColor, TurkTheme.background);
    expect(theme.colorScheme.primary, TurkTheme.accent);
  });
}
