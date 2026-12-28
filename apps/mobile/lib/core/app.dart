import 'package:flutter/material.dart';
import '../screens/splash_screen.dart';
import '../screens/login_screen.dart';
import '../screens/home_screen.dart';
import '../screens/experiences_screen.dart';
import '../screens/experience_detail_screen.dart';
import '../screens/places_screen.dart';
import '../screens/project_import_screen.dart';
import '../screens/workspace_screen.dart';
import '../screens/explorer_screen.dart';
import '../screens/properties_screen.dart';
import '../screens/luau_editor_screen.dart';
import '../screens/terrain_screen.dart';
import '../screens/lighting_screen.dart';
import '../screens/animation_ui_screen.dart';
import '../screens/publish_screen.dart';
import '../screens/versions_screen.dart';
import '../screens/toolbox_screen.dart';
import '../screens/settings_screen.dart';
import '../screens/studio_3d_screen.dart';
import '../screens/mcp_panel_screen.dart';
import '../screens/ai_assistant_screen.dart';
import 'api.dart';
import 'theme.dart';

/// Navigation state shared between editor screens (no fabricated project data).
class EditorState extends ChangeNotifier {
  String? projectId;
  String? universeId;
  String? placeId;
  String? activeReferent;
  Map<String, dynamic>? project;

  void selectProject(Map<String, dynamic> p) {
    projectId = p['id']?.toString();
    universeId = p['universeId']?.toString();
    placeId = p['placeId']?.toString();
    project = p;
    notifyListeners();
  }

  void selectNode(String? referent) {
    activeReferent = referent;
    notifyListeners();
  }
}

class TurkStudioApp extends StatelessWidget {
  const TurkStudioApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'TÜRK STÜDİO',
        debugShowCheckedModeBanner: false,
        theme: TurkTheme.dark,
        routes: {
          '/': (_) => const SplashScreen(),
          '/login': (_) => const LoginScreen(),
          '/home': (_) => const HomeScreen(),
          '/experiences': (_) => const ExperiencesScreen(),
          '/experience': (_) => const ExperienceDetailScreen(),
          '/places': (_) => const PlacesScreen(),
          '/import': (_) => const ProjectImportScreen(),
          '/workspace': (_) => const WorkspaceScreen(),
          '/explorer': (_) => const ExplorerScreen(),
          '/properties': (_) => const PropertiesScreen(),
          '/luau': (_) => const LuauEditorScreen(),
          '/terrain': (_) => const TerrainScreen(),
          '/lighting': (_) => const LightingScreen(),
          '/animation-ui': (_) => const AnimationUiScreen(),
          '/publish': (_) => const PublishScreen(),
          '/versions': (_) => const VersionsScreen(),
          '/toolbox': (_) => const ToolboxScreen(),
          '/settings': (_) => const SettingsScreen(),
          '/studio3d': (_) => const Studio3dScreen(),
          '/mcp': (_) => const McpPanelScreen(),
          '/ai': (_) => const AiAssistantScreen(),
        },
      );
}

/// Convenience extension for consistent error dialogs.
extension TurkContext on BuildContext {
  void showError(Object error) {
    final msg = error is ApiException ? '${error.code}: ${error.message}' : error.toString();
    showDialog<void>(
      context: this,
      builder: (d) => AlertDialog(
        backgroundColor: TurkTheme.surface,
        title: const Text('TÜRK STÜDİO', style: TextStyle(color: TurkTheme.accent)),
        content: Text(msg, style: const TextStyle(color: TurkTheme.text)),
        actions: [TextButton(onPressed: () => Navigator.pop(d), child: const Text('Tamam'))],
      ),
    );
  }

  Future<bool> confirmAction(String title, String body) async {
    return await showDialog<bool>(
      context: this,
      builder: (d) => AlertDialog(
        backgroundColor: TurkTheme.surface,
        title: Text(title, style: const TextStyle(color: TurkTheme.text)),
        content: Text(body, style: const TextStyle(color: TurkTheme.muted)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Vazgeç')),
          FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Onayla')),
        ],
      ),
    ) ?? false;
  }
}
