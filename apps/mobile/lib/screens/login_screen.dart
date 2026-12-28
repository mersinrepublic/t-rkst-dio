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
  bool _loading = false;

  Future<void> _signIn() async {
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
      if (mounted) context.showError(e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  TurkTheme.brandMark(size: 72),
                  const SizedBox(height: 22),
                  const Text('TÜRK STÜDİO', style: TextStyle(fontSize: 34, fontWeight: FontWeight.w900, letterSpacing: 2, color: TurkTheme.text)),
                  const SizedBox(height: 6),
                  const Text('Roblox hesabını bağla, gerçek deneyimlerini düzenle, Open Cloud ile yayınla.',
                      style: TextStyle(color: TurkTheme.muted, fontSize: 14, height: 1.5)),
                  const SizedBox(height: 28),
                  Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(children: const [
                    ListTile(leading: Icon(Icons.verified_user_outlined, color: TurkTheme.accent), title: Text('Resmî OAuth 2.0 + PKCE', style: TextStyle(color: TurkTheme.text)), subtitle: Text('Şifre veya çerez istenmez', style: TextStyle(color: TurkTheme.muted))),
                    ListTile(leading: Icon(Icons.folder_open_outlined, color: TurkTheme.accent), title: Text('Gerçek .rbxlx place dosyası', style: TextStyle(color: TurkTheme.text)), subtitle: Text('Studio dışa aktarımı ile düzenlenebilir veri modeli', style: TextStyle(color: TurkTheme.muted))),
                    ListTile(leading: Icon(Icons.cloud_upload_outlined, color: TurkTheme.accent), title: Text('Onaylı Open Cloud yayını', style: TextStyle(color: TurkTheme.text)), subtitle: Text('Yeni sürüm numarası doğrulanır', style: TextStyle(color: TurkTheme.muted))),
                  ]))),
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: _loading ? null : _signIn,
                    icon: _loading ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: TurkTheme.background)) : const Icon(Icons.login),
                    label: Text(_loading ? 'Roblox bağlanıyor…' : 'Roblox ile Bağlan'),
                  ),
                  const SizedBox(height: 14),
                  TurkTheme.notice('Roblox resmî API’leri üçüncü taraf uygulamalara tüm deneyimleri otomatik listeleme veya place dosyası indirme izni vermez. Yetkili Universe/Place kimlikleri ve Studio .rbxlx dışa aktarımı kullanılır.'),
                ]),
              ),
            ),
          ),
        ),
      );
}
