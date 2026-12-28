import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';
import 'experience_detail_screen.dart';

/// Real place list of a real universe from official Open Cloud / universe-session-metadata endpoints.
class PlacesScreen extends StatelessWidget {
  const PlacesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final args = ModalRoute.of(context)!.settings.arguments as Map? ?? {};
    final universeId = args['universeId']?.toString() ?? '';
    final name = args['name']?.toString() ?? 'Universe $universeId';
    final api = TurkApi();
    return Scaffold(
      appBar: AppBar(title: Text('Place listesi · $name')),
      body: FutureBuilder<Map<String, dynamic>>(
        future: api.mcpCall('place.list', {'universeId': universeId}),
        builder: (context, snap) {
          if (snap.hasError) return Padding(padding: const EdgeInsets.all(18), child: TurkTheme.notice('${snap.error}', color: TurkTheme.danger));
          if (!snap.hasData) return const Center(child: CircularProgressIndicator(color: TurkTheme.accent));
          final response = snap.data!;
          if (response['isError'] == true) return Padding(padding: const EdgeInsets.all(18), child: TurkTheme.notice('${response['structuredContent']?['error']?['message']}', color: TurkTheme.danger));
          final sc = Map<String, dynamic>.from(response['structuredContent'] as Map? ?? {});
          final places = sc['places'] as List? ?? [];
          final warnings = sc['warnings'] as List? ?? [];
          return ListView(padding: const EdgeInsets.all(16), children: [
            if (warnings.isNotEmpty) TurkTheme.notice('API kısıtı/uyarıları:\n${warnings.join('\n')}', icon: Icons.warning_amber_outlined),
            TurkTheme.notice('Resmî API yalnızca yetkili Universe için doğrulanabilen gerçek place kimliklerini listeler (son 30 gün oturum verisi, root place ve bağlı place’ler). Tüm place dosyalarının indirilmesi üçüncü taraflara kapalıdır.'),
            const SizedBox(height: 10),
            Text('${places.length} gerçek place kaydı', style: const TextStyle(color: TurkTheme.muted, fontSize: 13)),
            const SizedBox(height: 8),
            ...places.map((p) {
              final placeId = p['placeId']?.toString() ?? p['id']?.toString() ?? '';
              final root = p['isRootPlace'] == true || p['isRoot'] == true;
              final updated = p['updated']?.toString();
              return Card(child: ListTile(
                leading: Icon(root ? Icons.flag : Icons.map_outlined, color: TurkTheme.accent),
                title: Text('${p['displayName'] ?? p['name'] ?? 'Place $placeId'}', style: const TextStyle(color: TurkTheme.text, fontWeight: FontWeight.w600)),
                subtitle: Text('Place ID $placeId${root ? ' · Ana Place' : ''}${updated != null ? ' · $updated' : ''}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                trailing: PopupMenuButton<String>(onSelected: (action) async {
                  try {
                    if (action == 'detail') {
                      final d = await api.mcpCall('place.get', {'universeId': universeId, 'placeId': placeId});
                      if (context.mounted) showDialog(context: context, builder: (_) => JsonDialog('Place $placeId Detayı', d['structuredContent']));
                    } else if (action == 'import') {
                      if (context.mounted) Navigator.pushNamed(context, '/import', arguments: {'universeId': universeId, 'placeId': placeId});
                    } else if (action == 'safety') {
                      final d = await api.mcpCall('place.get_safety_status', {'placeId': placeId});
                      if (context.mounted) showDialog(context: context, builder: (_) => JsonDialog('Content Safety', d['structuredContent']));
                    } else if (action == 'versions') {
                      if (context.mounted) Navigator.pushNamed(context, '/versions', arguments: {'placeId': placeId});
                    }
                  } catch (e) { if (context.mounted) context.showError(e); }
                }, itemBuilder: (_) => const [
                  PopupMenuItem(value: 'detail', child: Text('Gerçek detay')),
                  PopupMenuItem(value: 'safety', child: Text('Content Safety')),
                  PopupMenuItem(value: 'versions', child: Text('Sürüm geçmişi')),
                  PopupMenuItem(value: 'import', child: Text('Studio .rbxlx içe aktar')),
                ], child: const Icon(Icons.more_vert, color: TurkTheme.muted)),
              ));
            }),
            const SizedBox(height: 12),
            TurkTheme.notice('Roblox resmî API’leriyle mevcut bir place dosyası indirilemez. Düzenlemek için Roblox Studio’dan Yetkili Yayıncı olarak .rbxlx dışa aktarımı yapıp aşağıdaki İçe Aktar ekranından yükleyin.', icon: Icons.info_outline),
          ]);
        },
      ),
    );
  }
}
