import 'dart:convert';
import 'dart:typed_data';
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
class TurkApi {
  TurkApi({String? baseUrl, FlutterSecureStorage? storage})
      : baseUrl = baseUrl ?? const String.fromEnvironment('TURK_STUDIO_API', defaultValue: 'http://10.0.2.2:8080'),
        _storage = storage ?? const FlutterSecureStorage(
          aOptions: AndroidOptions(encryptedSharedPreferences: true),
          iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
        );

  final String baseUrl;
  final FlutterSecureStorage _storage;
  static const _tokenKey = 'turk_studio_session_token';

  Uri _uri(String path, [Map<String, String>? query]) => Uri.parse('$baseUrl$path').replace(queryParameters: query);

  Future<String?> get token => _storage.read(key: _tokenKey);
  Future<void> setToken(String value) => _storage.write(key: _tokenKey, value: value);
  Future<void> clearToken() => _storage.delete(key: _tokenKey);

  Map<String, String> _headers(String? token) => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
      };

  Future<dynamic> _request(String method, String path, {Map<String, String>? query, Object? body, String? token}) async {
    final t = token ?? await this.token;
    Future<http.Response> send() async {
      final req = http.Request(method, _uri(path, query))..headers.addAll(_headers(t));
      if (body != null) req.body = jsonEncode(body);
      final streamed = await req.send();
      return http.Response.fromStream(streamed);
    }
    final res = await send().timeout(const Duration(seconds: 45));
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
  }) async {
    final t = await token;
    final res = await http.post(
      _uri('/api/projects/import', {'universeId': universeId, 'placeId': placeId}),
      headers: {
        'Authorization': 'Bearer ${t ?? ''}',
        'Content-Type': 'application/octet-stream',
      },
      body: bytes,
    ).timeout(const Duration(seconds: 120));
    final decoded = res.body.isEmpty ? {} : jsonDecode(res.body);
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
    final res = await http.get(_uri('/api/projects/$id/export'), headers: {'Authorization': 'Bearer ${t ?? ''}'});
    if (res.statusCode >= 400) throw ApiException(res.statusCode, 'EXPORT_FAILED', res.body);
    return res.bodyBytes;
  }

  Future<Map<String, dynamic>> mcpTools() => getJson('/api/mcp/tools');
  Future<Map<String, dynamic>> mcpCall(String name, [Map<String, dynamic> args = const {}]) async {
    final res = await postJson('/api/mcp/call', {'name': name, 'arguments': args});
    return Map<String, dynamic>.from(res as Map);
  }
}
