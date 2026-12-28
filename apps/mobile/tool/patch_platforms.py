#!/usr/bin/env python3
"""Patch freshly generated Android/iOS Flutter platform folders for TÜRK STÜDİO.

- Android: adds the `turkstudio://oauth` deep-link intent filter and allows
  cleartext HTTP to user-configured local/LAN API servers.
- iOS: registers the `turkstudio` URL scheme and an ATS local-network exception
  so the app can reach a user-configured API server.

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

ATS = """\t<key>NSAppTransportSecurity</key>
\t<dict>
\t\t<key>NSAllowsArbitraryLoads</key>
\t\t<true/>
\t</dict>
"""

LOCAL_NETWORK = """\t<key>NSLocalNetworkUsageDescription</key>
\t<string>Connect to the TÜRK STÜDİO API server on your local Wi-Fi network.</string>
"""


def patch_android() -> None:
    manifest = ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    if not manifest.exists():
        print(f"skip: {manifest} not found")
        return
    text = manifest.read_text(encoding="utf-8")
    changed = False
    if f'android:scheme="{SCHEME}"' not in text:
        idx = text.find("<activity")
        end = text.find("</activity>", idx) if idx != -1 else -1
        if idx != -1 and end != -1:
            text = text[:end] + INTENT_FILTER + "    " + text[end:]
            changed = True
        else:
            print("android: <activity> not found, skipping intent-filter")
    if "android:usesCleartextTraffic" not in text:
        idx = text.find("<application")
        if idx != -1:
            tag_end = text.find(">", idx)
            if tag_end != -1:
                tag = text[idx:tag_end]
                if not tag.rstrip().endswith("/"):
                    text = text[:tag_end] + ' android:usesCleartextTraffic="true"' + text[tag_end:]
                    changed = True
    if changed:
        manifest.write_text(text, encoding="utf-8")
        print(f"android: patched {manifest}")
    else:
        print("android: already patched")


def patch_ios() -> None:
    plist = ROOT / "ios" / "Runner" / "Info.plist"
    if not plist.exists():
        print(f"skip: {plist} not found")
        return
    text = plist.read_text(encoding="utf-8")
    marker = "</dict>\n</plist>"
    if marker not in text:
        print("ios: unexpected Info.plist layout, skipping")
        return
    additions = ""
    if "CFBundleURLTypes" not in text:
        additions += URL_TYPES
    if "NSAppTransportSecurity" not in text:
        additions += ATS
    if "NSLocalNetworkUsageDescription" not in text:
        additions += LOCAL_NETWORK
    if additions:
        text = text.replace(marker, additions + marker, 1)
        plist.write_text(text, encoding="utf-8")
        print(f"ios: patched {plist}")
    else:
        print("ios: already patched")


if __name__ == "__main__":
    patch_android()
    patch_ios()
    sys.exit(0)
