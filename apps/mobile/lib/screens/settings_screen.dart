import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';
import 'experience_detail_screen.dart';

/// Settings & Security: OAuth grants, BYOK API key, audit log, explicit disconnect.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final _api = TurkApi();
  final _apiKey = TextEditingController();
  bool _loading = true;
  Map<String, dynamic>? _me;
  Map<String, dynamic>? _audit;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    try {
      final me = await _api.getMe();
      final audit = await _api.mcpCall('security.get_audit_log', {'limit': 20});
      if (!mounted) return;
      setState(() { _me = me; _audit = audit; _loading = false; });
    } catch (e) { if (mounted) { setState(() => _loading = false); context.showError(e); } }
  }

  Future<void> _saveKey() async {
    if (_apiKey.text.trim().length < 10) { context.showError('Geçerli bir Open Cloud API anahtarı girin'); return; }
    try {
      await _api.setApiKey(_apiKey.text.trim());
      _apiKey.clear();
      await _load();
    } catch (e) { if (mounted) context.showError(e); }
  }

  Future<void> _disconnect() async {
    if (!await context.confirmAction('Hesabı ayır', 'OAuth oturumu iptal edilecek ve yerel oturum anahtarı silinecek.')) return;
    try {
      await _api.disconnect();
      if (mounted) Navigator.pushNamedAndRemoveUntil(context, '/login', (_) => false);
    } catch (e) { if (mounted) context.showError(e); }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Ayarlar & Güvenlik')),
        body: _loading ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
          : ListView(padding: const EdgeInsets.all(16), children: [
              TurkTheme.notice('TÜRK STÜDİO şifre veya .ROBLOSECURITY çerezi istemez, saklamaz ve göndermez. OAuth erişim yenileme anahtarı veritabanında AES-256-GCM ile şifrelenir; yerel oturum anahtarı işletim sistemi güvenli depolamasındadır.', icon: Icons.shield_outlined, color: TurkTheme.success),
              TurkTheme.sectionTitle('Bağlı Roblox hesabı'),
              Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${_me?['displayName'] ?? '-'} (@${_me?['username'] ?? '-'})', style: const TextStyle(color: TurkTheme.text, fontSize: 16, fontWeight: FontWeight.w700)),
                Text('Roblox ID: ${_me?['id'] ?? '-'}' , style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
                const SizedBox(height: 8),
                const Text('Verilen OAuth kapsamları:', style: TextStyle(color: TurkTheme.muted, fontSize: 12)),
                Wrap(spacing: 6, runSpacing: 6, children: ((_me?['scopes'] as List?) ?? []).map((s) => Chip(
                  label: Text('$s', style: const TextStyle(fontSize: 10, color: TurkTheme.text)),
                  backgroundColor: TurkTheme.surfaceAlt,
                )).toList()),
              ]))),
              TurkTheme.sectionTitle('BYOK Open Cloud API anahtarı (opsiyonel)'),
              TurkTheme.notice('DataStore, place sürüm geçmişi ve bazı analiz uçları yalnızca API anahtarıyla çalışır. Anahtar AES-256-GCM ile şifrelenir.'),
              const SizedBox(height: 10),
              TextField(controller: _apiKey, obscureText: true, decoration: const InputDecoration(labelText: 'Open Cloud API Key', hintText: 'Anahtarınızı buraya girin')),
              const SizedBox(height: 10),
              FilledButton(onPressed: _saveKey, child: const Text('Anahtarı Şifrele ve Kaydet')),
              TurkTheme.sectionTitle('Denetim kaydı (son 20 işlem)'),
              if (_audit == null || _audit!['isError'] == true)
                TurkTheme.notice('Denetim kaydı okunamadı.', color: TurkTheme.danger)
              else ...((_audit!['structuredContent']?['entries'] as List? ?? []).map((e) => ListTile(
                dense: true,
                title: Text('${e['action']}', style: const TextStyle(color: TurkTheme.text, fontSize: 12)),
                subtitle: Text('${e['createdAt'] ?? ''} · ${e['success'] == false ? 'HATA' : 'OK'}', style: const TextStyle(color: TurkTheme.muted, fontSize: 11)),
              ))),
              const SizedBox(height: 18),
              OutlinedButton.icon(onPressed: _disconnect, icon: const Icon(Icons.logout, color: TurkTheme.danger),
                label: const Text('Roblox Hesabını Ayır', style: TextStyle(color: TurkTheme.danger))),
            ]),
      );
}
