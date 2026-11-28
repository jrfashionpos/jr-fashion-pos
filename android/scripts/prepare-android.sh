#!/usr/bin/env bash
# Run AFTER "npx cap add android" and BEFORE "npx cap sync android".
# Adds the Bluetooth permissions + the MP 58T printer plugin to the generated Android project.
# (Adapted from the working script of the old JR Barcode Generator app; package is com.jrfashion.pos.)
set -euo pipefail
cd "$(dirname "$0")/.."

MANIFEST="android/app/src/main/AndroidManifest.xml"
PACKAGE_DIR="android/app/src/main/java/com/jrfashion/pos"
MAIN="$PACKAGE_DIR/MainActivity.java"

for f in "$MANIFEST" "$MAIN" template/MP58TPrinterPlugin.java template/MP58TConnectionService.java template/PagePrintPlugin.java; do
  [ -f "$f" ] || { echo "ERROR: $f not found. Did 'npx cap add android' run?"; exit 1; }
done

python3 - "$MANIFEST" <<'PY'
from pathlib import Path
import sys
p = Path(sys.argv[1]); s = p.read_text()
perms = [
  '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
  '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
  '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
  '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
]
for line in perms:
    name = line.split('android:name="')[1].split('"')[0]
    if f'android:name="{name}"' not in s:
        s = s.replace('</manifest>', '    ' + line + '\n</manifest>', 1)
service = '''        <service
            android:name=".MP58TConnectionService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="connectedDevice" />
'''
if 'android:name=".MP58TConnectionService"' not in s:
    i = s.find('</application>')
    if i < 0: raise SystemExit("ERROR: </application> not found in the manifest")
    s = s[:i] + service + s[i:]
p.write_text(s)
PY

cp template/MP58TPrinterPlugin.java "$PACKAGE_DIR/MP58TPrinterPlugin.java"
cp template/MP58TConnectionService.java "$PACKAGE_DIR/MP58TConnectionService.java"
cp template/PagePrintPlugin.java "$PACKAGE_DIR/PagePrintPlugin.java"

python3 - "$MAIN" <<'PY'
from pathlib import Path
import re, sys
p = Path(sys.argv[1]); s = p.read_text()
reg = 'registerPlugin(PagePrintPlugin.class);'
if reg not in s:
    m = re.search(r'(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)', s)
    if not m: raise SystemExit("ERROR: unexpected MainActivity.java layout")
    s = s[:m.end()] + '''

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(MP58TPrinterPlugin.class);
        registerPlugin(PagePrintPlugin.class);
        super.onCreate(savedInstanceState);
    }
''' + s[m.end():]
p.write_text(s)
PY
# The Bluetooth printer-list plugin needs "usb-serial-for-android", which is hosted on JitPack (not Google/Maven Central).
# Without this the build fails with: "Could not find com.github.mik3y:usb-serial-for-android".
python3 - <<'PY'
from pathlib import Path
import re
JIT = "maven { url 'https://jitpack.io' }"
patched = 0
for name in ("android/build.gradle", "android/settings.gradle"):
    p = Path(name)
    if not p.exists():
        continue
    s = p.read_text()
    if "jitpack.io" in s:
        patched += 1
        continue
    # add JitPack right after every mavenCentral() that is inside a repositories { } block
    s2, n = re.subn(r"^([ \t]*)mavenCentral\(\)[ \t]*$", lambda m: m.group(0) + "\n" + m.group(1) + JIT, s, flags=re.M)
    if n:
        p.write_text(s2); patched += 1
if not patched:
    raise SystemExit("ERROR: could not add the JitPack repository (no mavenCentral() found in android/build.gradle or settings.gradle)")
PY

echo "Prepared: Bluetooth permissions, printer plugin and MainActivity registration."
