import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Real Terrain property editor operating on the imported .rbxlx Terrain instance.
class TerrainScreen extends StatefulWidget {
  const TerrainScreen({super.key});
  @override
  State<TerrainScreen> createState() => _TerrainScreenState();
}

class _TerrainScreenState extends State<TerrainScreen> {
  final _api = TurkApi();
  final _waterColor = TextEditingController(text: '#3355aa');
  final _decal = TextEditingController(text: 'Grass');
  String _projectId = '';
  bool _loading = true;
  List<dynamic> _properties = [];
  bool _initialized = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    _projectId = (ModalRoute.of(context)?.settings.arguments as Map? ?? {})['projectId']?.toString() ?? '';
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final r = await _api.mcpCall('terrain.get_summary', {'_activeProjectId': _projectId});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Terrain okunamadı';
      if (!mounted) return;
      setState(() { _properties = r['structuredContent']?['properties'] as List? ?? []; _loading = false; });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  Future<void> _run(String tool, Map<String, dynamic> args) async {
    try {
      final r = await _api.mcpCall(tool, {'_activeProjectId': _projectId, ...args});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Değişiklik yazılamadı';
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Terrain'), actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)]),
        body: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
          : ListView(padding: const EdgeInsets.all(16), children: [
              TurkTheme.notice('Terrain özellikleri gerçek .rbxlx Terrain örneğinden okunur ve doğrudan belgeye yazılır.'),
              TurkTheme.sectionTitle('Su rengi ve Decal'),
              Row(children: [
                Expanded(child: TextField(controller: _waterColor, decoration: const InputDecoration(labelText: 'WaterColor (#RRGGBB)'))),
                const SizedBox(width: 8),
                FilledButton(onPressed: () => _run('terrain.set_water_color', {'hex': _waterColor.text.trim()}), child: const Text('Uygula')),
              ]),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(child: TextField(controller: _decal, decoration: const InputDecoration(labelText: 'Decal (Grass, Sand, Snow…)'))),
                const SizedBox(width: 8),
                OutlinedButton(onPressed: () => _run('terrain.set_decal', {'material': _decal.text.trim()}), child: const Text('Uygula')),
              ]),
              TurkTheme.sectionTitle('Gerçek Terrain özellikleri'),
              ..._properties.map((p) {
                final m = Map<String, dynamic>.from(p as Map);
                return ListTile(dense: true,
                  title: Text('${m['name']}', style: const TextStyle(color: TurkTheme.text, fontSize: 13)),
                  subtitle: Text('${m['xmlType']} · ${m['category']}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                  trailing: SizedBox(width: 150, child: Text('${m['value']}', maxLines: 2, overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.right, style: const TextStyle(color: TurkTheme.accent, fontSize: 11, fontFamily: 'monospace'))));
              }),
              const SizedBox(height: 12),
              TurkTheme.notice('Sınırlama: Terrain voksel ızgarasını boyama/içe aktarma Roblox açık API’lerinde yoktur ve kapalı ikili biçimdir; bu işlemler sahte veri üretmek yerine açıkça desteklenmez olarak döndürülür.', icon: Icons.warning_amber_outlined, color: TurkTheme.danger),
            ]),
      );
}
