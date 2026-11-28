/*
FILE: public/js/core/native-printer.js
PURPOSE: Bridge to the label printer inside the Android app (Capacitor): list paired Bluetooth printers, connect,
         send raw TSPL bytes through the MP58T SPP plugin (same plugin as the owner's old barcode app).
         No bundler: uses the global window.Capacitor that the Android app injects. In a normal browser
         isNative() is false and the app falls back to the browser print dialog.
STATUS: written (Task 11)  (needs the Android build; see docs/LABEL_PRINTING.md)
*/
const KEY = 'jrpos.printer.v1';
const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i;

import { isNative, getPlugin } from './native-plugin.js';
export { isNative };
const plugin = name => getPlugin(name);

export const isValidAddress = a => MAC.test(String(a ?? '').trim());

export function getSavedPrinter() {
  try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); return p && isValidAddress(p.address) ? { name: p.name || 'Printer', address: p.address } : null; } catch { return null; }
}
export function savePrinter({ name, address }) { localStorage.setItem(KEY, JSON.stringify({ name, address })); }
export function forgetPrinter() { localStorage.removeItem(KEY); }

/* Receipt (invoice) printer: saved separately from the label printer, so labels and invoices never get mixed up. */
const INV_KEY = 'jrpos.invoicePrinter.v1';
export function getInvoicePrinter() {
  try { const p = JSON.parse(localStorage.getItem(INV_KEY) || 'null'); return p && isValidAddress(p.address) ? { name: p.name || 'Receipt printer', address: p.address } : null; } catch { return null; }
}
export function saveInvoicePrinter({ name, address }) { localStorage.setItem(INV_KEY, JSON.stringify({ name, address })); }
export function forgetInvoicePrinter() { localStorage.removeItem(INV_KEY); }

export function bytesToBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray ? bytes.subarray(i, i + 0x8000) : bytes.slice(i, i + 0x8000));
  return btoa(s);
}

const isPermissionError = e => /permission|bluetooth_connect|securityexception/i.test(String((e && (e.code || '')) + ' ' + (e && e.message || '')));

export async function requestPermission() {
  if (!isNative()) return { granted: true };
  const r = await plugin('ThermalPrinter').requestPermission({ transport: 'bluetooth' });
  if (r && r.granted === false) { const e = new Error('Bluetooth permission was denied. Allow "Nearby devices" for this app.'); e.code = 'permission_denied'; throw e; }
  return r || { granted: true };
}

/** Printers already paired in Android Bluetooth settings -> [{name,address}] */
export async function listPaired() {
  await requestPermission();
  const r = await plugin('ThermalPrinter').list({ transport: 'bluetooth' });
  const arr = Array.isArray(r) ? r : (r && r.devices) || [];
  return arr.map(d => ({ name: d.name || d.deviceName || 'Bluetooth printer', address: String(d.address || d.macAddress || '').toUpperCase() })).filter(d => isValidAddress(d.address));
}

export async function connect(address) {
  if (!isValidAddress(address)) throw new Error('The printer address is not valid.');
  await requestPermission();
  const r = await plugin('MP58TPrinter').connect({ address });
  if (!r || !r.connected) throw new Error('Could not open a Bluetooth connection to the printer. Is it switched on and paired?');
  return r;
}

async function ensureConnected(address) {
  const st = await plugin('MP58TPrinter').isConnected({ address });
  if (!st || !st.connected) await plugin('MP58TPrinter').connect({ address });
}

/** Sends one block of bytes and checks the whole block was written. Returns the plugin result. */
export async function printBytes(address, bytes) {
  if (!isNative()) throw new Error('Direct printing works only in the Android app.');
  if (!isValidAddress(address)) throw new Error('The printer address is not valid.');
  const data = bytesToBase64(bytes);
  const attempt = async () => {
    await ensureConnected(address);
    const r = await plugin('MP58TPrinter').print({ address, data });
    if (!r || !r.success || Number(r.bytesWritten) !== bytes.length || r.flushCompleted !== true || r.socketConnectedAfterWrite !== true) {
      throw new Error('The printer did not accept all the data. Check that it is on, paired and has labels.');
    }
    return r;
  };
  try { await requestPermission(); return await attempt(); }
  catch (e) { if (isPermissionError(e)) { await requestPermission(); return attempt(); } throw e; }
}

/** Prints `copies` labels one by one (same as the old app) and reports progress. */
export async function printCopies(address, bytes, copies, onProgress) {
  const n = Math.max(1, Math.floor(Number(copies)) || 1);
  for (let i = 1; i <= n; i++) { await printBytes(address, bytes); if (onProgress) onProgress(i, n); }
  return n;
}
