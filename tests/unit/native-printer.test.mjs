// Run: node tests/unit/native-printer.test.mjs   (no dependencies)
import * as N from '../../public/js/core/native-printer.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const ADDR = 'AA:BB:CC:DD:EE:FF';

t('not native without Capacitor', N.isNative() === false);
t('print refused outside the app', await N.printBytes(ADDR, new Uint8Array([1])).then(() => false, e => /Android app/.test(e.message)));
t('address validation', N.isValidAddress(ADDR) && N.isValidAddress('aa:bb:cc:dd:ee:ff') && !N.isValidAddress('Pair now') && !N.isValidAddress('AA:BB:CC'));
t('base64 of bytes', N.bytesToBase64(new Uint8Array([72, 105])) === 'SGk=');
const big = new Uint8Array(70000).fill(65);
t('base64 of a large buffer works (no stack overflow)', N.bytesToBase64(big).length === Math.ceil(70000 / 3) * 4);

// saved printer
t('no saved printer at first', N.getSavedPrinter() === null);
N.savePrinter({ name: 'MP 58T', address: ADDR });
t('saved printer read back', N.getSavedPrinter().address === ADDR && N.getSavedPrinter().name === 'MP 58T');
store.set('jrpos.printer.v1', JSON.stringify({ name: 'x', address: 'bad' }));
t('invalid saved printer ignored', N.getSavedPrinter() === null);
N.savePrinter({ name: 'MP 58T', address: ADDR }); N.forgetPrinter();
t('forget printer', N.getSavedPrinter() === null);

// fake Android runtime
let connected = false, writes = [], mode = 'ok', permDenied = false, permCalls = 0;
const plugins = {
  ThermalPrinter: {
    requestPermission: async () => { permCalls++; return { granted: !permDenied }; },
    list: async () => ({ devices: [{ name: 'MP 58T', address: ADDR.toLowerCase() }, { name: 'Headset', address: 'nonsense' }] }),
  },
  MP58TPrinter: {
    connect: async ({ address }) => { connected = true; return { connected: true, address }; },
    isConnected: async () => ({ connected }),
    print: async ({ data }) => {
      const len = atob(data).length; writes.push(len);
      if (mode === 'short') return { success: false, bytesWritten: len - 1, flushCompleted: true, socketConnectedAfterWrite: true };
      return { success: true, bytesWritten: len, flushCompleted: true, socketConnectedAfterWrite: true };
    },
  },
};
globalThis.Capacitor = { getPlatform: () => 'android', registerPlugin: n => plugins[n] };
t('native detected', N.isNative() === true);
const list = await N.listPaired();
t('paired list: valid MACs only, upper-cased, with names', list.length === 1 && list[0].name === 'MP 58T' && list[0].address === ADDR);
permDenied = true;
t('permission denied gives a clear error', await N.listPaired().then(() => false, e => /Nearby devices/.test(e.message) && e.code === 'permission_denied'));
permDenied = false;
const bytes = new TextEncoder().encode('SIZE 38 mm,25 mm\r\nPRINT 1,1\r\n');
t('connect', (await N.connect(ADDR)).connected === true);
connected = false;
const r = await N.printBytes(ADDR, bytes);
t('print reconnects if needed and writes everything', r.success && connected && writes.at(-1) === bytes.length);
writes = []; const seen = [];
t('copies prints one by one with progress', (await N.printCopies(ADDR, bytes, 3, (i, n) => seen.push(i + '/' + n))) === 3 && writes.length === 3 && seen.join() === '1/3,2/3,3/3');
t('copies below 1 become 1', (await N.printCopies(ADDR, bytes, 0)) === 1);
mode = 'short';
t('short write is reported as failure', await N.printBytes(ADDR, bytes).then(() => false, e => /did not accept/.test(e.message)));
mode = 'ok';
t('bad address refused', await N.connect('nope').then(() => false, e => /not valid/.test(e.message)));
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
