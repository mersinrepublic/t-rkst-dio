import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Real Luau Script Editor: lists real scripts from .rbxlx, reads/edits Source,
/// runs the server-side static analyzer and searches across scripts.
class LuauEditorScreen extends StatefulWidget {
  const LuauEditorScreen({super.key});
  @override
  State<LuauEditorScreen> createState() => _LuauEditorScreenState();
}

class _LuauEditorScreenState extends State<LuauEditorScreen> {
  final _api = TurkApi();
  final _source = TextEditingController();
  final _search = TextEditingController();
  String _projectId = '';
  List<dynamic> _scripts = [];
  Map<String, dynamic>? _selected;
  String _diagnostics = 'Analiz için bir script seçin.';
  bool _loading = true;
  bool _saving = false;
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
      final r = await _api.mcpCall('luau.list_scripts', {'_activeProjectId': _projectId});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Scriptler okunamadı';
      if (!mounted) return;
      setState(() { _scripts = r['structuredContent']?['scripts'] as List? ?? []; _loading = false; });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  Future<void> _open(Map<String, dynamic> s) async {
    final ref = s['referent'].toString();
    try {
      final r = await _api.mcpCall('luau.get_source', {'_activeProjectId': _projectId, 'referent': ref});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Kaynak okunamadı';
      final source = r['structuredContent']?['source']?.toString() ?? '';
      final a = await _api.mcpCall('luau.analyze', {'_activeProjectId': _projectId, 'referent': ref});
      if (!mounted) return;
      setState(() {
        _selected = s;
        _source.text = source;
        _diagnostics = _formatDiagnostics(a['structuredContent']);
      });
    } catch (e) { if (mounted) context.showError(e); }
  }

  Future<void> _save() async {
    if (_selected == null) return;
    setState(() => _saving = true);
    try {
      final ref = _selected!['referent'].toString();
      final r = await _api.mcpCall('luau.set_source', {'_activeProjectId': _projectId, 'referent': ref, 'source': _source.text});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Kaydedilemedi';
      final a = await _api.mcpCall('luau.analyze', {'_activeProjectId': _projectId, 'referent': ref});
      if (mounted) setState(() => _diagnostics = _formatDiagnostics(a['structuredContent']));
    } catch (e) { if (mounted) context.showError(e); }
    finally { if (mounted) setState(() => _saving = false); }
  }

  Future<void> _runSearch() async {
    final q = _search.text.trim();
    if (q.isEmpty) return;
    try {
      final r = await _api.mcpCall('luau.search', {'_activeProjectId': _projectId, 'query': q});
      if (mounted) {
        showDialog(context: context, builder: (_) => AlertDialog(
          backgroundColor: TurkTheme.surface,
          title: Text('Arama: $q', style: const TextStyle(color: TurkTheme.accent)),
          content: SizedBox(width: 300, child: SingleChildScrollView(child: Text('${r['structuredContent']}', style: const TextStyle(color: TurkTheme.text, fontSize: 12)))),
          actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Kapat'))],
        ));
      }
    } catch (e) { if (mounted) context.showError(e); }
  }

  String _formatDiagnostics(dynamic sc) {
    final d = sc is Map ? sc['diagnostics'] as List? : null;
    if (d == null) return '${sc ?? ''}';
    if (d.isEmpty) return 'Statik analiz: hata bulunamadı (TÜRK STÜDİO kısıtlı Luau çözümleyicisi).';
    return d.map((x) => '${x['severity']} ${x['code']} @${x['line']}:${x['column']} — ${x['message']}').join('\n');
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('Luau Script Editor${_selected != null ? ' · ${_selected!['name']}' : ''}'),
          actions: [if (_selected != null) IconButton(icon: const Icon(Icons.save), onPressed: _saving ? null : _save)]),
        body: Row(children: [
          SizedBox(width: 220, child: Column(children: [
            Padding(padding: const EdgeInsets.all(8), child: TextField(controller: _search,
              onSubmitted: (_) => _runSearch(),
              decoration: const InputDecoration(isDense: true, hintText: 'Scriptlerde ara', prefixIcon: Icon(Icons.search, size: 18)))),
            Expanded(child: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
              : ListView(children: _scripts.map((s) {
                  final m = Map<String, dynamic>.from(s as Map);
                  final active = _selected?['referent'] == m['referent'];
                  return ListTile(dense: true, selected: active,
                    leading: Icon(Icons.code, size: 17, color: active ? TurkTheme.accent : TurkTheme.muted),
                    title: Text('${m['name']}', style: TextStyle(color: active ? TurkTheme.accent : TurkTheme.text, fontSize: 12)),
                    subtitle: Text('${m['className']}', style: const TextStyle(color: TurkTheme.muted, fontSize: 10)),
                    onTap: () => _open(m));
                }).toList())),
          ])),
          const VerticalDivider(color: TurkTheme.border, width: 1),
          Expanded(child: Column(children: [
            if (_selected == null) const Expanded(child: Center(child: Text('Gerçek bir Script seçin', style: TextStyle(color: TurkTheme.muted))))
            else Expanded(child: Padding(padding: const EdgeInsets.all(12), child: TextField(controller: _source,
              maxLines: null, expands: true, style: const TextStyle(fontFamily: 'monospace', fontSize: 13, color: TurkTheme.text),
              decoration: const InputDecoration(contentPadding: EdgeInsets.all(12), hintText: '-- Luau kaynak kodu')))),
            if (_selected != null) Container(
              width: double.infinity, color: TurkTheme.surfaceAlt,
              padding: const EdgeInsets.all(12),
              child: SingleChildScrollView(child: SelectableText(_diagnostics, style: const TextStyle(fontFamily: 'monospace', fontSize: 11, color: TurkTheme.muted)))),
          ])),
        ]),
      );
}
