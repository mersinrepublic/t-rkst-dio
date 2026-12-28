import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  final int status;
  final String code;
  final String message;
  final Object? details;
  ApiException(this.status, this.code, this.message, [this.details]);

  @override
  String toString() => message;
}

/// Real TÜRK STÜDİO HTTP client. Only OAuth Bearer sessions; no passwords or cookies.
/// The API server address is user-configurable and persisted locally so the app can
/// reach a LAN computer, emulator host, or deployed backend without rebuilding.
class TurkApi {
  static const _buildTimeApiUrl = String.fromEnvironment('TURK_STUDIO_API');
  static const _androidEmulatorUrl = 'http://10.0.2.2:8080';

  static String get _platformDefaultApiUrl {
    if (_buildTimeApiUrl.trim().isNotEmpty) return _buildTimeApiUrl.trim();
    switch (defaultTargetPlatform) {
      case TargetPlatform.iOS:
        // localhost resolves to the Mac host from the iOS Simulator.
        // Physical iPhones must use the computer's LAN IP (configured in the sign-in form).
        return 'http://localhost:8080';
      case TargetPlatform.android:
        return _androidEmulatorUrl;
      default:
        return 'http://localhost:8080';
    }
  }

  TurkApi({String? baseUrl, FlutterSecureStorage? storage})
      : defaultBaseUrl = baseUrl ?? _platformDefaultApiUrl,
        _storage = storage ?? const FlutterSecureStorage(
          aOptions: AndroidOptions(encryptedSharedPreferences: true),
          iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
        );

  final String defaultBaseUrl;
  final FlutterSecureStorage _storage;
  static const _tokenKey = 'turk_studio_session_token';
  static const _serverUrlKey = 'turk_studio_api_base';
  static const _requestTimeout = Duration(seconds: 15);
  static const _uploadTimeout = Duration(seconds: 120);

  /// Persisted server base URL (falls back to the compile-time dart-define default).
  Future<String> get serverUrl async {
    final saved = await _storage.read(key: _serverUrlKey);
    final cleanSaved = saved?.trim().replaceAll(RegExp(r'/+$'), '');
    // Older builds saved the Android-emulator-only URL after an iOS sign-in attempt.
    // Migrate that stale value automatically so the iOS Simulator gets its host URL.
    if (defaultTargetPlatform == TargetPlatform.iOS && cleanSaved == _androidEmulatorUrl) {
      await _storage.write(key: _serverUrlKey, value: defaultBaseUrl);
      return defaultBaseUrl.replaceAll(RegExp(r'/+$'), '');
    }
    if (cleanSaved != null && cleanSaved.isNotEmpty) return cleanSaved;
    return defaultBaseUrl.replaceAll(RegExp(r'/+$'), '');
  }

  Future<void> setServerUrl(String input) async {
    final clean = input.trim().replaceAll(RegExp(r'/+$'), '');
    final uri = Uri.tryParse(clean);
    if (uri == null || (uri.scheme != 'http' && uri.scheme != 'https') || uri.host.isEmpty) {
      throw ApiException(0, 'INVALID_URL', 'Geçerli bir sunucu adresi girin (örn. http://192.168.1.20:8080).');
    }
    await _storage.write(key: _serverUrlKey, value: clean);
  }

  Future<void> resetServerUrl() => _storage.delete(key: _serverUrlKey);

  /// Offical /health probe. Returns null on success, or a short Turkish error message.
  Future<String?> testConnection([String? candidate]) async {
    final base = candidate != null && candidate.trim().isNotEmpty
        ? candidate.trim().replaceAll(RegExp(r'/+$'), '')
        : await serverUrl;
    try {
      final res = await http.get(Uri.parse('$base/health')).timeout(const Duration(seconds: 6));
      if (res.statusCode == 200) return null;
      return 'Sunucu yanıt verdi ancak durum kodu ${res.statusCode}.';
    } on TimeoutException {
      return 'Sunucu 6 saniye içinde yanıt vermedi. Adresi ve güvenlik duvarını kontrol edin.';
    } on SocketException {
      return 'Sunucuya ulaşılamadı. Adresi, ağı ve sunucunun çalışıp çalışmadığını kontrol edin.';
    } on http.ClientException catch (e) {
      return 'Bağlantı hatası: ${e.message}';
    } catch (e) {
      return 'Bağlantı testi başarısız: ${friendlyError(e)}';
    }
  }

  Uri _uri(String base, String path, [Map<String, String>? query]) =>
      Uri.parse('$base$path').replace(queryParameters: query);

  Future<String?> get token => _storage.read(key: _tokenKey);
  Future<void> setToken(String value) => _storage.write(key: _tokenKey, value: value);
  Future<void> clearToken() => _storage.delete(key: _tokenKey);

  Map<String, String> _headers(String? token) => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
      };

  static String friendlyError(Object error) {
    if (error is ApiException) return error.message;
    if (error is TimeoutException) {
      if (defaultTargetPlatform == TargetPlatform.iOS) {
        return 'iOS API bağlantısı zaman aşımına uğradı. Simülatörde localhost:8080; gerçek iPhone’da aynı Wi-Fi’daki bilgisayarın IP adresini (örn. http://192.168.1.20:8080) kullanın. API sunucusu açık ve 8080/TCP güvenlik duvarında izinli olmalı.';
      }
      return 'Sunucu zaman aşımına uğradı. Sunucu adresini kontrol edin veya tekrar deneyin.';
    }
    if (error is SocketException) {
      if (defaultTargetPlatform == TargetPlatform.iOS) {
        return 'iOS API sunucusuna ulaşılamadı. iOS simülatöründe localhost:8080 kullanılır; gerçek iPhone’da aynı Wi-Fi’daki bilgisayarın IP adresini girin (örn. http://192.168.1.20:8080) ve Windows güvenlik duvarında 8080/TCP’ye izin verin.';
      }
      return 'Sunucuya bağlanılamadı ($error). Sunucu adresini ve ağ bağlantısını kontrol edin.';
    }
    if (error is http.ClientException) {
      return 'Ağ hatası: ${error.message}. Sunucu adresini kontrol edin.';
    }
    final text = error.toString();
    if (text.contains('SocketException') || text.contains('XMLHttpRequest error')) {
      return 'Sunucuya ulaşılamadı. Sunucu adresini ve ağ bağlantısını kontrol edin.';
    }
    return text;
  }

  Future<dynamic> _request(String method, String path, {Map<String, String>? query, Object? body, String? token, Duration? timeout}) async {
    final t = token ?? await this.token;
    final base = await serverUrl;
    Future<http.Response> send() async {
      final req = http.Request(method, _uri(base, path, query))..headers.addAll(_headers(t));
      if (body != null) req.body = jsonEncode(body);
      final streamed = await req.send();
      return http.Response.fromStream(streamed);
    }
    final http.Response res;
    try {
      res = await send().timeout(timeout ?? _requestTimeout);
    } on TimeoutException {
      throw ApiException(0, 'TIMEOUT', friendlyError(TimeoutException('$method $path')));
    } on SocketException catch (e) {
      throw ApiException(0, 'NETWORK_ERROR', friendlyError(e));
    } on http.ClientException catch (e) {
      throw ApiException(0, 'NETWORK_ERROR', friendlyError(e));
    }
    dynamic decoded;
    try { decoded = res.body.isEmpty ? null : jsonDecode(res.body); } catch (_) { decoded = res.body; }
    if (res.statusCode >= 400) {
      final err = decoded is Map ? decoded['error'] : null;
      throw ApiException(
        res.statusCode,
        err is Map ? (err['code'] ?? 'HTTP_${res.statusCode}').toString() : 'HTTP_${res.statusCode}',
        err is Map ? (err['message'] ?? res.body).toString() : res.body,
        err is Map ? err['details'] : null,
      );
    }
    return decoded;
  }

  Future<Map<String, dynamic>> getJson(String path, [Map<String, String>? query]) async =>
      Map<String, dynamic>.from(await _request('GET', path, query: query) as Map);

  Future<Map<String, dynamic>> postJson(String path, [Object? body]) async =>
      Map<String, dynamic>.from(await _request('POST', path, body: body ?? {}) as Map);
  Future<dynamic> putJson(String path, Object body) => _request('PUT', path, body: body);

  Future<Map<String, dynamic>> getOAuthConfig() => getJson('/api/auth/config');
  Future<Map<String, dynamic>> startOAuth({String? existingToken}) =>
      getJson('/api/auth/start', existingToken == null ? null : {'sessionToken': existingToken});
  Future<Map<String, dynamic>> getMe() => getJson('/api/me');
  Future<void> disconnect() async { await postJson('/api/auth/disconnect'); await clearToken(); }
  Future<void> setApiKey(String key) async => putJson('/api/settings/api-key', {'apiKey': key});

  Future<Map<String, dynamic>> listUniverses() => getJson('/api/universes');
  Future<Map<String, dynamic>> linkUniverse(String universeId) =>
      postJson('/api/universes/link', {'universeId': universeId});
  Future<Map<String, dynamic>> listPlaces(String universeId) => getJson('/api/universes/$universeId/places');

  Future<Map<String, dynamic>> importPlaceFile({
    required String universeId,
    required String placeId,
    required Uint8List bytes,
    String? filename,
  }) async {
    final t = await token;
    final base = await serverUrl;
    final http.Response res;
    try {
      res = await http.post(
        _uri(base, '/api/projects/import', {'universeId': universeId, 'placeId': placeId}),
        headers: {
          'Authorization': 'Bearer ${t ?? ''}',
          'Content-Type': 'application/octet-stream',
          if (filename != null && filename.isNotEmpty) 'X-Filename': filename,
        },
        body: bytes,
      ).timeout(_uploadTimeout);
    } on TimeoutException {
      throw ApiException(0, 'TIMEOUT', 'Dosya yüklemesi zaman aşımına uğradı. Sunucuya bağlantıyı kontrol edin.');
    } on SocketException catch (e) {
      throw ApiException(0, 'NETWORK_ERROR', friendlyError(e));
    } on http.ClientException catch (e) {
      throw ApiException(0, 'NETWORK_ERROR', friendlyError(e));
    }
    dynamic decoded;
    try { decoded = res.body.isEmpty ? {} : jsonDecode(res.body); } catch (_) { decoded = {'raw': res.body}; }
    if (res.statusCode >= 400) {
      final err = decoded is Map ? decoded['error'] : null;
      throw ApiException(res.statusCode, '${err?['code'] ?? res.statusCode}', '${err?['message'] ?? res.body}');
    }
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<Map<String, dynamic>> listProjects() => getJson('/api/projects');
  Future<void> activateProject(String id) async => postJson('/api/projects/$id/activate');
  Future<Map<String, dynamic>> getProject(String id) => getJson('/api/projects/$id');
  Future<Map<String, dynamic>> applyOperation(String projectId, Map<String, dynamic> operation) =>
      postJson('/api/projects/$projectId/operations', {'operation': operation});
  Future<Map<String, dynamic>> publish(String projectId, {required bool published, required bool confirm, String? expectedVersion}) =>
      postJson('/api/projects/$projectId/publish', {
        'published': published,
        'confirm': confirm,
        if (expectedVersion != null) 'expectedVersion': expectedVersion,
      });
  Future<Uint8List> exportProject(String id) async {
    final t = await token;
    final base = await serverUrl;
    late final http.Response res;
    try {
      res = await http.get(_uri(base, '/api/projects/$id/export'), headers: {'Authorization': 'Bearer ${t ?? ''}'}).timeout(_requestTimeout);
    } on TimeoutException {
      throw ApiException(0, 'TIMEOUT', friendlyError(TimeoutException('export')));
    } on SocketException catch (e) {
      throw ApiException(0, 'NETWORK_ERROR', friendlyError(e));
    }
    if (res.statusCode >= 400) throw ApiException(res.statusCode, 'EXPORT_FAILED', res.body);
    return res.bodyBytes;
  }

  Future<Map<String, dynamic>> mcpTools() => getJson('/api/mcp/tools');
  Future<Map<String, dynamic>> mcpCall(String name, [Map<String, dynamic> args = const {}]) async {
    final res = await postJson('/api/mcp/call', {'name': name, 'arguments': args});
    return Map<String, dynamic>.from(res as Map);
  }
}
