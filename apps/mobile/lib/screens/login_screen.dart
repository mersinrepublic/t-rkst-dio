import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Official Roblox OAuth 2.0 Authorization Code + PKCE sign-in.
/// Passwords and .ROBLOSECURITY cookies are never requested or stored.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _api = TurkApi();
  final _server = TextEditingController();
  bool _loading = false;
  bool _testing = false;
  String? _serverStatus;

  @override
  void initState() {
    super.initState();
    _api.serverUrl.then((url) {
      if (mounted) _server.text = url;
    });
  }

  @override
  void dispose() {
    _server.dispose();
    super.dispose();
  }

  Future<bool> _saveServer() async {
    try {
      await _api.setServerUrl(_server.text);
      setState(() => _serverStatus = null);
      return true;
    } on ApiException catch (e) {
      setState(() => _serverStatus = e.message);
      return false;
    }
  }

  Future<void> _testServer() async {
    if (!await _saveServer()) return;
    setState(() { _testing = true; _serverStatus = null; });
    final error = await _api.testConnection();
    if (!mounted) return;
    setState(() {
      _testing = false;
      _serverStatus = error ?? 'Bağlantı başarılı · /health yanıt verdi';
    });
  }

  Future<void> _signIn() async {
    if (!await _saveServer()) return;
    setState(() => _loading = true);
    try {
      final config = await _api.getOAuthConfig();
      final start = await _api.startOAuth();
      // Prefer the explicit mobile deep-link scheme; fall back to the redirect URI scheme.
      final callbackScheme = (config['mobileRedirectScheme'] as String?) ?? Uri.parse(config['redirectUri'] as String).scheme;
      final result = await FlutterWebAuth2.authenticate(
        url: start['url'] as String,
        callbackUrlScheme: callbackScheme,
        options: const FlutterWebAuth2Options(preferEphemeral: true),
      );
      final uri = Uri.parse(result);
      if (uri.queryParameters['error'] != null) {
        throw Exception('Roblox OAuth reddedildi: ${uri.queryParameters['error']}');
      }
      // Mode A: backend exchanged the code (PKCE verifier stays server-side) and redirected ?session=<token>.
      var token = uri.queryParameters['session'];
      if (token == null) {
        // Mode B: Roblox redirected straight to the app with ?code=&state=; backend consumes state + verifier.
        final code = uri.queryParameters['code'];
        final state = uri.queryParameters['state'];
        if (code == null || state == null) throw Exception('Roblox OAuth yanıtında code/state eksik');
        final exchanged = await _api.postJson('/api/auth/callback', {'code': code, 'state': state});
        token = exchanged['token'] as String?;
      }
      if (token == null) throw Exception('Oturum anahtarı alınamadı');
      await _api.setToken(token);
      if (mounted) Navigator.pushReplacementNamed(context, '/home');
    } catch (e) {
      if (mounted) context.showError(TurkApi.friendlyError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFF182130), TurkTheme.background, TurkTheme.background],
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              stops: [0, 0.42, 1],
            ),
          ),
          child: SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 28),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [
                      TurkTheme.brandMark(size: 56),
                      const SizedBox(width: 14),
                      const Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('TÜRK STÜDİO', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w900, letterSpacing: 1.8, color: TurkTheme.text)),
                        SizedBox(height: 3),
                        Text('Roblox Open Cloud Stüdyosu', style: TextStyle(color: TurkTheme.accent, fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: 0.5)),
                      ])),
                      TurkTheme.statusBadge('RESMÎ API'),
                    ]),
                    const SizedBox(height: 30),
                    const Text('Gerçek hesabını bağla,\nplacesini düzenle.', style: TextStyle(fontSize: 30, height: 1.2, fontWeight: FontWeight.w800, color: TurkTheme.text, letterSpacing: -0.4)),
                    const SizedBox(height: 10),
                    const Text('Roblox hesabınla resmî OAuth üzerinden giriş yap; .rbxl, .rbxlx, .rbxm ve .rbxmx dosyalarını düzenleyip onaylı Open Cloud yayını yap.',
                        style: TextStyle(color: TurkTheme.muted, fontSize: 14, height: 1.55)),
                    const SizedBox(height: 24),
                    TurkTheme.panel(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6), child: Column(children: [
                      TurkTheme.featureTile(Icons.verified_user_outlined, 'Resmî OAuth 2.0 + PKCE', 'Şifre veya .ROBLOSECURITY çerezi istenmez'),
                      Divider(height: 1, color: TurkTheme.border),
                      TurkTheme.featureTile(Icons.folder_open_outlined, '.rbxl · .rbxlx · .rbxm · .rbxmx', 'İkili ve XML Studio dosyaları düzenlenebilir veri modeline açılır'),
                      Divider(height: 1, color: TurkTheme.border),
                      TurkTheme.featureTile(Icons.cloud_upload_outlined, 'Onaylı Open Cloud yayını', 'Yeni sürüm numarası doğrulanır'),
                    ])),
                    const SizedBox(height: 22),
                    TurkTheme.sectionTitle('Sunucu bağlantısı'),
                    TurkTheme.panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      TextField(
                        controller: _server,
                        keyboardType: TextInputType.url,
                        autocorrect: false,
                        decoration: const InputDecoration(
                          labelText: 'TÜRK STÜDİO API adresi',
                          hintText: defaultTargetPlatform == TargetPlatform.iOS
                              ? 'Simülatör: localhost:8080 · iPhone: 192.168.1.20:8080'
                              : 'Android emülatörü: 10.0.2.2:8080',
                          prefixIcon: Icon(Icons.dns_outlined, size: 20, color: TurkTheme.muted),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        defaultTargetPlatform == TargetPlatform.iOS
                            ? 'iOS simülatörü host bilgisayara localhost ile erişir. Gerçek iPhone’da aynı Wi-Fi’daki bilgisayarın IP’sini girin; örn. http://192.168.1.20:8080.'
                            : 'Android emülatöründe 10.0.2.2 kullanılır. Fiziksel cihazda bilgisayarın Wi-Fi IP adresini girin.',
                        style: const TextStyle(color: TurkTheme.muted, fontSize: 11, height: 1.4),
                      ),
                      const SizedBox(height: 10),
                      Row(children: [
                        OutlinedButton.icon(
                          onPressed: _testing ? null : _testServer,
                          icon: _testing
                              ? const SizedBox(width: 15, height: 15, child: CircularProgressIndicator(strokeWidth: 2))
                              : const Icon(Icons.wifi_tethering, size: 17),
                          label: Text(_testing ? 'Test ediliyor…' : 'Bağlantıyı Test Et'),
                        ),
                        const SizedBox(width: 10),
                        TextButton(
                          onPressed: () async {
                            await _api.resetServerUrl();
                            final url = await _api.serverUrl;
                            if (mounted) setState(() { _server.text = url; _serverStatus = 'Varsayılan adres geri yüklendi'; });
                          },
                          child: const Text('Varsayılana dön'),
                        ),
                      ]),
                      if (_serverStatus != null) ...[
                        const SizedBox(height: 10),
                        Text(_serverStatus!, style: TextStyle(
                          fontSize: 12,
                          color: _serverStatus!.startsWith('Bağlantı başarılı') || _serverStatus!.startsWith('Varsayılan') ? TurkTheme.success : TurkTheme.danger,
                        )),
                      ],
                    ])),
                    const SizedBox(height: 24),
                    FilledButton.icon(
                      onPressed: _loading ? null : _signIn,
                      icon: _loading ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: TurkTheme.background)) : const Icon(Icons.login),
                      label: Text(_loading ? 'Roblox bağlanıyor…' : 'Roblox ile Bağlan'),
                    ),
                    const SizedBox(height: 16),
                    TurkTheme.notice('Roblox resmî API’leri üçüncü taraf uygulamalara tüm deneyimleri otomatik listeleme veya place dosyası indirme izni vermez. Yetkili Universe/Place kimlikleri ve Studio dışa aktarımı kullanılır.'),
                  ]),
                ),
              ),
            ),
          ),
        ),
      );
}
