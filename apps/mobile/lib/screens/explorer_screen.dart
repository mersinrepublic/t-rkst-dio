import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Real .rbxlx instance hierarchy Explorer: create/delete/reparent real instances.
class ExplorerScreen extends StatefulWidget {
  const ExplorerScreen({super.key});
  @override
  State<ExplorerScreen> createState() => _ExplorerScreenState();
}

class _ExplorerScreenState extends State<ExplorerScreen> {
  final _api = TurkApi();
  final _classController = TextEditingController(text: 'Part');
  final _nameController = TextEditingController(text: 'NewPart');
  List<Map<String, dynamic>> _flat = [];
  bool _loading = true;
  String? _selected;
  String _projectId = '';
  bool _initialized = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    _projectId = (ModalRoute.of(context)?.settings.arguments as Map? ?? {})['projectId']?.toString() ?? '';
    _load();
  }

  void _flatten(List<dynamic> nodes, int depth, List<Map<String, dynamic>> out) {
    for (final n in nodes) {
      final m = Map<String, dynamic>.from(n as Map);
      out.add({...m, 'depth': depth});
      _flatten(m['children'] as List? ?? [], depth + 1, out);
    }
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final r = await _api.mcpCall('explorer.get_tree', {'_activeProjectId': _projectId, 'maxDepth': 8});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Ağaç okunamadı';
      final out = <Map<String, dynamic>>[];
      _flatten(r['structuredContent']?['roots'] as List? ?? [], 0, out);
      if (!mounted) return;
      setState(() { _flat = out; _loading = false; });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  Future<void> _create() async {
    try {
      String? parent = _selected;
      if (parent == null) {
        final services = await _api.mcpCall('explorer.list_services', {'_activeProjectId': _projectId});
        final list = services['structuredContent']?['services'] as List? ?? [];
        final ws = list.cast<Map<String, dynamic>>().firstWhere((s) => s['className'] == 'Workspace',
          orElse: () => list.isNotEmpty ? Map<String, dynamic>.from(list.first as Map) : {});
        parent = ws['referent']?.toString();
      }
      if (parent == null) throw 'Geçerli bir üst örnek bulunamadı';
      final r = await _api.mcpCall('explorer.create_instance', {
        '_activeProjectId': _projectId,
        'className': _classController.text.trim(),
        'name': _nameController.text.trim(),
        'parentReferent': parent,
      });
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Oluşturulamadı';
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  Future<void> _delete(String referent) async {
    if (!await context.confirmAction('Silme onayı', 'Bu gerçek örneği .rbxlx belgesinden silmek istiyor musunuz?')) return;
    try {
      final r = await _api.mcpCall('explorer.delete_instance', {'_activeProjectId': _projectId, 'referent': referent});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Silinemedi';
      setState(() => _selected = null);
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Explorer · Gerçek Örnek Ağacı'), actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)]),
        body: Column(children: [
          Padding(padding: const EdgeInsets.all(12), child: Row(children: [
            Expanded(child: TextField(controller: _classController, decoration: const InputDecoration(labelText: 'ClassName', hintText: 'Part, Script, Folder…'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(controller: _nameController, decoration: const InputDecoration(labelText: 'Name'))),
            const SizedBox(width: 8),
            FilledButton(onPressed: _create, child: const Text('Ekle')),
          ])),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: TurkTheme.notice('Seçili örnek üst öğe olarak kullanılır; seçim yoksa Workspace altına eklenir. Tüm değişiklikler gerçek .rbxlx belgesinde yapılır.')),
          Expanded(child: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
            : ListView.builder(padding: const EdgeInsets.all(12), itemCount: _flat.length, itemBuilder: (_, i) {
                final n = _flat[i];
                final ref = n['referent']?.toString() ?? '';
                final depth = (n['depth'] as num?)?.toInt() ?? 0;
                final selected = ref == _selected;
                return ListTile(
                  selected: selected,
                  contentPadding: EdgeInsets.only(left: 12.0 + depth * 14, right: 8),
                  leading: Icon(_iconFor(n['className']?.toString() ?? ''), color: selected ? TurkTheme.accent : TurkTheme.muted, size: 19),
                  title: Text('${n['name'] ?? ''}', style: TextStyle(color: selected ? TurkTheme.accent : TurkTheme.text, fontSize: 13, fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
                  subtitle: Text('${n['className']} · ref=$ref', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                  onTap: () { setState(() => _selected = ref); Navigator.pushNamed(context, '/properties', arguments: {'projectId': _projectId, 'referent': ref}); },
                  trailing: IconButton(icon: const Icon(Icons.delete_outline, size: 18, color: TurkTheme.danger), onPressed: () => _delete(ref)),
                );
              })),
        ]),
      );

  IconData _iconFor(String cls) {
    if (cls == 'Script' || cls == 'LocalScript' || cls == 'ModuleScript') return Icons.code;
    if (cls == 'Folder') return Icons.folder_outlined;
    if (cls == 'Part' || cls == 'MeshPart') return Icons.view_in_ar_outlined;
    if (cls == 'Terrain') return Icons.terrain;
    if (cls == 'Lighting') return Icons.wb_sunny_outlined;
    return Icons.widgets_outlined;
  }
}
