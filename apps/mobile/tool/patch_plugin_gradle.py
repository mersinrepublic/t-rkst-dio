#!/usr/bin/env python3
"""CI helper: raise hardcoded Android compileSdk of Flutter plugins to 36.

Flutter 3.50 ships AndroidX / flutter_plugin_android_lifecycle builds that
require compileSdk >= 36. Some older pub packages (e.g. file_picker 8.x,
flutter_secure_storage 9.x) still hardcode `compileSdk 34` in their Gradle
file, which makes :<plugin>:checkReleaseAarMetadata fail during the release
build. We only touch plugin copies inside the pub cache / .dart_tool, never
the app's own Gradle files, and only raise numeric values below the target.

Run after `flutter pub get`.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

TARGET_SDK = 36
SDK_PATTERN = re.compile(r"(compileSdk(?:Version)?)(\s*=\s*|\s+)(\d+)")


def package_roots(project: Path) -> list[tuple[str, Path]]:
    cfg = project / ".dart_tool" / "package_config.json"
    if not cfg.is_file():
        print(f"patch_plugin_gradle: {cfg} not found, nothing to patch")
        return []
    data = json.loads(cfg.read_text(encoding="utf-8"))
    out: list[tuple[str, Path]] = []
    for pkg in data.get("packages", []):
        name = pkg.get("name") or "?"
        root_uri = pkg.get("rootUri") or ""
        if root_uri.startswith("file:"):
            parsed = urlparse(root_uri)
            path_str = unquote(parsed.path)
            if re.match(r"^/[A-Za-z]:", path_str):
                path_str = path_str[1:]
            root = Path(path_str)
        else:
            root = (cfg.parent / root_uri).resolve()
        out.append((name, root))
    return out


def patch_file(path: Path) -> bool:
    original = path.read_text(encoding="utf-8")
    changed = False

    def repl(match: re.Match[str]) -> str:
        nonlocal changed
        value = int(match.group(3))
        if value < TARGET_SDK:
            changed = True
            return f"{match.group(1)}{match.group(2)}{TARGET_SDK}"
        return match.group(0)

    updated = SDK_PATTERN.sub(repl, original)
    if changed and updated != original:
        path.write_text(updated, encoding="utf-8", newline="\n")
        return True
    return False


def main() -> int:
    project = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
    patched: list[str] = []
    scanned = 0
    for name, root in package_roots(project):
        android_dir = root / "android"
        if not android_dir.is_dir():
            continue
        for gradle in (android_dir / "build.gradle", android_dir / "build.gradle.kts"):
            if not gradle.is_file():
                continue
            scanned += 1
            try:
                if patch_file(gradle):
                    patched.append(f"{name} ({gradle.name} -> compileSdk {TARGET_SDK})")
            except OSError as exc:
                print(f"patch_plugin_gradle: skipped {gradle}: {exc}")
    print(f"patch_plugin_gradle: scanned {scanned} plugin Gradle files")
    for item in patched:
        print(f"patch_plugin_gradle: patched {item}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
