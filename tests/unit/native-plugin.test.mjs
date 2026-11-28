// Run: node tests/unit/native-plugin.test.mjs   (no dependencies)
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const load = async () => (await import('../../public/js/core/native-plugin.js?' + Math.random()));

let N = await load();
t('not native without Capacitor', N.isNative() === false);
t('getPlugin outside the app throws', (() => { try { N.getPlugin('X'); return false; } catch (e) { return /Android app/.test(e.message); } })());

// The failing case: Capacitor exists but has NO registerPlugin (only Plugins)
globalThis.Capacitor = { getPlatform: () => 'android', Plugins: { MP58TPrinter: { ok: 1 } } };
N = await load();
t('isNative true in the app', N.isNative() === true);
t('falls back to Capacitor.Plugins when registerPlugin is missing', N.getPlugin('MP58TPrinter').ok === 1);
t('missing plugin gives a clear error', (() => { try { N.getPlugin('Nope'); return false; } catch (e) { return /newest APK/.test(e.message); } })());

// Normal case: registerPlugin exists
globalThis.Capacitor = { getPlatform: () => 'android', registerPlugin: n => ({ viaRegister: n }) };
N = await load();
t('uses registerPlugin when present', N.getPlugin('PagePrint').viaRegister === 'PagePrint');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
