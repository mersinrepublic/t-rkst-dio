import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Real Lighting service editor (ClockTime, Brightness, Ambient, Fog, ShadowSoftness).
class LightingScreen extends StatefulWidget {
  const LightingScreen({super.key});
  @override
  State<LightingScreen> createState() => _LightingScreenState();
}

class _LightingScreenState extends State<LightingScreen> {
  final _api = TurkApi();
  String _projectId = '';
  String? _referent;
  List<dynamic> _properties = [];
  bool _loading = true;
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
      final r = await _api.mcpCall('lighting.get_settings', {'_activeProjectId': _projectId});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Lighting okunamadı';
      if (!mounted) return;
      setState(() {
        _referent = r['structuredContent']?['referent']?.toString();
        _properties = r['structuredContent']?['properties'] as List? ?? [];
        _loading = false;
      });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  Future<void> _set(String name, dynamic current, bool editable) async {
    if (!editable) return;
    final edited = await showDialog<String>(context: context, builder: (d) {
      final c = TextEditingController(text: current is Map ? current.toString() : '${current ?? ''}');
      return AlertDialog(backgroundColor: TurkTheme.surface, title: Text(name, style: const TextStyle(color: TurkTheme.accent)),
        content: TextField(controller: c, autofocus: true),
        actions: [TextButton(onPressed: () => Navigator.pop(d), child: const Text('Vazgeç')),
          FilledButton(onPressed: () => Navigator.pop(d, c.text), child: const Text('Uygula'))]);
    });
    if (edited == null) return;
    final parsed = num.tryParse(edited) ?? edited;
    try {
      final r = await _api.mcpCall('properties.set', {
        '_activeProjectId': _projectId, 'referent': _referent, 'name': name, 'value': parsed,
      });
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Yazılamadı';
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Lighting'), actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)]),
        body: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
          : ListView(padding: const EdgeInsets.all(16), children: [
              TurkTheme.notice('Gerçek .rbxlx Lighting servisinin özellikleri okunup doğrudan belgeye yazılır.'),
              const SizedBox(height: 10),
              ..._properties.map((p) {
                final m = Map<String, dynamic>.from(p as Map);
                final editable = m['editable'] != false;
                return Card(child: ListTile(
                  title: Text('${m['name']}', style: const TextStyle(color: editable ? TurkTheme.text : TurkTheme.muted, fontWeight: FontWeight.w600)),
                  subtitle: Text('${m['xmlType']}${m['note'] != null ? ' · ${m['note']}' : ''}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                  trailing: SizedBox(width: 160, child: Text('${m['value']}', maxLines: 2, overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.right, style: const TextStyle(color: TurkTheme.accent, fontFamily: 'monospace', fontSize: 12))),
                  onTap: editable ? () => _set('${m['name']}', m['value'], true) : null,
                ));
              }),
            ]),
      );
}
