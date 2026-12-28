import 'dart:convert';
import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

class _AiAction {
  const _AiAction(this.icon, this.title, this.subtitle, this.tool);
  final IconData icon;
  final String title;
  final String subtitle;
  final String tool;
}

/// AI Assistant built on the real, deterministic MCP AI module.
/// It analyses the imported .rbxlx document on the server (no external LLM, no invented results):
/// structural inspection, suspicious pattern scan, unused scripts, property fixes and publish risk.
class AiAssistantScreen extends StatefulWidget {
  const AiAssistantScreen({super.key});
  @override
  State<AiAssistantScreen> createState() => _AiAssistantScreenState();
}

class _AiAssistantScreenState extends State<AiAssistantScreen> {
  final _api = TurkApi();
  String _projectId = '';
  bool _initialized = false;
  bool _busy = false;
  String _title = 'Henüz analiz çalıştırılmadı';
  String? _error;
  String _output = '';

  static const _actions = [
    _AiAction(Icons.travel_explore, 'Place yapısını incele', 'Servisler, sınıf dağılımı, script sayısı ve yayın uyarıları', 'ai.inspect_place'),
    _AiAction(Icons.warning_amber_outlined, 'Riskli Luau desenleri', 'loadstring, sonsuz döngü, HTTP çağrıları, yazma noktaları', 'ai.find_suspicious_patterns'),
    _AiAction(Icons.link_off, 'Kullanılmayan scriptler', 'Hiçbir yerden require/referans edilmeyen scriptleri bulur', 'ai.find_unused_scripts'),
    _AiAction(Icons.tune, 'Özellik düzeltme önerileri', 'Anchored/collision, gizli GUI, negatif boyut kontrolleri', 'ai.suggest_property_fixes'),
    _AiAction(Icons.fact_check_outlined, 'Yayın riski değerlendirmesi', 'Kapsam, sürüm çakışması, dosya boyutu ve desteklenmeyen sınıflar', 'ai.review_publish_risk'),
  ];

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    _projectId = (ModalRoute.of(context)?.settings.arguments as Map? ?? {})['projectId']?.toString() ?? '';
  }

  Future<void> _run(String tool, String title, {Map<String, dynamic> args = const {}}) async {
    if (_projectId.isEmpty) {
      context.showError('Aktif proje yok. Önce gerçek bir .rbxlx dosyası içe aktarın.');
      return;
    }
    setState(() { _busy = true; _error = null; _title = title; });
    try {
      final r = await _api.mcpCall(tool, {'_activeProjectId': _projectId, ...args});
      if (!mounted) return;
      if (r['isError'] == true) {
        final err = r['structuredContent']?['error'];
        setState(() {
          _error = err is Map ? '${err['code']}: ${err['message']}' : '${r['content']}';
          _output = '';
        });
      } else {
        setState(() {
          _error = null;
          _output = const JsonEncoder.withIndent('  ').convert(r['structuredContent'] ?? r);
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _summarizeScript() async {
    if (_projectId.isEmpty) {
      context.showError('Aktif proje yok. Önce gerçek bir .rbxlx dosyası içe aktarın.');
      return;
    }
    try {
      final listing = await _api.mcpCall('luau.list_scripts', {'_activeProjectId': _projectId});
      if (!mounted) return;
      if (listing['isError'] == true) {
        context.showError(listing['structuredContent']?['error']?['message'] ?? 'Scriptler okunamadı');
        return;
      }
      final scripts = (listing['structuredContent']?['scripts'] as List? ?? []);
      if (scripts.isEmpty) {
        context.showError('Bu projede script bulunamadı');
        return;
      }
      final picked = await showDialog<Map<String, dynamic>>(
        context: context,
        builder: (d) => SimpleDialog(
          backgroundColor: TurkTheme.surface,
          title: const Text('Özetlenecek script', style: TextStyle(color: TurkTheme.accent)),
          children: scripts.map((raw) {
            final m = Map<String, dynamic>.from(raw as Map);
            return SimpleDialogOption(
              onPressed: () => Navigator.pop(d, m),
              child: Text('${m['name']} · ${m['className']}', style: const TextStyle(color: TurkTheme.text)),
            );
          }).toList(),
        ),
      );
      if (picked == null) return;
      await _run('ai.summarize_script', 'Script özeti · ${picked['name']}', args: {'referent': picked['referent'].toString()});
    } catch (e) {
      if (mounted) context.showError(e);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('AI Asistan · Gerçek Analiz')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          TurkTheme.notice(
            'Bu asistan harici bir dil modeline veri göndermez; tüm sonuçlar içe aktarılan gerçek .rbxlx belgesi üzerinde '
            'sunucudaki deterministik MCP AI araçlarıyla üretilir (ai.* modülü).',
            icon: Icons.auto_awesome_outlined,
            color: TurkTheme.success,
          ),
          const SizedBox(height: 12),
          ..._actions.map((a) => Card(
                child: ListTile(
                  leading: Icon(a.icon, color: TurkTheme.accent),
                  title: Text(a.title, style: const TextStyle(color: TurkTheme.text, fontWeight: FontWeight.w600, fontSize: 14)),
                  subtitle: Text(a.subtitle, style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
                  trailing: _busy ? null : const Icon(Icons.chevron_right, color: TurkTheme.muted),
                  onTap: _busy ? null : () => _run(a.tool, a.title),
                ),
              )),
          Card(
            child: ListTile(
              leading: const Icon(Icons.description_outlined, color: TurkTheme.accent),
              title: const Text('Script yapısal özeti', style: TextStyle(color: TurkTheme.text, fontWeight: FontWeight.w600, fontSize: 14)),
              subtitle: const Text('Fonksiyonlar, servis kullanımı, remote/bağlantı sayıları ve tanılamalar', style: TextStyle(color: TurkTheme.muted, fontSize: 11)),
              trailing: _busy ? null : const Icon(Icons.chevron_right, color: TurkTheme.muted),
              onTap: _busy ? null : _summarizeScript,
            ),
          ),
          const SizedBox(height: 12),
          Row(children: [
            const Expanded(child: Text('Sonuç', style: TextStyle(color: TurkTheme.text, fontSize: 15, fontWeight: FontWeight.w700))),
            if (_busy) const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: TurkTheme.accent)),
          ]),
          const SizedBox(height: 6),
          Text(_title, style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
          const SizedBox(height: 8),
          if (_error != null) TurkTheme.notice(_error!, color: TurkTheme.danger, icon: Icons.error_outline),
          if (_output.isNotEmpty)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: TurkTheme.background, borderRadius: BorderRadius.circular(12), border: Border.all(color: TurkTheme.border)),
              child: SelectableText(_output, style: const TextStyle(color: TurkTheme.text, fontSize: 11, fontFamily: 'monospace', height: 1.4)),
            ),
          if (_error == null && _output.isEmpty && !_busy)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 18),
              child: Text('Bir analiz seçin; sonuçlar gerçek proje verisinden okunur.', style: TextStyle(color: TurkTheme.muted, fontSize: 13)),
            ),
        ]),
      );
}
