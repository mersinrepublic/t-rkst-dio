import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});
  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  final _api = TurkApi();

  @override
  void initState() {
    super.initState();
    _boot();
  }

  Future<void> _boot() async {
    await Future<void>.delayed(const Duration(milliseconds: 650));
    if (!mounted) return;
    try {
      final token = await _api.token;
      if (token == null || token.isEmpty) {
        Navigator.pushReplacementNamed(context, '/login');
        return;
      }
      await _api.getMe();
      if (!mounted) return;
      Navigator.pushReplacementNamed(context, '/home');
    } on ApiException catch (e) {
      if (e.status == 401 || e.status == 403) {
        await _api.clearToken();
        if (mounted) Navigator.pushReplacementNamed(context, '/login');
      } else {
        // Keep the session token, but send the user to the configurable endpoint screen
        // instead of leaving the splash spinner stranded after a server/network timeout.
        if (mounted) Navigator.pushReplacementNamed(context, '/login');
      }
    } catch (_) {
      if (mounted) Navigator.pushReplacementNamed(context, '/login');
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TurkTheme.brandMark(size: 76),
            const SizedBox(height: 20),
            const Text('TÜRK STÜDİO', style: TextStyle(fontSize: 30, fontWeight: FontWeight.w900, letterSpacing: 2.2, color: TurkTheme.text)),
            const SizedBox(height: 8),
            const Text('Gerçek Roblox hesabı · Gerçek Place verisi', style: TextStyle(color: TurkTheme.muted, fontSize: 13)),
            const SizedBox(height: 28),
            const SizedBox(width: 28, height: 28, child: CircularProgressIndicator(strokeWidth: 2.5, color: TurkTheme.accent)),
          ]),
        ),
      );
}
