import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';
import 'experience_detail_screen.dart';

/// Real toolbox + MCP catalog screen: inspects real 25 modules / 203 tools and
/// generates locally valid Luau templates (no fake marketplace assets).
class ToolboxScreen extends StatefulWidget {
  const ToolboxScreen({super.key});
  @override
  State<ToolboxScreen> createState() => _ToolboxScreenState();
}

class _ToolboxScreenState extends State<ToolboxScreen> {
  final _api = TurkApi();
  bool _loading = true;
  Map<String, dynamic>? _catalog;
  String _template = 'leaderstats';
  String? _generated;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    try {
      final data = await _api.mcpTools();
      if (mounted) setState(() { _catalog = data; _loading = false; });
    } catch (e) { if (mounted) { setState(() => _loading = false); context.showError(e); } }
  }

  Future<void> _generate() async {
    try {
      final r = await _api.mcpCall('ai.generate_luau_snippet', {'kind': _template});
      if (r['isError'] == true) throw r['structuredContent']?['error']?['message'] ?? 'Üretilemedi';
      if (mounted) setState(() => _generated = r['structuredContent']?['source']?.toString());
    } catch (e) { if (mounted) context.showError(e); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Toolbox & MCP Kataloğu')),
        body: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
          : ListView(padding: const EdgeInsets.all(16), children: [
              Card(child: Padding(padding: const EdgeInsets.all(14), child: Text(
                '${_catalog?['modules'] ?? 0} gerçek MCP modülü · ${_catalog?['count'] ?? 0} çalıştırılabilir araç',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: TurkTheme.accent)))),
              TurkTheme.notice('Toolbox sahte varlık veya ücretsiz model listelemez. Roblox Creator Marketplace varlıkları resmî OAuth kapsamında üçüncü taraflara sunulmaz; kendi varlıklarınız Asset ID ile kullanılabilir.'),
              TurkTheme.sectionTitle('Yerel Luau şablonları (gerçek kod)'),
              DropdownButtonFormField<String>(value: _template, dropdownColor: TurkTheme.surface,
                items: const ['leaderstats', 'remote_event_server', 'remote_event_client', 'module_script', 'touch_handler']
                  .map((e) => DropdownMenuItem(value: e, child: Text(e, style: const TextStyle(color: TurkTheme.text)))).toList(),
                onChanged: (v) => setState(() => _template = v ?? 'leaderstats')),
              const SizedBox(height: 10),
              FilledButton.icon(onPressed: _generate, icon: const Icon(Icons.code), label: const Text('Şablon Üret')),
              if (_generated != null) ...[
                const SizedBox(height: 12),
                Card(child: Padding(padding: const EdgeInsets.all(12), child: SelectableText(_generated!,
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 12, color: TurkTheme.text)))),
              ],
              TurkTheme.sectionTitle('MCP araç kataloğu (${_catalog?['count'] ?? 0})'),
              ...(_catalog?['tools'] as List? ?? []).take(40).map((t) {
                final m = Map<String, dynamic>.from(t as Map);
                return Card(child: ListTile(
                  leading: const Icon(Icons.extension_outlined, color: TurkTheme.accent),
                  title: Text('${m['annotations']?['module'] ?? 'MCP'} · ${m['name']}', style: const TextStyle(color: TurkTheme.text, fontSize: 13)),
                  subtitle: Text('${m['description']}', maxLines: 2, style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                ));
              }),
            ]),
      );
}
