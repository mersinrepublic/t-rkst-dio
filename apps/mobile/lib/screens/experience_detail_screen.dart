import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

class ExperienceDetailScreen extends StatelessWidget {
  const ExperienceDetailScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final args = ModalRoute.of(context)!.settings.arguments as Map? ?? {};
    final universeId = args['universeId']?.toString() ?? '';
    final name = args['name']?.toString() ?? 'Deneyim $universeId';
    return Scaffold(
      appBar: AppBar(title: Text(name)),
      body: FutureBuilder<Map<String, dynamic>>(
        future: TurkApi().mcpCall('experience.get', {'universeId': universeId}),
        builder: (context, snap) {
          if (snap.hasError) return Padding(padding: const EdgeInsets.all(18), child: TurkTheme.notice('${snap.error}', color: TurkTheme.danger));
          if (!snap.hasData) return const Center(child: CircularProgressIndicator(color: TurkTheme.accent));
          final res = snap.data!;
          if (res['isError'] == true) return Padding(padding: const EdgeInsets.all(18), child: TurkTheme.notice('${res['structuredContent']?['error']?['message']}', color: TurkTheme.danger));
          final universe = Map<String, dynamic>.from(res['structuredContent'] as Map? ?? {});
          return ListView(padding: const EdgeInsets.all(16), children: [
            Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(universe['displayName'] ?? name, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: TurkTheme.text)),
              const SizedBox(height: 12),
              _Row('Universe ID', universeId),
              _Row('Sahip', '${universe['ownerType'] ?? '-'} ${universe['ownerGroupId'] ?? universe['ownerId'] ?? ''}'),
              _Row('Root Place ID', '${universe['rootPlaceId'] ?? '-'}'),
              _Row('Oluşturma', '${universe['created'] ?? '-'}'),
              _Row('Güncelleme', '${universe['updated'] ?? '-'}'),
            ]))),
            TurkTheme.sectionTitle('Deneyim işlemleri'),
            Wrap(spacing: 10, runSpacing: 10, children: [
              FilledButton.icon(icon: const Icon(Icons.place_outlined), label: const Text('Place listesi'),
                onPressed: () => Navigator.pushNamed(context, '/places', arguments: {'universeId': universeId, 'name': name})),
              OutlinedButton.icon(icon: const Icon(Icons.upload_file_outlined), label: const Text('Place dosyası içe aktar'),
                onPressed: () => Navigator.pushNamed(context, '/import', arguments: {'universeId': universeId})),
              OutlinedButton.icon(icon: const Icon(Icons.stacked_bar_chart), label: const Text('Canlı istatistik'),
                onPressed: () async {
                  final r = await TurkApi().mcpCall('analytics.get_live_stats', {'universeId': universeId});
                  if (context.mounted) showDialog(context: context, builder: (_) => JsonDialog('Canlı İstatistik', r['structuredContent']));
                }),
              OutlinedButton.icon(icon: const Icon(Icons.history), label: const Text('Sürümler'),
                onPressed: () => Navigator.pushNamed(context, '/versions', arguments: {'universeId': universeId})),
            ]),
            TurkTheme.sectionTitle('Resmî API notu'),
            TurkTheme.notice('Bu ekrandaki tüm alanlar GET /cloud/v2/universes/{universeId} yanıtından gelir. Resmî API üçüncü taraflara deneyimin tüm place dosyalarını indirme izni vermez.'),
          ]);
        },
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.label, this.value);
  final String label; final String value;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.symmetric(vertical: 5),
    child: Row(children: [
      SizedBox(width: 130, child: Text(label, style: const TextStyle(color: TurkTheme.muted, fontSize: 13))),
      Expanded(child: Text(value, style: const TextStyle(color: TurkTheme.text, fontSize: 13))),
    ]));
}

class JsonDialog extends StatelessWidget {
  const JsonDialog(this.title, this.data, {super.key});
  final String title; final Object? data;
  @override
  Widget build(BuildContext context) => AlertDialog(
    backgroundColor: TurkTheme.surface,
    title: Text(title, style: const TextStyle(color: TurkTheme.accent)),
    content: SizedBox(width: 320, child: SingleChildScrollView(child: SelectableText('${data}', style: const TextStyle(color: TurkTheme.text, fontSize: 12, fontFamily: 'monospace')))),
    actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Kapat'))],
  );
}
