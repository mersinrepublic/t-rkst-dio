import 'dart:convert';
import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// MCP Panel: inspects and executes the real 25-module MCP registry through POST /api/mcp/call.
/// Every call is authenticated with the OAuth session, audited server-side and returns real data.
class McpPanelScreen extends StatefulWidget {
  const McpPanelScreen({super.key});
  @override
  State<McpPanelScreen> createState() => _McpPanelScreenState();
}

class _McpPanelScreenState extends State<McpPanelScreen> {
  final _api = TurkApi();
  final _search = TextEditingController();
  String _projectId = '';
  bool _initialized = false;
  bool _loading = true;
  String _module = 'Tümü';
  String _query = '';
  List<Map<String, dynamic>> _tools = [];

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    _projectId = (ModalRoute.of(context)?.settings.arguments as Map? ?? {})['projectId']?.toString() ?? '';
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await _api.mcpTools();
      final list = <Map<String, dynamic>>[];
      for (final raw in (data['tools'] as List? ?? [])) {
        if (raw is Map) list.add(Map<String, dynamic>.from(raw));
      }
      if (!mounted) return;
      setState(() { _tools = list; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      context.showError(e);
    }
  }

  List<String> get _modules {
    final seen = <String>{'Tümü'};
    for (final t in _tools) {
      final m = t['annotations'] is Map ? (t['annotations'] as Map)['module']?.toString() : null;
      if (m != null) seen.add(m);
    }
    return seen.toList();
  }

  List<Map<String, dynamic>> get _visible {
    final q = _query.trim().toLowerCase();
    return _tools.where((t) {
      final mod = t['annotations'] is Map ? (t['annotations'] as Map)['module']?.toString() : '';
      if (_module != 'Tümü' && mod != _module) return false;
      if (q.isEmpty) return true;
      return '${t['name']} ${t['description']} $mod'.toLowerCase().contains(q);
    }).toList();
  }

  void _openTool(Map<String, dynamic> tool) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: TurkTheme.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18))),
      builder: (_) => _ToolRunnerSheet(api: _api, tool: tool, projectId: _projectId),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('MCP Paneli'), actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)]),
        body: _loading
            ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
            : Column(children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 6),
                  child: TextField(
                    controller: _search,
                    onChanged: (v) => setState(() => _query = v),
                    decoration: const InputDecoration(prefixIcon: Icon(Icons.search), labelText: 'Araç ara (isim, açıklama, modül)'),
                  ),
                ),
                SizedBox(
                  height: 44,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    itemCount: _modules.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 6),
                    itemBuilder: (_, i) {
                      final m = _modules[i];
                      return ChoiceChip(
                        label: Text(m, style: const TextStyle(fontSize: 12)),
                        selected: _module == m,
                        onSelected: (_) => setState(() => _module = m),
                      );
                    },
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 4),
                  child: Row(children: [
                    Expanded(
                      child: Text(
                        '${_tools.length} araç · 25 modül · ${_visible.length} sonuç${_projectId.isEmpty ? '' : ' · aktif proje: $_projectId'}',
                        style: const TextStyle(color: TurkTheme.muted, fontSize: 12),
                      ),
                    ),
                    IconButton(icon: const Icon(Icons.info_outline, size: 18, color: TurkTheme.muted), onPressed: () {
                      showDialog<void>(
                        context: context,
                        builder: (d) => AlertDialog(
                          backgroundColor: TurkTheme.surface,
                          title: const Text('Gerçek MCP çağrısı', style: TextStyle(color: TurkTheme.accent)),
                          content: const Text(
                            'Buradaki her araç sunucudaki McpRegistry üzerinden çalışır (POST /api/mcp/call). '
                            'Proje gerektiren araçlara aktif proje kimliği otomatik eklenir. Her çağrı denetim kaydına yazılır; '
                            'sahte veya örnek yanıt üretilmez.',
                            style: TextStyle(color: TurkTheme.text, fontSize: 13),
                          ),
                          actions: [TextButton(onPressed: () => Navigator.pop(d), child: const Text('Tamam'))],
                        ),
                      );
                    }),
                  ]),
                ),
                Expanded(
                  child: _visible.isEmpty
                      ? const Center(child: Text('Eşleşen araç yok.', style: TextStyle(color: TurkTheme.muted)))
                      : ListView.builder(
                          padding: const EdgeInsets.fromLTRB(12, 4, 12, 20),
                          itemCount: _visible.length,
                          itemBuilder: (_, i) {
                            final t = _visible[i];
                            final ann = t['annotations'] is Map ? Map<String, dynamic>.from(t['annotations'] as Map) : <String, dynamic>{};
                            final mutating = ann['mutating'] == true;
                            final needsProject = ann['requiresProject'] == true;
                            return Card(
                              child: ListTile(
                                dense: true,
                                leading: Icon(
                                  mutating ? Icons.edit_outlined : Icons.play_arrow_outlined,
                                  color: mutating ? TurkTheme.accent : TurkTheme.success,
                                  size: 20,
                                ),
                                title: Text('${t['name']}', style: const TextStyle(color: TurkTheme.text, fontSize: 13, fontWeight: FontWeight.w600)),
                                subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  const SizedBox(height: 2),
                                  Text('${t['description']}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11), maxLines: 3, overflow: TextOverflow.ellipsis),
                                  const SizedBox(height: 4),
                                  Text(
                                    '${ann['module'] ?? 'MCP'}${mutating ? ' · yazma' : ' · okuma'}${needsProject ? ' · proje gerekli' : ''}',
                                    style: TextStyle(color: mutating ? TurkTheme.accent : TurkTheme.success, fontSize: 10, fontFamily: 'monospace'),
                                  ),
                                ]),
                                onTap: () => _openTool(t),
                              ),
                            );
                          },
                        ),
                ),
              ]),
      );
}

class _ToolRunnerSheet extends StatefulWidget {
  const _ToolRunnerSheet({required this.api, required this.tool, required this.projectId});
  final TurkApi api;
  final Map<String, dynamic> tool;
  final String projectId;
  @override
  State<_ToolRunnerSheet> createState() => _ToolRunnerSheetState();
}

class _ToolRunnerSheetState extends State<_ToolRunnerSheet> {
  late final TextEditingController _args;
  bool _busy = false;
  String? _error;
  Map<String, dynamic>? _result;

  String get _name => widget.tool['name']?.toString() ?? '';

  @override
  void initState() {
    super.initState();
    final args = <String, dynamic>{};
    if (widget.projectId.isNotEmpty) args['_activeProjectId'] = widget.projectId;
    final schema = widget.tool['inputSchema'];
    if (schema is Map && schema['required'] is List) {
      for (final r in schema['required'] as List) {
        final key = r.toString();
        if (!args.containsKey(key)) args[key] = '';
      }
    }
    _args = TextEditingController(text: const JsonEncoder.withIndent('  ').convert(args));
  }

  @override
  void dispose() {
    _args.dispose();
    super.dispose();
  }

  Future<void> _run() async {
    Map<String, dynamic> parsed;
    try {
      final decoded = jsonDecode(_args.text.trim().isEmpty ? '{}' : _args.text);
      if (decoded is! Map) throw const FormatException('Argümanlar bir JSON nesnesi olmalı');
      parsed = Map<String, dynamic>.from(decoded);
    } on FormatException catch (e) {
      setState(() => _error = 'Geçersiz JSON: ${e.message}');
      return;
    }
    if (widget.projectId.isNotEmpty && !parsed.containsKey('_activeProjectId')) {
      parsed['_activeProjectId'] = widget.projectId;
    }
    setState(() { _busy = true; _error = null; _result = null; });
    try {
      final res = await widget.api.mcpCall(_name, parsed);
      if (!mounted) return;
      setState(() {
        _result = res;
        _error = res['isError'] == true ? '${res['structuredContent']?['error']?['code'] ?? 'ERROR'}: ${res['structuredContent']?['error']?['message'] ?? res['content']}' : null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final maxH = MediaQuery.of(context).size.height * 0.86;
    final schema = widget.tool['inputSchema'];
    final output = _result == null
        ? ''
        : const JsonEncoder.withIndent('  ').convert(_result!['structuredContent'] ?? _result);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxH),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(_name, style: const TextStyle(color: TurkTheme.accent, fontSize: 17, fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            Text('${widget.tool['description'] ?? ''}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12, height: 1.4)),
            const SizedBox(height: 12),
            const Text('Girdi şeması (JSON Schema)', style: TextStyle(color: TurkTheme.text, fontSize: 12, fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: TurkTheme.background, borderRadius: BorderRadius.circular(10), border: Border.all(color: TurkTheme.border)),
              child: SelectableText(const JsonEncoder.withIndent('  ').convert(schema ?? {}), style: const TextStyle(color: TurkTheme.muted, fontSize: 11, fontFamily: 'monospace')),
            ),
            const SizedBox(height: 12),
            const Text('Argümanlar (JSON)', style: TextStyle(color: TurkTheme.text, fontSize: 12, fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            TextField(
              controller: _args,
              maxLines: 7,
              style: const TextStyle(fontFamily: 'monospace', fontSize: 12, color: TurkTheme.text),
            ),
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: _busy ? null : _run,
              icon: _busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: TurkTheme.background)) : const Icon(Icons.play_arrow),
              label: Text(_busy ? 'Çalışıyor…' : 'Aracı Çalıştır'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              TurkTheme.notice(_error!, color: TurkTheme.danger, icon: Icons.error_outline),
            ],
            if (output.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(_result?['isError'] == true ? 'Hata yanıtı' : 'Gerçek yanıt (structuredContent)', style: const TextStyle(color: TurkTheme.text, fontSize: 12, fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: TurkTheme.background, borderRadius: BorderRadius.circular(10), border: Border.all(color: TurkTheme.border)),
                child: SelectableText(output, style: const TextStyle(color: TurkTheme.text, fontSize: 11, fontFamily: 'monospace')),
              ),
            ],
          ]),
        ),
      ),
    );
  }
}
