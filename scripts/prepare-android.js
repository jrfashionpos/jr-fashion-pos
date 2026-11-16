const fs = require('fs');
const path = require('path');

const root = process.cwd();
const config = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
const appId = config.appId;
if (!appId || !/^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)+$/.test(appId)) throw new Error(`Invalid appId: ${appId}`);

const javaDir = path.join(root, 'android', 'app', 'src', 'main', 'java', ...appId.split('.'));
const main = path.join(javaDir, 'MainActivity.java');
if (!fs.existsSync(main)) throw new Error('MainActivity.java not found. Run npx cap add android first.');
fs.mkdirSync(javaDir, { recursive: true });

// Preserve the existing AndroidFileSaver bridge.
const saverSrc = path.join(root, 'android-native', 'AndroidFileSaver.java');
if (fs.existsSync(saverSrc)) {
  let saver = fs.readFileSync(saverSrc, 'utf8').replace(/^package\s+[^;]+;/m, `package ${appId};`);
  fs.writeFileSync(path.join(javaDir, 'AndroidFileSaver.java'), saver);
}

// Add the MP58T printer plugin and persistent Bluetooth SPP service.
for (const file of ['MP58TPrinterPlugin.java', 'MP58TConnectionService.java']) {
  const src = path.join(root, 'android-native', 'com', 'jrfashion', 'posv2', file);
  if (!fs.existsSync(src)) throw new Error(`Missing native printer source: ${src}`);
  let java = fs.readFileSync(src, 'utf8').replace(/^package\s+[^;]+;/m, `package ${appId};`);
  fs.writeFileSync(path.join(javaDir, file), java);
}

const mainText = `package ${appId};

import android.os.Bundle;
import android.content.Intent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private AndroidFileSaver androidFileSaver;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MP58TPrinterPlugin.class);
        super.onCreate(savedInstanceState);
        androidFileSaver = new AndroidFileSaver(this);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(androidFileSaver, "AndroidFileSaver");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (androidFileSaver != null && androidFileSaver.handleActivityResult(requestCode, resultCode, data)) return;
        super.onActivityResult(requestCode, resultCode, data);
    }
}
`;
fs.writeFileSync(main, mainText);

const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let m = fs.readFileSync(manifestPath, 'utf8');
  const permissions = [
    'android.permission.CAMERA',
    'android.permission.BLUETOOTH',
    'android.permission.BLUETOOTH_ADMIN',
    'android.permission.BLUETOOTH_SCAN',
    'android.permission.BLUETOOTH_CONNECT',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE'
  ];
  const tags = [
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />'
  ];
  tags.forEach((tag, i) => {
    const permission = permissions[i];
    if (!m.includes(permission) && !m.includes(tag)) m = m.replace('<application', `    ${tag}\n    <application`);
  });
  if (!m.includes('MP58TConnectionService')) {
    m = m.replace('</application>', `        <service android:name=".MP58TConnectionService" android:enabled="true" android:exported="false" android:foregroundServiceType="connectedDevice" />\n    </application>`);
  }
  fs.writeFileSync(manifestPath, m);
}
console.log(`Android bridges prepared for ${appId}: Backup Save As + MP58T Bluetooth Thermal Printer.`);
