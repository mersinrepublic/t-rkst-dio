import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Real Properties inspector covering Transform, Appearance, Physics, Attributes and Tags.
class PropertiesScreen extends StatefulWidget {
  const PropertiesScreen({super.key});
  @override
  State<PropertiesScreen> createState() => _PropertiesScreenState();
}

class _PropertiesScreenState extends State<PropertiesScreen> {
  final _api = TurkApi();
  final _valueController = TextEditingController();
  String _projectId = '';
  String? _referent;
  List<dynamic> _props = [];
  String _filter = '';
  bool _loading = true;
  bool _initialized = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    final args = ModalRoute.of(context)?.settings.arguments as Map? ?? {};
    _projectId = args['projectId']?.toString() ?? '';
    _referent = args['referent']?.toString();
    _load();
  }

  Future<void> _load() async {
    if (_referent == null) { setState(() => _loading = false); return; }
    setState(() => _loading = true);
    try {
      final r = await _api.mcpCall('properties.list', {'_activeProjectId': _projectId, 'referent': _referent});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Özellikler okunamadı';
      if (!mounted) return;
      setState(() { _props = r['structuredContent']?['properties'] as List? ?? []; _loading = false; });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  Future<void> _set(String name, dynamic current) async {
    final isBool = current is bool;
    if (isBool) {
      await _commit(name, !current);
      return;
    }
    _valueController.text = current is Map ? current.toString() : '${current ?? ''}';
    final edited = await showDialog<String>(context: context, builder: (d) => AlertDialog(
      backgroundColor: TurkTheme.surface,
      title: Text(name, style: const TextStyle(color: TurkTheme.accent)),
      content: TextField(controller: _valueController, autofocus: true, decoration: InputDecoration(labelText: 'Yeni değer')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d), child: const Text('Vazgeç')),
        FilledButton(onPressed: () => Navigator.pop(d, _valueController.text), child: const Text('Uygula')),
      ],
    ));
    if (edited != null) await _commit(name, edited);
  }

  Future<void> _commit(String name, dynamic value) async {
    try {
      final r = await _api.mcpCall('properties.set', {
        '_activeProjectId': _projectId,
        'referent': _referent,
        'name': name,
        'value': value,
      });
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Değer yazılamadı';
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Properties'), actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)]),
        body: Column(children: [
          if (_referent == null) Padding(padding: const EdgeInsets.all(18), child: TurkTheme.notice('Önce Explorer ekranından bir örnek seçin.'))
          else Padding(padding: const EdgeInsets.fromLTRB(14, 10, 14, 6), child: TextField(
            onChanged: (v) => setState(() => _filter = v.toLowerCase()),
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), labelText: 'Özellik ara (Position, Material, Anchored…)'))),
          Expanded(child: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
            : ListView(children: [
                ..._props.where((p) => '${p['name']} ${p['category']}'.toLowerCase().contains(_filter)).map((p) {
                  final name = p['name'].toString();
                  final value = p['value'];
                  final boolVal = value is bool;
                  final editable = p['editable'] != false;
                  return ListTile(
                    visualDensity: VisualDensity.compact,
                    title: Text(name, style: TextStyle(color: editable ? TurkTheme.text : TurkTheme.muted, fontSize: 13, fontWeight: FontWeight.w600)),
                    subtitle: Text('${p['category']} · ${p['xmlType'] ?? ''}${p['note'] != null ? ' · ${p['note']}' : ''}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                    trailing: boolVal
                      ? Switch(value: value, activeThumbColor: TurkTheme.accent, onChanged: editable ? (_) => _set(name, value) : null)
                      : SizedBox(width: 180, child: Text(value is Map ? value.toString() : '$value', maxLines: 2, overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.right, style: const TextStyle(color: TurkTheme.accent, fontSize: 12, fontFamily: 'monospace'))),
                    onTap: editable && !boolVal ? () => _set(name, value) : null,
                  );
                }),
              ])),
        ]),
      );
}
