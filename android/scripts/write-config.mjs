// Run from the android/ folder (by the GitHub workflow) after reading app-url.txt.
// Makes the APK a thin shell that opens the LIVE website, so website updates reach the phone without a new APK.
import { readFileSync, writeFileSync } from 'node:fs';
const url = readFileSync('app-url.txt', 'utf8').trim().replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(url) || /YOUR-PROJECT/i.test(url)) {
  console.error('ERROR: android/app-url.txt must contain your real website link, e.g. https://jr-fashion-pos.pages.dev');
  process.exit(1);
}
const cfg = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
cfg.server = { ...(cfg.server || {}), url, androidScheme: 'https', cleartext: false };
writeFileSync('capacitor.config.json', JSON.stringify(cfg, null, 2) + '\n');
console.log('APK will open: ' + url);
