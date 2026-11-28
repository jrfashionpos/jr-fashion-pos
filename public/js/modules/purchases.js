/*
FILE: public/js/modules/purchases.js
PURPOSE: Purchases list: search (number / supplier / reference), date presets, payment + status filters, sort, paging,
         View (voucher), Print, Cancel purchase (stock and supplier due reversed by the database), Export PDF.
         Rules: purchases-logic.js.
STATUS: written (Task 20)
*/
import { boot } from '../core/app.js';
import { statCards } from '../core/stat-cards.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDate } from '../core/format.js';
import { openVoucher, printVoucherById } from '../core/invoice.js';
import { todayDhaka } from './stock-logic.js';
import { parseContentRange, pageInfo, PAGE_SIZES } from './products-logic.js';
import * as L from './purchases-logic.js';

const view = { q: '', preset: 'all', from: '', to: '', pay: 'all', status: 'all', method: '', supplier: '', sort: 'newest', page: 1, pageSize: 25 };
let rows = [], total = 0, seq = 0, shop = {}, box, summary, pager, debounce, presetSel;
const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };

async function load() {
  const my = ++seq; summary.textContent = 'Loading…';
  const r = await get(L.buildPurchasesQuery(view, todayDhaka()), { Prefer: 'count=exact' });
  if (my !== seq) return;
  if (!r.ok) { rows = []; total = 0; box.textContent = ''; pager.textContent = ''; summary.textContent = '';
    box.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load purchases'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); return; }
  rows = r.data || []; total = parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && view.page > 1) { view.page = pageInfo(total, view.page, view.pageSize).page; return load(); }
  render();
}
const reset = () => { view.page = 1; return load(); };
const badge = r => { const k = L.payState({ status: r.status === 'voided' ? 'voided' : 'completed', due: r.due, paid: r.paid }); return el('span', { class: 'badge ' + (k === 'paid' ? 'badge-ok' : k === 'partial' ? 'badge-warn' : k === 'cancelled' ? '' : 'badge-danger') }, L.PAY_LABEL[k]); };
const actions = r => el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openPurchase(r.id) }, 'View'), el('button', { class: 'btn btn-sm', type: 'button', onclick: () => printVoucherById(r.id) }, 'Print'));

function render() {
  const info = pageInfo(total, view.page, view.pageSize);
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total} purchase${total === 1 ? '' : 's'}` : '';
  box.textContent = '';
  if (!rows.length) { const f = view.q || view.preset !== 'all' || view.pay !== 'all' || view.status !== 'all' || view.method; box.append(el('div', { class: 'empty' }, el('strong', {}, f ? 'No purchases match' : 'No purchases yet'), f ? 'Try different filters.' : 'Record stock you buy in New purchase.')); pager.textContent = ''; return; }
  box.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Purchase', 'Date', 'Supplier', 'Reference'].map(h => el('th', {}, h)), ...['Total', 'Paid', 'Due'].map(h => el('th', { class: 'num' }, h)), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(r => el('tr', {}, el('td', { class: 'mono' }, r.purchase_no || '—'), el('td', {}, formatDate(r.purchase_date)), el('td', { style: 'white-space:normal' }, r.supplier_name), el('td', {}, r.reference || ''),
        el('td', { class: 'num' }, formatBDT(r.total)), el('td', { class: 'num' }, formatBDT(r.paid)), el('td', { class: 'num' }, Number(r.due) > 0 ? el('span', { class: 'error' }, formatBDT(r.due)) : '—'), el('td', {}, badge(r)), el('td', {}, actions(r)))))))),
    el('div', { class: 'only-phone' }, rows.map(r => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title mono' }, r.purchase_no || '—'), badge(r)),
      el('div', { class: 'row muted' }, el('span', {}, r.supplier_name), el('span', {}, formatDate(r.purchase_date))),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Total'), el('strong', {}, formatBDT(r.total))),
      Number(r.due) > 0 ? el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Due'), el('strong', { class: 'error' }, formatBDT(r.due))) : null, actions(r)))));
  renderPager(info);
}
function renderPager(info) {
  pager.textContent = '';
  const size = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Rows per page' }, PAGE_SIZES.map(n => el('option', { value: n }, n + ' per page')));
  size.value = String(view.pageSize);
  size.addEventListener('change', () => { view.pageSize = Number(size.value); reset(); });
  const go = p => { view.page = p; load(); window.scrollTo({ top: 0 }); };
  pager.append(size, el('div', { class: 'pages' }, el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page <= 1, onclick: () => go(info.page - 1) }, '‹ Prev'),
    el('span', { style: 'padding:0 var(--s2);align-self:center' }, `Page ${info.page} of ${info.pages}`),
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page >= info.pages, onclick: () => go(info.page + 1) }, 'Next ›')));
}

/* ---------- view + cancel ---------- */
function openPurchase(id) { return openVoucher(id, { extra: (v, m) => (v.voided ? [] : [el('button', { class: 'btn btn-danger', type: 'button', onclick: () => cancelPurchase(id, v, m) }, 'Cancel purchase')]) }); }

function cancelPurchase(id, v, voucherModal) {
  const reason = el('input', { class: 'input', maxlength: 200, placeholder: 'Reason (required)' }); const err = el('span', { class: 'error' });
  const m = openModal({ title: 'Cancel ' + v.invoiceNo + '?', content: [
    el('p', {}, 'The purchase stays in the records, marked as cancelled. The system will:'),
    el('ul', { style: 'margin:0 0 var(--s3);padding-left:var(--s5)' }, el('li', {}, 'take the bought items out of stock again (only if they are still in stock)'), v.due > 0 ? el('li', {}, 'cancel the ' + formatBDT(v.due) + ' you owed the supplier for this purchase') : null),
    v.paid > 0 ? el('p', { class: 'error' }, 'Money already paid (' + formatBDT(v.paid) + ') is NOT returned by the system. Get it back from the supplier yourself.') : null,
    el('p', { class: 'muted' }, 'If some of these items were already sold, cancelling is blocked: use a supplier return instead.'),
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Reason'), reason, err)] });
  const go = el('button', { class: 'btn btn-danger', type: 'button' }, 'Cancel this purchase');
  go.addEventListener('click', async () => {
    err.textContent = ''; const c = L.validateVoid(reason.value); if (!c.ok) { err.textContent = c.error; return; }
    go.disabled = true; const r = await rpc('void_purchase', { p_purchase_id: id, p_reason: c.value }); go.disabled = false;
    if (!r.ok) { err.textContent = r.networkError ? 'Cannot reach the server. Nothing was changed.' : (r.error || 'Could not cancel.'); return; }
    m.close(); voucherModal.close(); toast('Purchase cancelled', 'ok'); load();
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Keep purchase'), go);
}

/* ---------- Export PDF ---------- */
async function exportPdf(btn) {
  btn.disabled = true; btn.textContent = 'Preparing…';
  const all = []; let page = 1;
  while (true) { const r = await get(L.buildPurchasesQuery({ ...view, page, pageSize: 1000 }, todayDhaka())); if (!r.ok) { toast('Could not prepare the PDF.', 'error'); break; } all.push(...r.data); if (r.data.length < 1000 || all.length >= 5000) break; page++; }
  btn.disabled = false; btn.textContent = 'Export PDF';
  exportListPdf({ title: 'Purchases', subtitle: L.filterSummary(view, todayDhaka()), shopName: shop.shop_name || '', rows: all, columns: [
    { key: 'purchase_no', label: 'Purchase' }, { key: 'purchase_date', label: 'Date', format: v => formatDate(v) }, { key: 'supplier_name', label: 'Supplier' }, { key: 'reference', label: 'Reference', format: v => v || '' },
    { key: 'total', label: 'Total', num: true, format: v => formatBDT(v) }, { key: 'paid', label: 'Paid', num: true, format: v => formatBDT(v) }, { key: 'due', label: 'Due', num: true, format: v => (Number(v) > 0 ? formatBDT(v) : '') },
    { key: 'status', label: 'Status', format: (v, r) => L.PAY_LABEL[L.payState({ status: v === 'voided' ? 'voided' : 'completed', due: r.due, paid: r.paid })] }] });
}

function sel(opts, value, onChange, label) { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; }

async function init() {
  const ctx = await boot('purchases');
  if (!ctx) return;
  shop = ctx.shop || {};
  const page = document.querySelector('.page'); page.textContent = '';
  const pdfBtn = el('button', { class: 'btn', type: 'button' }, 'Export PDF'); pdfBtn.addEventListener('click', () => exportPdf(pdfBtn));
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Purchases'), el('div', { class: 'btn-row' }, pdfBtn, el('a', { class: 'btn btn-primary', href: './purchase-new.html' }, '+ New purchase'))));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'The purchases list needs a connection for now.'));
  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search purchase no., supplier or reference', autocomplete: 'off', 'aria-label': 'Search purchases' });
  q.addEventListener('input', () => { view.q = q.value; clearTimeout(debounce); debounce = setTimeout(reset, 300); });
  presetSel = sel(Object.entries(L.PRESETS), view.preset, v => { view.preset = v; reset(); }, 'Date');
  const pay = sel(Object.entries(L.PAY), view.pay, v => { view.pay = v; reset(); }, 'Payment');
  const status = sel(Object.entries(L.STATUS), view.status, v => { view.status = v; reset(); }, 'Status');
  const method = sel([['', 'Any payment method'], ...L.METHODS.map(m => [m, m === 'bkash' ? 'bKash' : m[0].toUpperCase() + m.slice(1)])], view.method, v => { view.method = v; reset(); }, 'Payment method');
  const sort = sel(Object.entries(L.SORTS).map(([k, s]) => [k, s.label]), view.sort, v => { view.sort = v; reset(); }, 'Sort');
  const from = el('input', { class: 'input', type: 'date', 'aria-label': 'From date' }), to = el('input', { class: 'input', type: 'date', 'aria-label': 'To date' });
  const custom = () => { view.preset = 'custom'; presetSel.value = 'custom'; view.from = from.value; view.to = to.value; reset(); };
  from.addEventListener('change', custom); to.addEventListener('change', custom);
  const clear = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { Object.assign(view, { q: '', preset: 'all', from: '', to: '', pay: 'all', status: 'all', method: '', sort: 'newest', page: 1 }); q.value = ''; presetSel.value = 'all'; pay.value = 'all'; status.value = 'all'; method.value = ''; sort.value = 'newest'; from.value = ''; to.value = ''; load(); } }, 'Clear filters');
  const more = el('details', { style: 'margin-bottom:var(--s3)' }, el('summary', { style: 'cursor:pointer;min-height:var(--tap);display:flex;align-items:center' }, 'More filters'),
    el('div', { class: 'toolbar' }, status, method, sort, el('label', { class: 'muted' }, 'From ', from), el('label', { class: 'muted' }, 'to ', to), clear));
  summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); box = el('div', {}); pager = el('div', { class: 'pagination' });
  page.append(statCards('purchases'), el('div', { class: 'toolbar' }, q, presetSel, pay), more, summary, box, pager);
  await load();
}
init();
