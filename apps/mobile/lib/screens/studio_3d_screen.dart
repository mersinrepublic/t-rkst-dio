import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/theme.dart';

/// Real 3D preview of the imported .rbxlx place.
/// Geometry comes from the MCP tool `explorer.get_viewport`, which reads every real
/// BasePart in Workspace (position, size, rotation matrix, colour, transparency, shape).
/// Rendering happens entirely on-device with a small perspective painter — no fake scene.
class Studio3dScreen extends StatefulWidget {
  const Studio3dScreen({super.key});
  @override
  State<Studio3dScreen> createState() => _Studio3dScreenState();
}

class _Vec3 {
  const _Vec3(this.x, this.y, this.z);
  final double x, y, z;
  _Vec3 operator +(_Vec3 o) => _Vec3(x + o.x, y + o.y, z + o.z);
  _Vec3 operator -(_Vec3 o) => _Vec3(x - o.x, y - o.y, z - o.z);
  _Vec3 operator *(double s) => _Vec3(x * s, y * s, z * s);
  double dot(_Vec3 o) => x * o.x + y * o.y + z * o.z;
  _Vec3 cross(_Vec3 o) => _Vec3(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x);
  double get length => math.sqrt(x * x + y * y + z * z);
  _Vec3 normalized() {
    final l = length;
    return l < 1e-9 ? const _Vec3(0, 0, 0) : _Vec3(x / l, y / l, z / l);
  }
}

class _ViewPart {
  _ViewPart({
    required this.referent,
    required this.name,
    required this.className,
    required this.pos,
    required this.size,
    required this.rot,
    required this.rgb,
    required this.transparency,
    required this.material,
    required this.shape,
  });
  final String referent, name, className, material, shape;
  final _Vec3 pos, size;
  final List<double> rot;
  final int rgb;
  final double transparency;
}

double _num(dynamic v, [double fallback = 0]) {
  if (v is num) return v.toDouble();
  if (v is String) return double.tryParse(v) ?? fallback;
  return fallback;
}

_ViewPart? _parsePart(dynamic raw) {
  if (raw is! Map) return null;
  final pos = raw['position'];
  final size = raw['size'];
  if (pos is! Map || size is! Map) return null;
  final rot = <double>[1, 0, 0, 0, 1, 0, 0, 0, 1];
  final rotRaw = raw['rotationMatrix'];
  if (rotRaw is List) {
    for (var i = 0; i < 9 && i < rotRaw.length; i++) {
      rot[i] = _num(rotRaw[i], i % 4 == 0 ? 1 : 0);
    }
  }
  final hex = (raw['color']?.toString() ?? '#a3a2a5').replaceFirst('#', '');
  final rgb = int.tryParse(hex.length >= 6 ? hex.substring(0, 6) : hex, radix: 16) ?? 0xa3a2a5;
  return _ViewPart(
    referent: raw['referent']?.toString() ?? '',
    name: raw['name']?.toString() ?? '',
    className: raw['className']?.toString() ?? 'Part',
    pos: _Vec3(_num(pos['x']), _num(pos['y']), _num(pos['z'])),
    size: _Vec3(math.max(_num(size['x'], 4), 0.05), math.max(_num(size['y'], 1), 0.05), math.max(_num(size['z'], 2), 0.05)),
    rot: rot,
    rgb: rgb,
    transparency: _num(raw['transparency']).clamp(0.0, 1.0).toDouble(),
    material: raw['material']?.toString() ?? 'Plastic',
    shape: raw['shape']?.toString() ?? 'Block',
  );
}

List<_Vec3> _worldCorners(_ViewPart p) {
  final hx = p.size.x / 2, hy = p.size.y / 2, hz = p.size.z / 2;
  const signs = [
    [-1.0, -1.0, -1.0], [1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [1.0, 1.0, -1.0],
    [-1.0, -1.0, 1.0], [1.0, -1.0, 1.0], [-1.0, 1.0, 1.0], [1.0, 1.0, 1.0],
  ];
  final m = p.rot;
  return signs.map((s) {
    final lx = s[0] * hx, ly = s[1] * hy, lz = s[2] * hz;
    return _Vec3(
      m[0] * lx + m[1] * ly + m[2] * lz + p.pos.x,
      m[3] * lx + m[4] * ly + m[5] * lz + p.pos.y,
      m[6] * lx + m[7] * ly + m[8] * lz + p.pos.z,
    );
  }).toList();
}

class _FaceDraw {
  _FaceDraw(this.path, this.color, this.depth);
  final Path path;
  final Color color;
  final double depth;
}

class _ScenePainter extends CustomPainter {
  _ScenePainter({required this.parts, required this.yaw, required this.pitch, required this.zoom, required this.wireframe});

  final List<_ViewPart> parts;
  final double yaw, pitch, zoom;
  final bool wireframe;

  static const _faces = [
    [0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4],
    [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6],
  ];
  static const _edges = [
    [0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
    [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7],
  ];

  @override
  void paint(Canvas canvas, Size size) {
    final bg = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Color(0xFF141B26), Color(0xFF090C11)],
      ).createShader(Offset.zero & size);
    canvas.drawRect(Offset.zero & size, bg);
    if (parts.isEmpty || size.width <= 0 || size.height <= 0) return;

    // World-space corners and scene bounds (true geometry).
    final corners = <List<_Vec3>>[];
    var minX = double.infinity, minY = double.infinity, minZ = double.infinity;
    var maxX = -double.infinity, maxY = -double.infinity, maxZ = -double.infinity;
    for (final p in parts) {
      final c = _worldCorners(p);
      corners.add(c);
      for (final v in c) {
        if (v.x < minX) minX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.z < minZ) minZ = v.z;
        if (v.x > maxX) maxX = v.x;
        if (v.y > maxY) maxY = v.y;
        if (v.z > maxZ) maxZ = v.z;
      }
    }
    final target = _Vec3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    final radius = math.max(_Vec3(maxX - minX, maxY - minY, maxZ - minZ).length / 2, 6.0);

    final dist = (radius * 2.3) / zoom.clamp(0.15, 10.0);
    final cp = math.cos(pitch), sp = math.sin(pitch), cyw = math.cos(yaw), syw = math.sin(yaw);
    final cam = _Vec3(target.x + dist * cp * syw, target.y + dist * sp, target.z + dist * cp * cyw);
    final forward = (target - cam).normalized();
    var right = forward.cross(const _Vec3(0, 1, 0)).normalized();
    if (right.length < 1e-6) right = const _Vec3(1, 0, 0);
    final up = right.cross(forward).normalized();
    final focal = (size.height / 2) / math.tan(30 * math.pi / 180);
    final ox = size.width / 2, oy = size.height / 2;

    Offset? project(_Vec3 p) {
      final rel = p - cam;
      final z = rel.dot(forward);
      if (z <= 0.08) return null;
      return Offset(ox + rel.dot(right) * focal / z, oy - rel.dot(up) * focal / z);
    }

    final light = const _Vec3(0.42, 0.84, 0.34).normalized();
    final faces = <_FaceDraw>[];
    final wire = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.1
      ..color = TurkTheme.accent.withAlpha(150);

    for (var pi = 0; pi < parts.length; pi++) {
      final part = parts[pi];
      final c = corners[pi];
      if (wireframe) {
        for (final e in _edges) {
          final a = project(c[e[0]]), b = project(c[e[1]]);
          if (a != null && b != null) canvas.drawLine(a, b, wire);
        }
        continue;
      }
      final baseR = (part.rgb >> 16) & 0xff;
      final baseG = (part.rgb >> 8) & 0xff;
      final baseB = part.rgb & 0xff;
      final opacity = (1.0 - part.transparency).clamp(0.08, 1.0);
      for (final f in _faces) {
        final a = c[f[0]], b = c[f[1]], d = c[f[2]], e = c[f[3]];
        final normal = (b - a).cross(d - a).normalized();
        final center = (a + b + d + e) * 0.25;
        if (normal.dot(cam - center) <= 0) continue; // back-face culling
        final pa = project(a), pb = project(b), pd = project(d), pe = project(e);
        if (pa == null || pb == null || pd == null || pe == null) continue;
        final shade = 0.52 + 0.48 * math.max(0.0, normal.dot(light));
        final color = Color.fromARGB(
          (opacity * 255).round().clamp(0, 255).toInt(),
          (baseR * shade).round().clamp(0, 255).toInt(),
          (baseG * shade).round().clamp(0, 255).toInt(),
          (baseB * shade).round().clamp(0, 255).toInt(),
        );
        final path = Path()
          ..moveTo(pa.dx, pa.dy)
          ..lineTo(pb.dx, pb.dy)
          ..lineTo(pd.dx, pd.dy)
          ..lineTo(pe.dx, pe.dy)
          ..close();
        final depth = ((a - cam).dot(forward) + (b - cam).dot(forward) + (d - cam).dot(forward) + (e - cam).dot(forward)) / 4;
        faces.add(_FaceDraw(path, color, depth));
      }
    }

    faces.sort((x, y) => y.depth.compareTo(x.depth)); // painter's algorithm: far first
    final fill = Paint()..style = PaintingStyle.fill;
    final edge = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.6
      ..color = const Color(0x33000000);
    for (final face in faces) {
      fill.color = face.color;
      canvas.drawPath(face.path, fill);
      canvas.drawPath(face.path, edge);
    }
  }

  @override
  bool shouldRepaint(covariant _ScenePainter old) =>
      old.parts != parts || old.yaw != yaw || old.pitch != pitch || old.zoom != zoom || old.wireframe != wireframe;
}

class _Studio3dScreenState extends State<Studio3dScreen> {
  final _api = TurkApi();
  String _projectId = '';
  bool _initialized = false;
  bool _loading = true;
  bool _wireframe = false;
  List<_ViewPart> _parts = [];
  int _total = 0;
  bool _truncated = false;
  String? _loadError;

  double _yaw = -0.75;
  double _pitch = 0.48;
  double _zoom = 1.0;
  double _zoomStart = 1.0;
  Offset? _lastFocal;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    _projectId = (ModalRoute.of(context)?.settings.arguments as Map? ?? {})['projectId']?.toString() ?? '';
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _loadError = null; });
    try {
      final r = await _api.mcpCall('explorer.get_viewport', {'_activeProjectId': _projectId, 'limit': 1200});
      if (r['isError'] == true) {
        throw r['structuredContent']?['error']?['message']?.toString() ?? '3D sahne okunamadı';
      }
      final sc = r['structuredContent'];
      final rawParts = sc is Map ? (sc['parts'] as List? ?? []) : const [];
      final parsed = <_ViewPart>[];
      for (final raw in rawParts) {
        final p = _parsePart(raw);
        if (p != null) parsed.add(p);
      }
      if (!mounted) return;
      setState(() {
        _parts = parsed;
        _total = sc is Map ? (_num(sc['total'], parsed.length.toDouble())).toInt() : parsed.length;
        _truncated = sc is Map && sc['truncated'] == true;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() { _loading = false; _loadError = e is ApiException ? '${e.code}: ${e.message}' : e.toString(); });
    }
  }

  void _zoomBy(double factor) => setState(() => _zoom = (_zoom * factor).clamp(0.2, 8.0).toDouble());

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('3D Stüdyo · Gerçek Place'),
          actions: [
            IconButton(
              tooltip: _wireframe ? 'Gölgeli görünüm' : 'Tel kafes görünüm',
              icon: Icon(_wireframe ? Icons.view_in_ar : Icons.grid_on),
              onPressed: () => setState(() => _wireframe = !_wireframe),
            ),
            IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
          ],
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator(color: TurkTheme.accent))
            : _loadError != null
                ? ListView(padding: const EdgeInsets.all(16), children: [
                    TurkTheme.notice(_loadError!, color: TurkTheme.danger, icon: Icons.error_outline),
                    const SizedBox(height: 12),
                    TurkTheme.notice('3D önizleme yalnızca düzenlenebilir .rbxlx projelerinde çalışır. İkili .rbxl dosyaları salt geçiş modundadır.'),
                  ])
                : _parts.isEmpty
                    ? ListView(padding: const EdgeInsets.all(16), children: [
                        TurkTheme.notice('Bu gerçek Workspace içinde çizilebilir BasePart bulunamadı (Part, MeshPart, WedgePart, SpawnLocation…). Explorer ekranından Part ekleyip tekrar deneyin.'),
                      ])
                    : Column(children: [
                        Expanded(
                          child: GestureDetector(
                            behavior: HitTestBehavior.opaque,
                            onScaleStart: (d) {
                              _lastFocal = d.focalPoint;
                              _zoomStart = _zoom;
                            },
                            onScaleUpdate: (d) {
                              setState(() {
                                if (d.pointerCount <= 1 && _lastFocal != null) {
                                  final delta = d.focalPoint - _lastFocal!;
                                  _yaw -= delta.dx * 0.009;
                                  _pitch = (_pitch + delta.dy * 0.009).clamp(-1.45, 1.45).toDouble();
                                }
                                if (d.pointerCount > 1) {
                                  _zoom = (_zoomStart * d.scale).clamp(0.2, 8.0).toDouble();
                                }
                                _lastFocal = d.focalPoint;
                              });
                            },
                            onScaleEnd: (_) => _lastFocal = null,
                            child: Stack(children: [
                              Positioned.fill(
                                child: CustomPaint(
                                  painter: _ScenePainter(parts: _parts, yaw: _yaw, pitch: _pitch, zoom: _zoom, wireframe: _wireframe),
                                ),
                              ),
                              Positioned(
                                left: 12,
                                top: 12,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: TurkTheme.surface.withAlpha(215),
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(color: TurkTheme.border),
                                  ),
                                  child: Text(
                                    '${_parts.length}${_truncated ? '/$_total' : ''} gerçek BasePart · sürükle: döndür · iki parmak: yakınlaştır',
                                    style: const TextStyle(color: TurkTheme.text, fontSize: 11),
                                  ),
                                ),
                              ),
                              Positioned(
                                right: 12,
                                bottom: 12,
                                child: Column(mainAxisSize: MainAxisSize.min, children: [
                                  _RoundButton(icon: Icons.add, onTap: () => _zoomBy(1.25), tooltip: 'Yakınlaştır'),
                                  const SizedBox(height: 8),
                                  _RoundButton(icon: Icons.remove, onTap: () => _zoomBy(0.8), tooltip: 'Uzaklaştır'),
                                  const SizedBox(height: 8),
                                  _RoundButton(
                                    icon: Icons.center_focus_strong,
                                    tooltip: 'Görünümü sıfırla',
                                    onTap: () => setState(() { _yaw = -0.75; _pitch = 0.48; _zoom = 1.0; }),
                                  ),
                                ]),
                              ),
                            ]),
                          ),
                        ),
                        Container(
                          width: double.infinity,
                          color: TurkTheme.surface,
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          child: Text(
                            'Kaynak: explorer.get_viewport → gerçek .rbxlx Workspace BasePart konum, boyut, CFrame rotasyonu, renk ve saydamlık verisi. '
                            '${_truncated ? 'İlk ${_parts.length}/$_total parça gösteriliyor. ' : ''}'
                            'Yalnızca kutu (Part) geometrisi çizilir; MeshPart özel ağı ve Terrain voksel verisi bu önizlemede yoktur.',
                            style: const TextStyle(color: TurkTheme.muted, fontSize: 11, height: 1.4),
                          ),
                        ),
                      ]),
      );
}

class _RoundButton extends StatelessWidget {
  const _RoundButton({required this.icon, required this.onTap, required this.tooltip});
  final IconData icon;
  final VoidCallback onTap;
  final String tooltip;
  @override
  Widget build(BuildContext context) => Material(
        color: TurkTheme.surface.withAlpha(230),
        shape: const CircleBorder(side: BorderSide(color: TurkTheme.border)),
        child: IconButton(tooltip: tooltip, icon: Icon(icon, color: TurkTheme.accent, size: 20), onPressed: onTap),
      );
}
