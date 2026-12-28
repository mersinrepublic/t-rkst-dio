import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';
import 'experience_detail_screen.dart';

/// Animation + UI/Sound/VFX screens combined: real instance/keyframe/Sound/ScreenGui inspection.
class AnimationUiScreen extends StatefulWidget {
  const AnimationUiScreen({super.key});
  @override
  State<AnimationUiScreen> createState() => _AnimationUiScreenState();
}

class _AnimationUiScreenState extends State<AnimationUiScreen> {
  final _api = TurkApi();
  String _projectId = '';
  int _tab = 0;
  bool _loading = true;
  bool _initialized = false;
  Map<String, dynamic>? _animation;
  Map<String, dynamic>? _ui;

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
      final a = await _api.mcpCall('animation.list_instances', {'_activeProjectId': _projectId});
      final u = await _api.mcpCall('ui.list_instances', {'_activeProjectId': _projectId});
      if (!mounted) return;
      setState(() {
        _animation = a['isError'] == true ? {'error': a['structuredContent']?['error']?['message']} : Map<String, dynamic>.from(a['structuredContent'] as Map? ?? {});
        _ui = u['isError'] == true ? {'error': u['structuredContent']?['error']?['message']} : Map<String, dynamic>.from(u['structuredContent'] as Map? ?? {});
        _loading = false;
      });
    } catch (e) {
      if (mounted) { setState(() => _loading = false); context.showError(e); }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Animasyon · UI · Ses / VFX'), actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)]),
        bottomNavigationBar: NavigationBar(selectedIndex: _tab, destinations: const [
          NavigationDestination(icon: Icon(Icons.animation), label: 'Animasyon'),
          NavigationDestination(icon: Icon(Icons.layers_outlined), label: 'UI'),
          NavigationDestination(icon: Icon(Icons.audiotrack), label: 'Ses / VFX'),
        ], onDestinationSelected: (i) => setState(() => _tab = i)),
        body: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
          : ListView(padding: const EdgeInsets.all(16), children: [
              if (_tab == 0) ...[
                TurkTheme.notice('Animasyon verileri gerçek .rbxlx içindeki Animation/KeyframeSequence örneklerinden okunur. .rbxm animasyon içe aktarımı için Roblox varlık kimliği gerekir.'),
                const SizedBox(height: 10),
                if (_animation != null) Card(child: Padding(padding: const EdgeInsets.all(14),
                  child: SelectableText('${_animation}', style: const TextStyle(color: TurkTheme.text, fontSize: 12, fontFamily: 'monospace')))),
              ] else if (_tab == 1) ...[
                TurkTheme.notice('ScreenGui / Frame / TextLabel / TextButton hiyerarşisi gerçek place belgesinden okunur; özellikler Properties ekranından düzenlenir.'),
                const SizedBox(height: 10),
                if (_ui != null) Card(child: Padding(padding: const EdgeInsets.all(14),
                  child: SelectableText('${_ui}', style: const TextStyle(color: TurkTheme.text, fontSize: 12, fontFamily: 'monospace')))),
              ] else ...[
                TurkTheme.notice('Sound, ParticleEmitter, Trail, Beam ve Atmosphere örnekleri gerçek .rbxlx belgesinde listelenir. Ses dosyaları Roblox Asset ID ile referans edilir; ikili ses yükleme bu sürümde yoktur.'),
                const SizedBox(height: 10),
                FutureBuilder<Map<String, dynamic>>(future: _api.mcpCall('ui.list_sound_vfx', {'_activeProjectId': _projectId}),
                  builder: (_, s) => !s.hasData ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
                    : Card(child: Padding(padding: const EdgeInsets.all(14), child: SelectableText('${s.data!['structuredContent']}',
                        style: const TextStyle(color: TurkTheme.text, fontSize: 12, fontFamily: 'monospace'))))),
              ],
            ]),
      );
}
