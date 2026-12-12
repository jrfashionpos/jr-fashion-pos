/*
FILE: public/js/modules/backup.js
PURPOSE: Backup & Restore page.
         1) Download full backup of THIS app (one JSON file with everything, no passwords/keys).
         2) Restore from a file: the file type is detected automatically.
            - this app's backup  -> preview (what will be added / already there) -> Restore (one transaction)
            - old app backup 3.x -> preview (customers, due, products, stock)    -> Import (one transaction)
PHASE: 9   DEPENDS ON: backup-logic.js, legacy-import.js, database functions restore_all(), import_legacy() (Setup SQL 1.17.0)
STATUS: written (export + restore + old-app import)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog } from '../core/ui.js';
import { formatBDT, formatDateTime, timeAgo } from '../core/format.js';
import { convertLegacy, productStock } from './legacy-import.js';
import * as B from './backup-logic.js';
import { pickSaveTarget } from '../core/save-file.js';

const page = document.querySelector('.page');
const stat = (label, value, sub) => el('div', { class: 'stat' }, el('div', { class: 'stat-label' }, label), el('div', { class: 'stat-value' }, value), sub ? el('div', { class: 'muted' }, sub) : null);
const num = n => Number(n).toLocaleString('en-IN');
const get = async (path, headers) => request(path, { token: await getAccessToken(), headers });
let lastBackup;

function render(children) { page.replaceChildren(el('div', { class: 'page-header' }, el('h1', {}, 'Backup & Restore')), ...children); }
const alertBox = text => el('div', { class: 'alert' }, el('p', {}, text));
const missingFn = r => r.status === 404 || (/(restore_all|import_legacy)/.test(r.error || '') && /find|exist|schema cache/i.test(r.error || ''));
const rpcError = r => (missingFn(r) ? 'Run the updated JR_POS_SETUP.sql (version 1.20.0) in Supabase first.' : r.networkError ? 'Cannot reach the server.' : r.error || 'Failed. Nothing was changed.');

// ---------------------------------------------------------------- start screen
async function loadLastBackup() {
  const r = await get('/rest/v1/backup_jobs?select=created_at&kind=eq.export&status=eq.done&order=created_at.desc&limit=1');
  lastBackup = r.ok ? ((r.data && r.data[0] && r.data[0].created_at) || null) : undefined;
}

function start(message) {
  const input = el('input', { type: 'file', accept: '.json,application/json', class: 'input', id: 'restoreFile' });
  input.addEventListener('change', () => input.files[0] && readFile(input.files[0]));
  const dl = el('button', { class: 'btn btn-primary', type: 'button' }, 'Download full backup (choose where to save)');
  dl.addEventListener('click', () => downloadBackup(dl));
  render([
    message,
    el('div', { class: 'card' },
      el('h2', {}, 'Download full backup'),
      el('p', { class: 'muted' }, 'One file with everything: products, stock, customers, suppliers, sales, purchases, returns, expenses, dues and settings. Passwords and keys are never included. The file contains purchase costs, so keep it private.'),
      el('p', { class: 'muted' }, lastBackup === undefined ? 'Last backup: unknown' : lastBackup ? `Last backup: ${formatDateTime(lastBackup)} (${timeAgo(lastBackup)})` : 'Last backup: never'),
      dl),
    el('div', { class: 'card' },
      el('h2', {}, 'Restore from a backup file'),
      el('p', { class: 'muted' }, 'Choose a backup file. It can be a backup of this app, or the backup file of the old app. You will see a preview first. Nothing is saved until you press the button. If anything fails, nothing is changed.'),
      el('p', { class: 'muted' }, 'Restore only ADDS what is missing. Records that are already here are never changed or deleted, and restoring the same file twice does not duplicate anything.'),
      el('div', { class: 'field' }, el('label', { class: 'label', for: 'restoreFile' }, 'Backup file'), input)),
    el('div', { class: 'card' },
      el('h2', {}, 'Clear all data'),
      el('p', { class: 'muted' }, 'For a fresh start after testing. Deletes products, stock, sales, purchases, customers, suppliers, expenses and online orders. This cannot be undone.'),
      el('button', { class: 'btn btn-danger', type: 'button', onclick: clearScreen }, 'Clear all data…')),
  ]);
}

// ---------------------------------------------------------------- clear all data
function clearScreen() {
  const dl = el('button', { class: 'btn btn-primary', type: 'button' }, '1) Download full backup first (recommended)');
  dl.addEventListener('click', () => downloadBackup(dl));
  const word = el('input', { class: 'input', type: 'text', id: 'clearWord', autocomplete: 'off', placeholder: 'DELETE ALL' });
  const reset = el('input', { type: 'checkbox', id: 'clearReset' }); reset.checked = true;
  const go = el('button', { class: 'btn btn-danger', type: 'button', disabled: true }, '2) Delete all data');
  word.addEventListener('input', () => { go.disabled = word.value.trim() !== 'DELETE ALL'; });
  go.addEventListener('click', async () => {
    go.disabled = true; go.textContent = 'Deleting…';
    const r = await rpc('clear_all_data', { p_confirm: word.value.trim(), p_reset_numbers: reset.checked });
    if (!r.ok) {
      go.disabled = false; go.textContent = '2) Delete all data';
      return toast(r.status === 404 ? 'Run supabase/updates/030_clear_all_data.sql in Supabase first.' : r.networkError ? 'Cannot reach the server.' : r.error || 'Failed. Nothing was deleted.', 'error');
    }
    toast('All data deleted.');
    await loadLastBackup();
    start(el('div', { class: 'card' }, el('p', {}, '✔ All data deleted.'),
      el('p', { class: 'muted' }, Object.entries(r.data || {}).filter(([, n]) => n).map(([k, n]) => `${k.replace('_', ' ')} ${num(n)}`).join(' · ') || 'There was nothing to delete.')));
  });
  render([
    el('div', { class: 'alert' }, el('p', {}, '⚠ This deletes ALL products, stock, sales, purchases, returns, dues, customers, suppliers, expenses and online orders. It cannot be undone.')),
    el('div', { class: 'card' },
      el('p', { class: 'muted' }, 'Kept: shop settings, online shop design (logo, banner, slides, videos, reviews), categories and your login. Photos already uploaded stay in storage.'),
      dl,
      el('div', { class: 'field', style: 'margin-top:var(--s3)' }, el('label', { class: 'label', for: 'clearWord' }, 'Type DELETE ALL to continue'), word),
      el('label', { for: 'clearReset', style: 'display:flex;gap:var(--s2);align-items:flex-start;margin-bottom:var(--s3)' }, reset, el('span', {}, 'Restart invoice, purchase and product-code numbers from the beginning')),
      el('div', { class: 'btn-row' }, go, el('button', { class: 'btn', type: 'button', onclick: () => start() }, 'Cancel'))),
  ]);
}

// ---------------------------------------------------------------- download
async function fetchAll(table) {
  const rows = []; const size = 1000; let offset = 0, total = null;
  for (;;) {
    const r = await get(`/rest/v1/${table}?select=*&order=id.asc&limit=${size}&offset=${offset}`, { Prefer: 'count=exact' });
    if (!r.ok) throw new Error(r.networkError ? 'Cannot reach the server.' : `Could not read "${table}": ${r.error}`);
    const part = r.data || [];
    rows.push(...part);
    const m = /\/(\d+)$/.exec(r.range || ''); if (m) total = Number(m[1]);
    if (part.length < size) break;
    offset += size;
  }
  if (total != null && total !== rows.length) throw new Error(`"${table}" changed while reading (${rows.length} of ${total}). Please try again.`);
  return rows;
}

async function downloadBackup(btn) {
  const name = B.backupFileName();
  const target = await pickSaveTarget(name, 'application/json');   // ask WHERE to save first (needs the click)
  if (target.cancelled) return toast('Backup cancelled. Nothing was saved.');
  btn.disabled = true;
  const label = btn.textContent;
  try {
    const tables = {};
    for (const [i, t] of B.BACKUP_TABLES.entries()) { btn.textContent = `Reading ${B.TABLE_LABEL[t]}… (${i + 1}/${B.BACKUP_TABLES.length})`; tables[t] = await fetchAll(t); }
    const v = await get('/rest/v1/app_meta?select=value&key=eq.schema_version');
    const backup = B.buildBackup({ schemaVersion: v.ok && v.data && v.data[0] ? v.data[0].value : '', createdAt: new Date().toISOString(), tables });
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const finish = async saved => {
      await request('/rest/v1/backup_jobs', { method: 'POST', token: await getAccessToken(), headers: { Prefer: 'return=minimal' },
        body: { kind: 'export', status: 'done', summary: { counts: backup.counts, file: name } } });
      toast('Backup saved: ' + saved.name);
      await loadLastBackup();
      start(el('div', { class: 'card' }, el('p', {}, '✔ Backup file saved: ' + saved.name),
        saved.method === 'picker' ? null : el('p', { class: 'muted' }, saved.method === 'share' ? 'You chose where to save it in the share menu.' : 'Saved by the browser, usually in the Downloads folder. If you cannot find it, press the button again and choose a location.'),
        el('p', { class: 'muted' }, 'Records: ' + Object.entries(backup.counts).filter(([, n]) => n).map(([k, n]) => `${B.TABLE_LABEL[k]} ${num(n)}`).join(' · '))));
    };
    if (target.usesPicker) { await finish(await target.save(blob)); return; }
    // No save window here (phone / app / preview). Sharing needs a fresh tap, so ask for one now.
    const saveBtn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save backup file (' + name + ')');
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      try {
        const saved = await target.save(blob);
        if (saved.method === 'cancelled') { saveBtn.disabled = false; return toast('Not saved. Press the button to try again.', 'error'); }
        await finish(saved);
      } catch (e) { saveBtn.disabled = false; toast(e.message || 'Could not save the file.', 'error'); }
    });
    start(el('div', { class: 'card' }, el('p', {}, '✔ Backup is ready (' + Object.entries(backup.counts).reduce((a, [, n]) => a + n, 0) + ' records).'),
      el('p', { class: 'muted' }, 'Press the button, then choose where to save it (Files, Drive, WhatsApp...). It is not saved until you do.'), saveBtn));
    return;
  } catch (e) {
    toast(e.message || 'Backup failed.', 'error');
    btn.disabled = false; btn.textContent = label;
  }
}

// ---------------------------------------------------------------- choose file
async function readFile(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { return start(alertBox('This file could not be read. It must be a .json backup file.')); }
  const kind = B.detectBackupKind(obj);
  if (kind === 'old') { const res = convertLegacy(obj); return res.ok ? previewOld(res, file.name) : start(alertBox(res.error)); }
  if (kind === 'new') {
    const v = B.validateNewBackup(obj);
    if (!v.ok) return start(alertBox(v.error));
    return previewNew(obj, file.name);
  }
  start(alertBox('This is not a backup file of this app or of the old app.'));
}

// ---------------------------------------------------------------- restore (this app's backup)
function tableOfRows(rows, done) {
  return el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
    el('thead', {}, el('tr', {}, el('th', {}, 'Records'), el('th', { class: 'num' }, 'In file'), el('th', { class: 'num' }, done ? 'Added' : 'Will be added'), el('th', { class: 'num' }, 'Already here'))),
    el('tbody', {}, rows.map(r => el('tr', {}, el('td', {}, r.label), el('td', { class: 'num' }, num(r.inFile)), el('td', { class: 'num' }, el('strong', {}, num(r.add))), el('td', { class: 'num' }, num(r.skip)))))));
}

async function previewNew(obj, fileName) {
  render([el('p', { class: 'muted' }, 'Checking the file…')]);
  const r = await rpc('restore_all', { p: obj, p_dry_run: true });
  if (!r.ok) return start(alertBox(rpcError(r)));
  const rows = B.restoreRows(r.data);
  const add = B.totalToAdd(r.data);
  const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Restore now');
  go.disabled = add === 0 && !r.data.settings;
  go.addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Restore this backup?', danger: false, confirmText: 'Restore',
      message: `${num(add)} records will be added. Records already here are not changed. Shop settings from the file replace the current settings. If anything fails, nothing is changed.` })) return;
    go.disabled = true; go.textContent = 'Restoring…';
    const x = await rpc('restore_all', { p: obj, p_dry_run: false });
    if (!x.ok) { go.disabled = false; go.textContent = 'Restore now'; return toast(rpcError(x), 'error'); }
    render([el('div', { class: 'card' }, el('h2', {}, 'Restore finished'), el('p', {}, `${num(B.totalToAdd(x.data, { done: true }))} records added.`)),
      tableOfRows(B.restoreRows(x.data, { done: true }), true),
      el('div', { class: 'btn-row', style: 'margin-top:var(--s3)' }, el('a', { class: 'btn btn-primary', href: './dashboard.html' }, 'Open Dashboard'), el('button', { class: 'btn', type: 'button', onclick: () => start() }, 'Back'))]);
  });
  render([
    el('p', { class: 'muted' }, `File: ${fileName} · made ${obj.created_at ? formatDateTime(obj.created_at) : 'unknown time'}`),
    add === 0 ? el('div', { class: 'card' }, el('p', {}, 'Everything in this file is already in this app. There is nothing to add.')) : el('div', { class: 'card' }, el('p', {}, `${num(add)} records will be added.`)),
    tableOfRows(rows, false),
    el('div', { class: 'btn-row', style: 'margin-top:var(--s3)' }, el('button', { class: 'btn', type: 'button', onclick: () => start() }, 'Choose another file'), go),
  ]);
}

// ---------------------------------------------------------------- import (old app backup)
function previewOld({ payload, preview: pv, issues }, fileName) {
  const dueRows = payload.customers.filter(c => c.due > 0).sort((a, b) => b.due - a.due);
  const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Import now');
  go.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Import into this app?', danger: false, confirmText: 'Import',
      message: `${num(pv.customers)} customers (${num(pv.customersWithDue)} with due, total ${formatBDT(pv.dueTotal)}), ${num(pv.products)} products, ${num(pv.stockUnits)} units of stock. If anything fails, nothing is changed.` });
    if (!ok) return;
    go.disabled = true; go.textContent = 'Importing…';
    const r = await rpc('import_legacy', { p: payload });
    if (!r.ok) { go.disabled = false; go.textContent = 'Import now'; return toast(rpcError(r), 'error'); }
    doneOld(r.data);
  });
  render([
    el('p', { class: 'muted' }, 'Old app backup: ' + fileName),
    el('div', { class: 'stats-grid' },
      stat('Customers', num(pv.customers), pv.customersInFile !== pv.customers ? `${pv.customersInFile} in file` : ''),
      stat('Customers with due', num(pv.customersWithDue)),
      stat('Total due', formatBDT(pv.dueTotal), 'current due → opening due'),
      stat('Products', num(pv.products), pv.productsInFile !== pv.products ? `${pv.productsInFile} in file` : ''),
      stat('Stock (units)', num(pv.stockUnits), pv.negativeStock ? `${pv.negativeStock} product(s) below zero` : '')),
    issues.length ? el('div', { class: 'alert' }, el('p', {}, el('strong', {}, 'Please check:')), ...issues.slice(0, 15).map(t => el('p', {}, '• ' + t)), issues.length > 15 ? el('p', {}, `…and ${issues.length - 15} more`) : null) : null,
    el('h2', {}, 'Customers who owe (top 10)'),
    el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Name'), el('th', {}, 'Mobile'), el('th', { class: 'num' }, 'Due'))),
      el('tbody', {}, dueRows.slice(0, 10).map(c => el('tr', {}, el('td', { style: 'white-space:normal' }, c.name), el('td', { class: 'mono' }, c.mobile || '—'), el('td', { class: 'num' }, formatBDT(c.due))))))),
    el('h2', {}, 'Products (first 10)'),
    el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Code'), el('th', {}, 'Name'), el('th', {}, 'Barcode'), el('th', { class: 'num' }, 'Price'), el('th', { class: 'num' }, 'Stock'))),
      el('tbody', {}, payload.products.slice(0, 10).map(p => el('tr', {}, el('td', { class: 'mono' }, p.product_code), el('td', { style: 'white-space:normal' }, p.name), el('td', { class: 'mono' }, p.barcode), el('td', { class: 'num' }, formatBDT(p.selling_price)), el('td', { class: 'num' }, num(productStock(p)))))))),
    el('div', { class: 'btn-row', style: 'margin-top:var(--s3)' }, el('button', { class: 'btn', type: 'button', onclick: () => start() }, 'Choose another file'), go),
  ]);
}

function doneOld(s) {
  render([
    el('div', { class: 'card' }, el('h2', {}, 'Import finished'),
      el('p', {}, `${num(s.customers_added)} customers added (${num(s.customers_with_due)} with due, total ${formatBDT(s.due_total)}).`),
      el('p', {}, `${num(s.products_added)} products added, ${num(s.stock_units)} units of stock.`),
      (s.customers_skipped || s.products_skipped) ? el('p', { class: 'muted' }, `Already there / skipped: ${num(s.customers_skipped)} customers, ${num(s.products_skipped)} products.`) : null,
      el('div', { class: 'btn-row' }, el('a', { class: 'btn btn-primary', href: './dues.html' }, 'Open Due Management'), el('a', { class: 'btn', href: './products.html' }, 'Open Products'))),
  ]);
}

(async () => { const ctx = await boot('backup'); if (ctx) { await loadLastBackup(); start(); } })();
