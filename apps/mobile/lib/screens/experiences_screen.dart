import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Real experiences: OAuth-granted universes, plus manual linking of known Universe IDs,
/// favorites, recently opened and search/sort over those real records.
class ExperiencesScreen extends StatefulWidget {
  const ExperiencesScreen({super.key});
  @override
  State<ExperiencesScreen> createState() => _ExperiencesScreenState();
}

class _ExperiencesScreenState extends State<ExperiencesScreen> {
  final _api = TurkApi();
  final _linkController = TextEditingController();
  final _searchController = TextEditingController();
  bool _loading = true;
  String _tab = 'Oyunlarım';
  String _sort = 'name';
  List<dynamic> _universes = [];
  List<dynamic> _recent = [];
  List<dynamic> _favorites = [];
  List<dynamic> _projects = [];

  static const _tabs = ['Oyunlarım', 'Kişisel projelerim', 'Grup projelerim', 'Yetkim olan projeler', 'Son açılan', 'Favoriler'];

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await _api.listUniverses();
      final projects = await _api.listProjects();
      final fav = await _api.mcpCall('experience.list_favorites');
      final recent = await _api.mcpCall('experience.list_recent');
      if (!mounted) return;
      setState(() {
        _universes = data['universes'] as List? ?? [];
        _projects = projects['projects'] as List? ?? [];
        _favorites = fav['structuredContent']?['favorites'] as List? ?? [];
        _recent = recent['structuredContent']?['recent'] as List? ?? [];
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      context.showError(e);
    }
  }

  Future<void> _link() async {
    final id = _linkController.text.trim();
    if (!RegExp(r'^\d+$').hasMatch(id)) { context.showError('Geçerli bir sayısal Universe ID girin'); return; }
    try {
      final detail = await _api.linkUniverse(id);
      if (!mounted) return;
      _linkController.clear();
      context.showError('Bağlandı: ${detail['universe']['displayName'] ?? id}');
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  Future<void> _favorite(String universeId) async {
    try {
      final isFav = _favorites.any((u) => u['universeId']?.toString() == universeId);
      await _api.mcpCall('experience.set_favorite', {'universeId': universeId, 'favorite': !isFav});
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  List<dynamic> get _visible {
    List<dynamic> list = _universes;
    if (_tab == 'Kişisel projelerim') list = _universes.where((u) => u['ownerType'] == 'User').toList();
    if (_tab == 'Grup projelerim') list = _universes.where((u) => u['ownerType'] == 'Group').toList();
    if (_tab == 'Yetkim olan projeler') list = _universes.where((u) => u['granted'] == true).toList();
    if (_tab == 'Son açılan') list = _recent;
    if (_tab == 'Favoriler') list = _favorites;
    final q = _searchController.text.trim().toLowerCase();
    if (q.isNotEmpty) list = list.where((u) => '${u['displayName'] ?? ''} ${u['universeId'] ?? ''}'.toLowerCase().contains(q)).toList();
    final sorted = List<dynamic>.from(list);
    if (_sort == 'name') sorted.sort((a, b) => '${a['displayName'] ?? ''}'.compareTo('${b['displayName'] ?? ''}'));
    if (_sort == 'id') sorted.sort((a, b) => '${a['universeId'] ?? ''}'.compareTo('${b['universeId'] ?? ''}'));
    if (_sort == 'updated') sorted.sort((a, b) => '${b['updatedAt'] ?? ''}'.compareTo('${a['updatedAt'] ?? ''}'));
    return sorted;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Deneyimler'), actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
          PopupMenuButton<String>(
            onSelected: (v) => setState(() => _sort = v),
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'name', child: Text('İsme göre')),
              PopupMenuItem(value: 'id', child: Text('Universe ID')),
              PopupMenuItem(value: 'updated', child: Text('Son güncelleme')),
            ],
            child: const Icon(Icons.sort),
          ),
        ]),
        body: Column(children: [
          Padding(padding: const EdgeInsets.fromLTRB(16, 14, 16, 8), child: Row(children: [
            Expanded(child: TextField(controller: _linkController, keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Bilinen Universe ID bağla', hintText: 'Örn. 123456789'))),
            const SizedBox(width: 10),
            FilledButton(onPressed: _link, child: const Text('Bağla')),
          ])),
          Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 8), child: TextField(controller: _searchController,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), labelText: 'Gerçek deneyimlerde ara'))),
          SizedBox(height: 46, child: ListView.separated(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12),
            itemCount: _tabs.length,
            separatorBuilder: (_, __) => const SizedBox(width: 6),
            itemBuilder: (_, i) => ChoiceChip(label: Text(_tabs[i]), selected: _tab == _tabs[i],
              onSelected: (_) => setState(() => _tab = _tabs[i])))),
          Expanded(child: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
            : ListView(padding: const EdgeInsets.all(14), children: [
                if (_tab == 'Oyunlarım') TurkTheme.notice('Resmî OAuth kapsamı, yalnızca onay verdiğiniz Universe kimliklerini döndürür. Sahip olduğunuz tüm oyunların otomatik listesi için Roblox üçüncü taraf API sağlamaz; yukarıdan Universe ID bağlayabilirsiniz.'),
                const SizedBox(height: 8),
                if (_visible.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('Bu sekmede gerçek kayıt yok.', style: TextStyle(color: TurkTheme.muted)))),
                ..._visible.map((u) {
                  final id = u['universeId']?.toString() ?? '';
                  return Card(child: ListTile(
                    leading: const Icon(Icons.games, color: TurkTheme.accent),
                    title: Text(u['displayName'] ?? (u['name'] ?? 'Universe $id'), style: const TextStyle(color: TurkTheme.text)),
                    subtitle: Text('Universe $id · ${u['ownerType'] ?? '-'}${u['ownerGroupId'] != null ? ' ${u['ownerGroupId']}' : ''}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                    trailing: Wrap(spacing: 2, children: [
                      IconButton(icon: const Icon(Icons.star_border), onPressed: () => _favorite(id)),
                      const Icon(Icons.chevron_right, color: TurkTheme.muted),
                    ]),
                    onTap: () => Navigator.pushNamed(context, '/experience', arguments: {'universeId': id, 'name': u['displayName'] ?? u['name']}),
                  ));
                }),
                if (_projects.isNotEmpty) ...[
                  TurkTheme.sectionTitle('İçe aktarılan gerçek place projeleri'),
                  ..._projects.map((p) => Card(child: ListTile(
                    leading: const Icon(Icons.description_outlined, color: TurkTheme.accent),
                    title: Text('Place ${p['placeId']} · Rev ${p['currentRevision']}', style: const TextStyle(color: TurkTheme.text)),
                    subtitle: Text('Universe ${p['universeId']} · ${p['dirty'] == true ? 'Değişiklik var' : 'Temiz'}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                    onTap: () => Navigator.pushNamed(context, '/workspace', arguments: {'projectId': p['id'].toString()}),
                  ))),
                ],
              ]),
          ),
        ]),
      );
}
