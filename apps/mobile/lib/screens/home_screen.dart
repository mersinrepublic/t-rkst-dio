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
    final displayName = (_me['displayName'] ?? _me['username'] ?? 'Roblox').toString();
    final avatarLetter = displayName.isNotEmpty ? displayName[0].toUpperCase() : 'R';
    return Scaffold(
      appBar: AppBar(
        title: Row(children: [TurkTheme.brandMark(size: 32), const SizedBox(width: 11), const Text('TÜRK STÜDİO')]),
        actions: [
          Padding(padding: const EdgeInsets.only(right: 4), child: TurkTheme.statusBadge('BAĞLI')),
          IconButton(tooltip: 'Ayarlar', icon: const Icon(Icons.settings_outlined), onPressed: () => Navigator.pushNamed(context, '/settings')),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: 0,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.dashboard_outlined), selectedIcon: Icon(Icons.dashboard), label: 'Panel'),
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
            : ListView(padding: const EdgeInsets.fromLTRB(18, 12, 18, 24), children: [
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    gradient: TurkTheme.heroGradient,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: TurkTheme.border),
                  ),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      CircleAvatar(
                        radius: 23,
                        backgroundColor: TurkTheme.accentSoft,
                        child: Text(avatarLetter, style: const TextStyle(color: TurkTheme.accent, fontWeight: FontWeight.w800, fontSize: 18)),
                      ),
                      const SizedBox(width: 12),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('Merhaba, $displayName', maxLines: 1, overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: TurkTheme.text)),
                        Text('Roblox hesabı doğrulandı · ID ${_me['id'] ?? '-'}',
                            style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                      ])),
                      const Icon(Icons.verified, color: TurkTheme.success),
                    ]),
                    const SizedBox(height: 18),
                    const Text('Stüdyon hazır.', style: TextStyle(color: TurkTheme.text, fontSize: 23, fontWeight: FontWeight.w800, letterSpacing: -0.3)),
                    const SizedBox(height: 5),
                    const Text('Studio dosyalarını içe aktar, gerçek place verin üzerinde çalış.',
                        style: TextStyle(color: TurkTheme.muted, fontSize: 13, height: 1.4)),
                    const SizedBox(height: 16),
                    Row(children: [
                      _Metric(value: '${universes.length}', label: 'Deneyim', icon: Icons.games_outlined),
                      const SizedBox(width: 10),
                      _Metric(value: '${projects.length}', label: 'Proje', icon: Icons.folder_open_outlined),
                      const SizedBox(width: 10),
                      _Metric(value: '${(_me['scopes'] as List? ?? []).length}', label: 'İzin', icon: Icons.verified_user_outlined),
                    ]),
                  ]),
                ),
                TurkTheme.sectionTitle('Hızlı erişim'),
                Row(children: [
                  Expanded(child: _QuickAction(
                    icon: Icons.file_open_outlined,
                    title: 'Dosya Aç',
                    subtitle: '.rbxl · .rbxm · XML',
                    prominent: true,
                    onTap: () => Navigator.pushNamed(context, '/import'),
                  )),
                  const SizedBox(width: 10),
                  Expanded(child: _QuickAction(
                    icon: Icons.games_outlined,
                    title: 'Deneyimler',
                    subtitle: 'Yetkili içeriklerin',
                    onTap: () => Navigator.pushNamed(context, '/experiences'),
                  )),
                ]),
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(child: _QuickAction(
                    icon: Icons.code_rounded,
                    title: 'Editöre Git',
                    subtitle: projects.isEmpty ? 'Önce dosya aç' : 'Son projeyi düzenle',
                    onTap: () => projects.isEmpty
                        ? Navigator.pushNamed(context, '/import')
                        : _openProject(Map<String, dynamic>.from(projects.first as Map)),
                  )),
                  const SizedBox(width: 10),
                  Expanded(child: _QuickAction(
                    icon: Icons.cloud_upload_outlined,
                    title: 'Yayın Merkezi',
                    subtitle: 'Onaylı Open Cloud',
                    onTap: () => Navigator.pushNamed(context, '/publish'),
                  )),
                ]),
                TurkTheme.sectionTitle('Son projeler', trailing: TextButton(
                  onPressed: () => Navigator.pushNamed(context, '/import'),
                  child: const Text('Dosya Aç'),
                )),
                if (projects.isEmpty)
                  TurkTheme.panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Icon(Icons.folder_off_outlined, color: TurkTheme.muted, size: 26),
                    const SizedBox(height: 9),
                    const Text('Henüz proje yok', style: TextStyle(color: TurkTheme.text, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    const Text('.rbxl, .rbxlx, .rbxm veya .rbxmx dosyanı açarak başla.', style: TextStyle(color: TurkTheme.muted, fontSize: 12)),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(onPressed: () => Navigator.pushNamed(context, '/import'),
                      icon: const Icon(Icons.add), label: const Text('Studio dosyası seç')),
                  ]))
                else
                  ...projects.take(5).map((raw) {
                    final p = Map<String, dynamic>.from(raw as Map);
                    final placeId = p['placeId'] ?? p['place_id'] ?? '-';
                    final format = (p['sourceFormat'] ?? p['source_format'] ?? 'rbxlx').toString().toUpperCase();
                    final revision = p['currentRevision'] ?? p['current_revision'] ?? '-';
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: () => _openProject(p),
                        child: TurkTheme.panel(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12), child: Row(children: [
                          Container(width: 42, height: 42, decoration: BoxDecoration(color: TurkTheme.accentSoft, borderRadius: BorderRadius.circular(12)),
                              alignment: Alignment.center, child: const Icon(Icons.description_outlined, color: TurkTheme.accent)),
                          const SizedBox(width: 12),
                          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('Place $placeId', style: const TextStyle(color: TurkTheme.text, fontWeight: FontWeight.w700)),
                            const SizedBox(height: 3),
                            Text('Rev. $revision · ${p['dirty'] == true ? 'Değişiklik var' : 'Kaydedildi'}',
                                style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                          ])),
                          TurkTheme.statusBadge(format, color: p['dirty'] == true ? TurkTheme.accent : TurkTheme.success),
                          const SizedBox(width: 6),
                          const Icon(Icons.chevron_right, color: TurkTheme.muted),
                        ])),
                      ),
                    );
                  }),
                TurkTheme.sectionTitle('Yetkili deneyimler (${universes.length})', trailing: TextButton(
                  onPressed: () => Navigator.pushNamed(context, '/experiences'), child: const Text('Tümü'))),
                if (universes.isEmpty)
                  TurkTheme.notice('OAuth ile yetkilendirilmiş deneyim bulunamadı. Deneyimler ekranından bildiğin Universe ID’yi bağlayabilirsin.'),
                ...universes.take(4).map((raw) {
                  final u = Map<String, dynamic>.from(raw as Map);
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Card(child: ListTile(
                      leading: Container(width: 38, height: 38, decoration: BoxDecoration(color: TurkTheme.accentSoft, borderRadius: BorderRadius.circular(11)),
                          alignment: Alignment.center, child: const Icon(Icons.sports_esports_outlined, color: TurkTheme.accent, size: 20)),
                      title: Text(u['displayName'] ?? 'Universe ${u['universeId']}', style: const TextStyle(color: TurkTheme.text, fontWeight: FontWeight.w600)),
                      subtitle: Text('Universe ${u['universeId']} · ${u['ownerType'] ?? 'Sahip bilinmiyor'}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                      trailing: const Icon(Icons.chevron_right, color: TurkTheme.muted),
                      onTap: () => Navigator.pushNamed(context, '/experience', arguments: {'universeId': u['universeId'].toString(), 'name': u['displayName']}),
                    )),
                  );
                }),
                const SizedBox(height: 12),
                TurkTheme.notice('Gerçek Roblox Open Cloud verisi kullanılır. Şifre veya oturum çerezi istenmez.', icon: Icons.shield_outlined, color: TurkTheme.success),
              ]),
      ),
    );
  }

  Future<void> _openProject(Map<String, dynamic> p) async {
    try {
      await _api.activateProject(p['id'].toString());
      if (!mounted) return;
      _editor.selectProject(p);
      Navigator.pushNamed(context, '/workspace', arguments: {'projectId': p['id'].toString()});
    } catch (e) {
      if (mounted) context.showError(e);
    }
  }
}

class _Metric extends StatelessWidget {
  const _Metric({required this.value, required this.label, required this.icon});
  final String value;
  final String label;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Expanded(child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
        decoration: BoxDecoration(color: TurkTheme.background.withAlpha(130), borderRadius: BorderRadius.circular(12), border: Border.all(color: TurkTheme.border)),
        child: Row(children: [
          Icon(icon, size: 16, color: TurkTheme.accent),
          const SizedBox(width: 7),
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(value, style: const TextStyle(color: TurkTheme.text, fontSize: 15, fontWeight: FontWeight.w800)),
            Text(label, style: const TextStyle(color: TurkTheme.muted, fontSize: 10)),
          ]),
        ]),
      ));
}

class _QuickAction extends StatelessWidget {
  const _QuickAction({required this.icon, required this.title, required this.subtitle, required this.onTap, this.prominent = false});
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final bool prominent;
  @override
  Widget build(BuildContext context) => Material(
        color: prominent ? const Color(0xFF282219) : TurkTheme.surface,
        borderRadius: BorderRadius.circular(15),
        child: InkWell(
          borderRadius: BorderRadius.circular(15),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.all(13),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(15), border: Border.all(color: prominent ? TurkTheme.accent.withAlpha(90) : TurkTheme.border)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(icon, size: 22, color: prominent ? TurkTheme.accentBright : TurkTheme.accent),
              const SizedBox(height: 12),
              Text(title, style: const TextStyle(color: TurkTheme.text, fontSize: 13, fontWeight: FontWeight.w700)),
              const SizedBox(height: 3),
              Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: TurkTheme.muted, fontSize: 10)),
            ]),
          ),
        ),
      );
}
