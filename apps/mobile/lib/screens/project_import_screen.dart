import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import '../core/api.dart';
import '../core/app.dart';
import '../core/theme.dart';

/// Imports a real user-exported .rbxlx place file into an authorized real Universe/Place.
class ProjectImportScreen extends StatefulWidget {
  const ProjectImportScreen({super.key});
  @override
  State<ProjectImportScreen> createState() => _ProjectImportScreenState();
}

class _ProjectImportScreenState extends State<ProjectImportScreen> {
  final _api = TurkApi();
  final _universe = TextEditingController();
  final _place = TextEditingController();
  Uint8List? _bytes;
  String? _filename;
  bool _busy = false;
  bool _initialized = false;
  Map<String, dynamic>? _result;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) return;
    _initialized = true;
    final args = ModalRoute.of(context)?.settings.arguments as Map? ?? {};
    _universe.text = args['universeId']?.toString() ?? '';
    _place.text = args['placeId']?.toString() ?? '';
  }

  Future<void> _pick() async {
    final res = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['rbxlx', 'rbxl'], withData: true);
    if (res == null || res.files.isEmpty) return;
    final file = res.files.first;
    if (file.bytes == null) { context.showError('Dosya baytları okunamadı'); return; }
    setState(() { _bytes = file.bytes; _filename = file.name; _result = null; });
  }

  Future<void> _import() async {
    if (!RegExp(r'^\d+$').hasMatch(_universe.text.trim()) || !RegExp(r'^\d+$').hasMatch(_place.text.trim())) {
      context.showError('Geçerli sayısal Universe ID ve Place ID girin');
      return;
    }
    if (_bytes == null) { context.showError('Önce Roblox Studio’dan dışa aktarılmış bir .rbxlx seçin'); return; }
    setState(() => _busy = true);
    try {
      final r = await _api.importPlaceFile(
        universeId: _universe.text.trim(),
        placeId: _place.text.trim(),
        bytes: _bytes!,
      );
      if (!mounted) return;
      setState(() => _result = r);
      final warnings = r['warnings'] as List? ?? [];
      if (warnings.isNotEmpty && await context.confirmAction('İçe aktarma uyarıları', '${warnings.join('\n')}\n\nDevam edilsin mi?')) {
        await _api.activateProject(r['projectId'].toString());
        if (mounted) Navigator.pushReplacementNamed(context, '/workspace', arguments: {'projectId': r['projectId'].toString()});
      } else if (warnings.isEmpty) {
        await _api.activateProject(r['projectId'].toString());
        if (mounted) Navigator.pushReplacementNamed(context, '/workspace', arguments: {'projectId': r['projectId'].toString()});
      }
    } catch (e) {
      if (mounted) context.showError(e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Gerçek Place İçe Aktar')),
        body: ListView(padding: const EdgeInsets.all(18), children: [
          TurkTheme.notice('Roblox, üçüncü taraflara mevcut place dosyalarını indirme izni vermez. Bu ekran yalnızca sizin Roblox Studio’dan (Yetkili Yayıncı / Studio erişimi ile) dışa aktardığınız gerçek .rbxlx dosyasını ayrıştırır ve düzenlenebilir veri modeline çevirir.'),
          const SizedBox(height: 16),
          TextField(controller: _universe, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Universe ID (gerçek)')),
          const SizedBox(height: 12),
          TextField(controller: _place, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Place ID (gerçek)')),
          const SizedBox(height: 16),
          OutlinedButton.icon(onPressed: _pick, icon: const Icon(Icons.folder_open_outlined), label: const Text('.rbxlx dosyası seç')),
          if (_filename != null) Padding(padding: const EdgeInsets.only(top: 10), child: Card(child: ListTile(
            leading: const Icon(Icons.description, color: TurkTheme.accent),
            title: Text(_filename!, style: const TextStyle(color: TurkTheme.text)),
            subtitle: Text('${_bytes!.length} bayt · ${_filename!.toLowerCase().endsWith('.rbxlx') ? 'Düzenlenebilir XML' : 'İkili .rbxl (salt geçiş, düzenlenemez)'}', style: const TextStyle(color: TurkTheme.muted, fontSize: 12)),
          ))),
          const SizedBox(height: 20),
          FilledButton.icon(onPressed: _busy ? null : _import,
            icon: _busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: TurkTheme.background)) : const Icon(Icons.upload),
            label: const Text('Ayrıştır ve Projeyi Aç')),
          if (_result != null) ...[
            TurkTheme.sectionTitle('Ayrıştırma sonucu'),
            Card(child: Padding(padding: const EdgeInsets.all(14), child: SelectableText('${_result}', style: const TextStyle(color: TurkTheme.text, fontSize: 12, fontFamily: 'monospace')))),
          ],
        ]),
      );
}
