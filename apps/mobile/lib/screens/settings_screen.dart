import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Settings & Security: OAuth grants, BYOK API key, audit log, explicit disconnect.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final _api = TurkApi();
  final _apiKey = TextEditingController();
  final _server = TextEditingController();
  bool _loading = true;
  bool _serverTesting = false;
  String? _serverStatus;
  Map<String, dynamic>? _me;
  Map<String, dynamic>? _audit;

  @override
  void initState() {
    super.initState();
    _api.serverUrl.then((url) { if (mounted) _server.text = url; });
    _load();
  }

  @override
  void dispose() {
    _apiKey.dispose();
    _server.dispose();
    super.dispose();
  }

  Future<bool> _saveServer() async {
    try {
      await _api.setServerUrl(_server.text);
      if (mounted) setState(() => _serverStatus = 'Sunucu adresi güvenli depolamaya kaydedildi.');
      return true;
    } on ApiException catch (e) {
      if (mounted) setState(() => _serverStatus = e.message);
      return false;
    }
  }

  Future<void> _testServer() async {
    if (!await _saveServer()) return;
    setState(() { _serverTesting = true; _serverStatus = null; });
    final error = await _api.testConnection();
    if (!mounted) return;
    setState(() {
      _serverTesting = false;
      _serverStatus = error ?? 'Bağlantı başarılı · /health yanıt verdi';
    });
  }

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
              TurkTheme.sectionTitle('API sunucusu'),
              TurkTheme.panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                TextField(controller: _server, keyboardType: TextInputType.url, autocorrect: false,
                  decoration: const InputDecoration(labelText: 'Sunucu adresi', hintText: 'https://api.ornek.com', prefixIcon: Icon(Icons.dns_outlined))),
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  FilledButton.tonalIcon(onPressed: _serverTesting ? null : _testServer,
                    icon: _serverTesting ? const SizedBox(width: 15, height: 15, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.wifi_tethering),
                    label: Text(_serverTesting ? 'Test ediliyor…' : 'Kaydet ve Test Et')),
                  TextButton(onPressed: () async {
                    await _api.resetServerUrl();
                    final url = await _api.serverUrl;
                    if (mounted) setState(() { _server.text = url; _serverStatus = 'Varsayılan adres geri yüklendi.'; });
                  }, child: const Text('Varsayılana dön')),
                ]),
                if (_serverStatus != null) ...[
                  const SizedBox(height: 8),
                  Text(_serverStatus!, style: TextStyle(fontSize: 12,
                    color: _serverStatus!.startsWith('Bağlantı başarılı') || _serverStatus!.startsWith('Sunucu adresi') || _serverStatus!.startsWith('Varsayılan') ? TurkTheme.success : TurkTheme.danger)),
                ],
                const SizedBox(height: 6),
                const Text('Emülatörde varsayılan 10.0.2.2:8080 kullanılır. Telefonda sunucunun LAN IP’sini girin veya herkese açık HTTPS adresinizi kullanın.',
                  style: TextStyle(color: TurkTheme.muted, fontSize: 12, height: 1.4)),
              ])),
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
