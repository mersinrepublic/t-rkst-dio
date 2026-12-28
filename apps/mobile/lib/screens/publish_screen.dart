import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Mandatory-confirm real Open Cloud publish screen; verifies the returned revision ID.
class PublishScreen extends StatefulWidget {
  const PublishScreen({super.key});
  @override
  State<PublishScreen> createState() => _PublishScreenState();
}

class _PublishScreenState extends State<PublishScreen> {
  final _api = TurkApi();
  final _expected = TextEditingController();
  bool _busy = false;
  bool _publishLive = true;
  bool _confirm = false;
  Map<String, dynamic>? _preflight;
  Map<String, dynamic>? _result;

  @override
  void initState() {
    super.initState();
    _runPreflight();
  }

  Future<void> _runPreflight() async {
    try {
      final r = await _api.mcpCall('ai.review_publish_risk');
      if (mounted && r['isError'] != true) setState(() => _preflight = Map<String, dynamic>.from(r['structuredContent'] as Map? ?? {}));
    } catch (_) {}
  }

  Future<void> _submit() async {
    if (!_confirm) { context.showError('Yayınlama onayı gerekli'); return; }
    final projects = await _api.listProjects();
    final active = projects['activeProjectId']?.toString();
    final list = projects['projects'] as List? ?? [];
    final project = list.cast<Map<String, dynamic>>().firstWhere((p) => p['id'].toString() == active,
      orElse: () => list.isNotEmpty ? Map<String, dynamic>.from(list.first as Map) : {});
    final id = project['id']?.toString();
    if (id == null) { context.showError('Yayınlanacak içe aktarılmış gerçek proje yok'); return; }
    setState(() => _busy = true);
    try {
      final r = await _api.publish(id, published: _publishLive, confirm: true,
        expectedVersion: _expected.text.trim().isEmpty ? null : _expected.text.trim());
      if (!mounted) return;
      setState(() => _result = r);
    } catch (e) {
      if (mounted) context.showError(e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Open Cloud ile Kaydet / Yayınla')),
        body: ListView(padding: const EdgeInsets.all(18), children: [
          TurkTheme.notice('Resmî PATCH /assets/v1/assets/{placeId} multipart + Operation yoklaması kullanılır. confirm:true olmadan hiçbir yazma yapılmaz. Yeni sürüm numarası (revisionId) Roblox yanıtından doğrulanır.'),
          const SizedBox(height: 14),
          if (_preflight != null) Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Yayın öncesi kontrol', style: TextStyle(color: TurkTheme.accent, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text('Hazır: ${_preflight!['ready'] == true ? 'Evet' : 'Hayır'} · ${_preflight!['bytes']} bayt',
                style: const TextStyle(color: TurkTheme.text, fontSize: 13)),
            if (_preflight!['liveVersion'] != null) Text('Roblox canlı sürümü: ${_preflight!['liveVersion']}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
            ...((_preflight!['risks'] as List? ?? []).map((r) => Padding(padding: const EdgeInsets.only(top: 4),
              child: Text('• $r', style: const TextStyle(color: TurkTheme.danger, fontSize: 12))))),
          ]))),
          TurkTheme.sectionTitle('Yayın seçenekleri'),
          SwitchListTile(value: _publishLive, activeThumbColor: TurkTheme.accent,
            title: const Text('Canlı yayınla (published: true)', style: TextStyle(color: TurkTheme.text)),
            subtitle: const Text('Kapatırsanız yalnızca yeni sürüm kaydedilir (published: false)', style: TextStyle(color: TurkTheme.muted, fontSize: 12)),
            onChanged: (v) => setState(() => _publishLive = v)),
          TextField(controller: _expected, decoration: const InputDecoration(labelText: 'Beklenen canlı sürüm (opsiyonel çakışma kontrolü)')),
          const SizedBox(height: 10),
          CheckboxListTile(value: _confirm, activeColor: TurkTheme.accent,
            title: const Text('Gerçek Roblox place dosyasını değiştirmeyi onaylıyorum', style: TextStyle(color: TurkTheme.text)),
            onChanged: (v) => setState(() => _confirm = v ?? false)),
          FilledButton.icon(onPressed: _busy || !_confirm ? null : _submit,
            icon: _busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: TurkTheme.background)) : const Icon(Icons.cloud_upload_outlined),
            label: Text(_publishLive ? 'Onaylı Yayınla' : 'Onaylı Sürüm Kaydet')),
          if (_result != null) ...[
            TurkTheme.sectionTitle('Roblox işlem sonucu'),
            Card(child: Padding(padding: const EdgeInsets.all(14), child: SelectableText('$_result',
              style: const TextStyle(color: TurkTheme.success, fontSize: 12, fontFamily: 'monospace')))),
          ],
        ]),
      );
}
