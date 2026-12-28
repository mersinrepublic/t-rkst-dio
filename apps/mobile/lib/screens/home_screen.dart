import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _api = TurkApi();
  final _editor = EditorState();
  bool _loading = true;
  Map<String, dynamic> _me = {};
  Map<String, dynamic> _universes = {};
  Map<String, dynamic> _projects = {};

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([_api.getMe(), _api.listUniverses(), _api.listProjects()]);
      if (!mounted) return;
      setState(() {
        _me = results[0];
        _universes = results[1];
        _projects = results[2];
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      context.showError(e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final universes = (_universes['universes'] as List? ?? []);
    final projects = (_projects['projects'] as List? ?? []);
    return Scaffold(
      appBar: AppBar(
        title: Row(children: [TurkTheme.brandMark(size: 30), const SizedBox(width: 10), const Text('TÜRK STÜDİO')]),
        actions: [IconButton(icon: const Icon(Icons.settings_outlined), onPressed: () => Navigator.pushNamed(context, '/settings'))],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: 0,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.dashboard_outlined), label: 'Panel'),
          NavigationDestination(icon: Icon(Icons.games_outlined), label: 'Deneyimler'),
          NavigationDestination(icon: Icon(Icons.folder_open_outlined), label: 'Projeler'),
          NavigationDestination(icon: Icon(Icons.build_circle_outlined), label: 'Toolbox'),
        ],
        onDestinationSelected: (i) {
          if (i == 0) return;
          Navigator.pushNamed(context, ['/home', '/experiences', '/import', '/toolbox'][i]);
        },
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
            : ListView(padding: const EdgeInsets.all(18), children: [
                Card(child: Padding(padding: const EdgeInsets.all(16), child: Row(children: [
                  CircleAvatar(backgroundColor: TurkTheme.accentSoft, child: Text((_me['displayName'] ?? _me['username'] ?? 'R')[0].toString().toUpperCase(), style: const TextStyle(color: TurkTheme.accent, fontWeight: FontWeight.bold))),
                  const SizedBox(width: 14),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(_me['displayName'] ?? _me['username'] ?? 'Roblox', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: TurkTheme.text)),
                    Text('Roblox ID: ${_me['id'] ?? '-'} · ${(_me['scopes'] as List? ?? []).length} OAuth izni', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                  ])),
                  const Icon(Icons.verified, color: TurkTheme.success),
                ]))),
                TurkTheme.sectionTitle('Hızlı işlemler'),
                Wrap(spacing: 10, runSpacing: 10, children: [
                  _ActionChip(icon: Icons.games_outlined, label: 'Deneyimler', onTap: () => Navigator.pushNamed(context, '/experiences')),
                  _ActionChip(icon: Icons.upload_file_outlined, label: 'Place İçe Aktar', onTap: () => Navigator.pushNamed(context, '/import')),
                  _ActionChip(icon: Icons.code_outlined, label: 'Editör', onTap: () => projects.isEmpty ? context.showError('Önce gerçek bir .rbxlx place dosyası içe aktarın') : _openProject(projects.first)),
                  _ActionChip(icon: Icons.cloud_upload_outlined, label: 'Yayınla', onTap: () => Navigator.pushNamed(context, '/publish')),
                ]),
                TurkTheme.sectionTitle('Yetkili deneyimler (${universes.length})', trailing: TextButton(onPressed: () => Navigator.pushNamed(context, '/experiences'), child: const Text('Tümü'))),
                if (universes.isEmpty)
                  TurkTheme.notice('OAuth onay ekranında yetkilendirilen deneyim bulunamadı. Resmî Open Cloud üçüncü taraflara tüm deneyimleri listeleme izni vermez; Deneyimler ekranından bilinen Universe ID bağlayabilirsiniz.'),
                ...universes.take(6).map((u) => Card(
                      child: ListTile(
                        leading: const Icon(Icons.games, color: TurkTheme.accent),
                        title: Text(u['displayName'] ?? 'Universe ${u['universeId']}', style: const TextStyle(color: TurkTheme.text)),
                        subtitle: Text('Universe ${u['universeId']} · ${u['ownerType'] ?? 'Bilinmeyen sahip'}${u['ownerGroupId'] != null ? ' ${u['ownerGroupId']}' : ''}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                        trailing: const Icon(Icons.chevron_right, color: TurkTheme.muted),
                        onTap: () => Navigator.pushNamed(context, '/experience', arguments: {'universeId': u['universeId'].toString(), 'name': u['displayName']}),
                      ),
                    )),
                TurkTheme.sectionTitle('Yerel projeler (${projects.length})'),
                if (projects.isEmpty) const Padding(padding: EdgeInsets.all(12), child: Text('Henüz içe aktarılmış .rbxlx projesi yok.', style: TextStyle(color: TurkTheme.muted))),
                ...projects.map((p) => Card(child: ListTile(
                  leading: const Icon(Icons.description_outlined, color: TurkTheme.accent),
                  title: Text('Place ${p['placeId']}', style: const TextStyle(color: TurkTheme.text)),
                  subtitle: Text('Revizyon ${p['currentRevision']} · ${p['dirty'] == true ? 'Kaydedilmemiş değişiklik' : 'Temiz'} · ${p['sourceFormat']}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                  onTap: () => _openProject(p),
                ))),
                const SizedBox(height: 16),
                TurkTheme.notice('Veri politikası: Tüm deneyim, place ve sürüm bilgileri resmî Roblox Open Cloud API’lerinden okunur. Örnek/sahte oyun üretilmez.', icon: Icons.shield_outlined, color: TurkTheme.success),
              ]),
      ),
    );
  }

  Future<void> _openProject(Map<String, dynamic> p) async {
    await _api.activateProject(p['id'].toString());
    if (!mounted) return;
    _editor.selectProject(p);
    Navigator.pushNamed(context, '/workspace', arguments: {'projectId': p['id'].toString()});
  }
}

class _ActionChip extends StatelessWidget {
  const _ActionChip({required this.icon, required this.label, required this.onTap});
  final IconData icon; final String label; final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => ActionChip(
        avatar: Icon(icon, size: 18, color: TurkTheme.accent),
        label: Text(label, style: const TextStyle(color: TurkTheme.text)),
        backgroundColor: TurkTheme.surface,
        side: const BorderSide(color: TurkTheme.border),
        onPressed: onTap,
      );
}
