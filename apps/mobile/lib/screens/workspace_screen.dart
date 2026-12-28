import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Editor hub for a real imported place: exposes all 13 core services and 18 screens,
/// plus a live WebSocket channel subscribed to real project revisions.
class WorkspaceScreen extends StatefulWidget {
  const WorkspaceScreen({super.key});
  @override
  State<WorkspaceScreen> createState() => _WorkspaceScreenState();
}

class _WorkspaceScreenState extends State<WorkspaceScreen> {
  final _api = TurkApi();
  WebSocketChannel? _channel;
  final List<String> _events = [];
  Map<String, dynamic>? _project;
  bool _loading = true;
  String? _projectId;
  bool _initialized = false;

  static const _services = [
    'Workspace', 'Players', 'Lighting', 'MaterialService', 'ReplicatedStorage',
    'ServerStorage', 'StarterGui', 'StarterPack', 'StarterPlayer', 'Teams',
    'SoundService', 'TextChatService', 'TestService',
  ];

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    final args = ModalRoute.of(context)?.settings.arguments as Map? ?? {};
    _projectId = args['projectId']?.toString();
    _load(_projectId);
    if (_projectId != null) _connect(_projectId!);
  }

  Future<void> _load(String? id) async {
    if (id == null) { setState(() => _loading = false); return; }
    try {
      final p = await _api.getProject(id);
      if (mounted) setState(() { _project = p; _loading = false; });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  Future<void> _connect(String projectId) async {
    final token = await _api.token;
    if (token == null) return;
    final base = await _api.serverUrl;
    final ws = base.replaceFirst('http', 'ws');
    try {
      _channel = WebSocketChannel.connect(Uri.parse('$ws/ws?token=$token'));
      _channel!.stream.listen((msg) {
        if (!mounted) return;
        setState(() => _events.insert(0, '${DateTime.now().toIso8601String().substring(11, 19)} · $msg'));
        if (_events.length > 12) _events.removeLast();
        _load(projectId);
      }, onError: (_) {});
      await _channel!.ready;
      _channel!.sink.add(jsonEncode({'type': 'subscribe', 'projectId': projectId}));
    } catch (_) { /* offline editing still works via REST */ }
  }

  @override
  void dispose() { _channel?.sink.close(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final projectId = _projectId ?? _project?['id']?.toString();
    return Scaffold(
      appBar: AppBar(title: const Text('TÜRK STÜDİO · Çalışma Alanı'), actions: [
        if (projectId != null) IconButton(icon: const Icon(Icons.refresh), onPressed: () => _load(projectId)),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: 2,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.account_tree_outlined), label: 'Explorer'),
          NavigationDestination(icon: Icon(Icons.tune), label: 'Özellikler'),
          NavigationDestination(icon: Icon(Icons.dashboard_customize_outlined), label: 'Alan'),
          NavigationDestination(icon: Icon(Icons.code), label: 'Luau'),
        ],
        onDestinationSelected: (i) {
          if (i == 2) return;
          if (projectId == null) { context.showError('Aktif proje yok'); return; }
          Navigator.pushNamed(context, ['/explorer', '/properties', '/workspace', '/luau'][i], arguments: {'projectId': projectId});
        },
      ),
      body: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
        : ListView(padding: const EdgeInsets.all(16), children: [
            _project == null ? TurkTheme.notice('Bu ekran için gerçek bir .rbxlx projesi içe aktarılmalıdır.', color: TurkTheme.danger)
              : Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Place ${_project!['placeId']} · Universe ${_project!['universeId']}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: TurkTheme.text)),
                  const SizedBox(height: 6),
                  Text('Revizyon ${_project!['currentRevision']} · ${_project!['sourceFormat']} · ${_project!['dirty'] == true ? 'Yerel değişiklik var' : 'Sunucu ile eşit'}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                ]))),
            TurkTheme.sectionTitle('Düzenleyici modülleri'),
            GridView.builder(shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 2, mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: 2.3),
              itemCount: _tiles.length,
              itemBuilder: (_, i) {
                final t = _tiles[i];
                return InkWell(onTap: () {
                  if (projectId == null) { context.showError('Önce proje içe aktarın'); return; }
                  Navigator.pushNamed(context, t.route, arguments: {'projectId': projectId});
                }, child: Card(child: Padding(padding: const EdgeInsets.all(12), child: Row(children: [
                  Icon(t.icon, color: TurkTheme.accent, size: 22),
                  const SizedBox(width: 10),
                  Expanded(child: Text(t.label, style: const TextStyle(color: TurkTheme.text, fontWeight: FontWeight.w600, fontSize: 13))),
                ]))));
              }),
            TurkTheme.sectionTitle('13 çekirdek Roblox servisi'),
            Wrap(spacing: 8, runSpacing: 8, children: _services.map((s) => Chip(
              label: Text(s, style: const TextStyle(fontSize: 12, color: TurkTheme.text)),
              backgroundColor: TurkTheme.surfaceAlt,
              side: const BorderSide(color: TurkTheme.border),
            )).toList()),
            TurkTheme.sectionTitle('Canlı proje olayları (WebSocket)'),
            if (_events.isEmpty) const Text('Henüz revizyon olayı yok.', style: TextStyle(color: TurkTheme.muted, fontSize: 13)),
            ..._events.map((e) => Padding(padding: const EdgeInsets.symmetric(vertical: 3),
              child: Text(e, style: const TextStyle(color: TurkTheme.success, fontSize: 11, fontFamily: 'monospace')))),
          ]),
    );
  }

  static const _tiles = [
    _Tile('3D Stüdyo', Icons.view_in_ar_outlined, '/studio3d'),
    _Tile('AI Asistan', Icons.auto_awesome_outlined, '/ai'),
    _Tile('MCP Paneli', Icons.hub_outlined, '/mcp'),
    _Tile('Explorer', Icons.account_tree_outlined, '/explorer'),
    _Tile('Properties', Icons.tune, '/properties'),
    _Tile('Luau Script', Icons.code, '/luau'),
    _Tile('Terrain', Icons.terrain, '/terrain'),
    _Tile('Lighting', Icons.wb_sunny_outlined, '/lighting'),
    _Tile('Animasyon & UI', Icons.animation, '/animation-ui'),
    _Tile('Yayınlama', Icons.cloud_upload_outlined, '/publish'),
    _Tile('Sürümler & Yedek', Icons.history, '/versions'),
    _Tile('Toolbox', Icons.construction, '/toolbox'),
    _Tile('Ayarlar & Güvenlik', Icons.security, '/settings'),
  ];
}

class _Tile {
  const _Tile(this.label, this.icon, this.route);
  final String label; final IconData icon; final String route;
}
