#!/usr/bin/env python3
"""Patch freshly generated Android/iOS Flutter platform folders for TÜRK STÜDİO.

- Android: adds the `turkstudio://oauth` deep-link intent filter to MainActivity.
- iOS: registers the `turkstudio` URL scheme in Info.plist so OAuth can return to the app.

Usage (from apps/mobile, after `flutter create` produced android/ and ios/):
    python3 tool/patch_platforms.py
"""
from __future__ import annotations

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEME = "turkstudio"
HOST = "oauth"

INTENT_FILTER = f"""        <intent-filter>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.DEFAULT" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="{SCHEME}" android:host="{HOST}" />
        </intent-filter>
"""

URL_TYPES = f"""\t<key>CFBundleURLTypes</key>
\t<array>
\t\t<dict>
\t\t\t<key>CFBundleTypeRole</key>
\t\t\t<string>Editor</string>
\t\t\t<key>CFBundleURLName</key>
\t\t\t<string>com.turkstudio.oauth</string>
\t\t\t<key>CFBundleURLSchemes</key>
\t\t\t<array>
\t\t\t\t<string>{SCHEME}</string>
\t\t\t</array>
\t\t</dict>
\t</array>
"""


def patch_android() -> None:
    manifest = ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    if not manifest.exists():
        print(f"skip: {manifest} not found")
        return
    text = manifest.read_text(encoding="utf-8")
    if f'android:scheme="{SCHEME}"' in text:
        print("android: already patched")
        return
    marker = "            </intent-filter>\n"
    # Insert right after the first intent-filter (Flutter's MAIN/LAUNCHER filter) inside the activity.
    idx = text.find("<activity")
    if idx == -1:
        print("android: <activity> not found, skipping")
        return
    end = text.find("</activity>", idx)
    if end == -1:
        print("android: </activity> not found, skipping")
        return
    text = text[:end] + INTENT_FILTER + "    " + text[end:]
    manifest.write_text(text, encoding="utf-8")
    print(f"android: patched {manifest}")


def patch_ios() -> None:
    plist = ROOT / "ios" / "Runner" / "Info.plist"
    if not plist.exists():
        print(f"skip: {plist} not found")
        return
    text = plist.read_text(encoding="utf-8")
    if "CFBundleURLTypes" in text:
        print("ios: already patched")
        return
    marker = "</dict>\n</plist>"
    if marker not in text:
        print("ios: unexpected Info.plist layout, skipping")
        return
    text = text.replace(marker, URL_TYPES + marker, 1)
    plist.write_text(text, encoding="utf-8")
    print(f"ios: patched {plist}")


if __name__ == "__main__":
    patch_android()
    patch_ios()
    sys.exit(0)
