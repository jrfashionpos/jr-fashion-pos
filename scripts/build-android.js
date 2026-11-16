const fs = require('fs');
const { spawnSync } = require('child_process');
const path = require('path');
const root = process.cwd();
function run(command, args, options = {}) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32', cwd: root, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
// Printer plugin needs usb-serial-for-android, which is hosted on JitPack.
function ensureJitpack() {
  const file = path.join(root, 'android', 'build.gradle');
  let text = fs.readFileSync(file, 'utf8');
  if (text.includes('jitpack.io')) return;
  const re = /allprojects\s*\{\s*repositories\s*\{/;
  if (!re.test(text)) { console.error('ERROR: allprojects/repositories block not found in android/build.gradle'); process.exit(3); }
  text = text.replace(re, (m) => m + "\n        maven { url 'https://jitpack.io' }");
  fs.writeFileSync(file, text);
  console.log('JitPack repository added to android/build.gradle');
}
if (!fs.existsSync(path.join(root, 'www', 'index.html'))) {
  console.error('ERROR: www/index.html not found. Extract the complete project ZIP and run this from its merge_latest folder.');
  process.exit(2);
}
run('npm', ['install']);
if (!fs.existsSync(path.join(root, 'android', 'app'))) {
  run('npx', ['cap', 'add', 'android']);
}
run('npm', ['run', 'native:bundle']);
run('npm', ['run', 'android:prepare']);
ensureJitpack();
run('npx', ['cap', 'sync', 'android']);
if (process.platform === 'win32') {
  run('cmd', ['/c', 'gradlew.bat', 'assembleDebug'], { cwd: path.join(root, 'android') });
} else {
  const gradlew = path.join(root, 'android', 'gradlew');
  try { fs.chmodSync(gradlew, 0o755); } catch (_) {}
  run(gradlew, ['assembleDebug'], { cwd: path.join(root, 'android') });
}
console.log('\nBuild finished. APK: android/app/build/outputs/apk/debug/app-debug.apk');
