import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Real Roblox place version history + local project snapshots & restore.
class VersionsScreen extends StatefulWidget {
  const VersionsScreen({super.key});
  @override
  State<VersionsScreen> createState() => _VersionsScreenState();
}

class _VersionsScreenState extends State<VersionsScreen> {
  final _api = TurkApi();
  final _label = TextEditingController(text: 'Önemli kontrol noktası');
  List<dynamic> _versions = [];
  List<dynamic> _snapshots = [];
  bool _loading = true;
  String _placeId = '';
  String _projectId = '';
  bool _initialized = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    final args = ModalRoute.of(context)?.settings.arguments as Map? ?? {};
    _placeId = args['placeId']?.toString() ?? '';
    _projectId = args['projectId']?.toString() ?? '';
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final projects = await _api.listProjects();
      final active = projects['activeProjectId']?.toString();
      final list = projects['projects'] as List? ?? [];
      final p = list.cast<Map<String, dynamic>>().firstWhere((x) => x['id'].toString() == active,
        orElse: () => list.isNotEmpty ? Map<String, dynamic>.from(list.first as Map) : {});
      _projectId = p['id']?.toString() ?? _projectId;
      _placeId = _placeId.isEmpty ? (p['placeId']?.toString() ?? '') : _placeId;
      final vers = _placeId.isEmpty ? {'versions': []} : await _api.mcpCall('backup.list_roblox_versions', {'placeId': _placeId});
      final snaps = _projectId.isEmpty ? {'structuredContent': {'snapshots': []}}
        : await _api.mcpCall('backup.list_snapshots', {'projectId': _projectId});
      if (!mounted) return;
      setState(() {
        _versions = vers['structuredContent']?['versions'] as List? ?? vers['versions'] as List? ?? [];
        _snapshots = snaps['structuredContent']?['snapshots'] as List? ?? [];
        _loading = false;
      });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  Future<void> _snapshot() async {
    try {
      final r = await _api.mcpCall('backup.create_snapshot', {'label': _label.text.trim()});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Yedek alınamadı';
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  Future<void> _restore(String id) async {
    if (!await context.confirmAction('Geri yükleme onayı', 'Bu yerel anlık görüntü gerçek proje belgesinin üzerine yazılacak.')) return;
    try {
      final r = await _api.mcpCall('backup.restore_snapshot', {'snapshotId': id, 'confirm': true});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Geri yüklenemedi';
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Sürümler & Yedekler'), actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)]),
        body: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
          : ListView(padding: const EdgeInsets.all(16), children: [
              TurkTheme.sectionTitle('Yerel gerçek dosya yedekleri'),
              Row(children: [
                Expanded(child: TextField(controller: _label, decoration: const InputDecoration(labelText: 'Yedek etiketi'))),
                const SizedBox(width: 10),
                FilledButton(onPressed: _snapshot, child: const Text('Yedek Al')),
              ]),
              const SizedBox(height: 8),
              if (_snapshots.isEmpty) const Text('Henüz yerel yedek yok.', style: TextStyle(color: TurkTheme.muted)),
              ..._snapshots.map((s) {
                final m = Map<String, dynamic>.from(s as Map);
                return Card(child: ListTile(
                  leading: const Icon(Icons.backup_outlined, color: TurkTheme.accent),
                  title: Text('${m['label']}', style: const TextStyle(color: TurkTheme.text)),
                  subtitle: Text('Rev ${m['revision']} · ${m['bytes']} bayt · ${m['created_at']}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                  trailing: TextButton(onPressed: () => _restore(m['id'].toString()), child: const Text('Geri Yükle')),
                ));
              }),
              TurkTheme.sectionTitle('Roblox canlı place sürüm geçmişi'),
              if (_versions.isEmpty) TurkTheme.notice('Sürüm geçmişi API anahtarı (BYOK) veya yetkili Place ID gerektirir; OAuth ile bu uç nokta kısıtlıdır.')
              else ..._versions.map((v) => Card(child: ListTile(
                leading: const Icon(Icons.history, color: TurkTheme.accent),
                title: Text('${v['versionNumber'] ?? v}', style: const TextStyle(color: TurkTheme.text)),
                subtitle: Text('${v['created'] ?? ''}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
              ))),
            ]),
      );
}
