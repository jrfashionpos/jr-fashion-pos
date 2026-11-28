/*
FILE: public/js/modules/returns.js
PURPOSE: Returns list: search (return no., invoice, customer), date presets, status and "with damaged items" filters,
         sort, paging, View (receipt), Print, Cancel return (stock and due put back by the database), Export PDF.
         Rules: returns-logic.js.
STATUS: written (Task 22)
*/
import { boot } from '../core/app.js';
import { statCards } from '../core/stat-cards.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDate, formatDateTime } from '../core/format.js';
import { openReturn, printReturnById } from '../core/invoice.js';
import { todayDhaka } from './stock-logic.js';
import { parseContentRange, pageInfo, PAGE_SIZES } from './products-logic.js';
import * as R from './returns-logic.js';

const view = { q: '', preset: 'all', from: '', to: '', status: 'all', damaged: false, sort: 'newest', page: 1, pageSize: 25 };
let rows = [], total = 0, seq = 0, shop = {}, box, summary, pager, debounce, presetSel;
const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };

async function load() {
  const my = ++seq; summary.textContent = 'Loading…';
  const r = await get(R.buildReturnsQuery(view, todayDhaka()), { Prefer: 'count=exact' });
  if (my !== seq) return;
  if (!r.ok) { rows = []; total = 0; box.textContent = ''; pager.textContent = ''; summary.textContent = '';
    box.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load returns'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); return; }
  rows = r.data || []; total = parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && view.page > 1) { view.page = pageInfo(total, view.page, view.pageSize).page; return load(); }
  render();
}
const reset = () => { view.page = 1; return load(); };
const badge = r => (r.status === 'voided' ? el('span', { class: 'badge' }, 'Cancelled') : r.has_damaged ? el('span', { class: 'badge badge-warn' }, 'Has damaged') : el('span', { class: 'badge badge-ok' }, 'Completed'));
const actions = r => el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openOne(r.id) }, 'View'), el('button', { class: 'btn btn-sm', type: 'button', onclick: () => printReturnById(r.id) }, 'Print'));

function render() {
  const info = pageInfo(total, view.page, view.pageSize);
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total} return${total === 1 ? '' : 's'}` : '';
  box.textContent = '';
  if (!rows.length) { const f = view.q || view.preset !== 'all' || view.status !== 'all' || view.damaged; box.append(el('div', { class: 'empty' }, el('strong', {}, f ? 'No returns match' : 'No returns yet'), f ? 'Try different filters.' : 'Returns made from a sale appear here.')); pager.textContent = ''; return; }
  box.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Return', 'Date', 'Invoice', 'Customer', 'Items'].map(h => el('th', {}, h)), el('th', { class: 'num' }, 'Value'), el('th', { class: 'num' }, 'Due reduced'), el('th', { class: 'num' }, 'Refund'), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(r => el('tr', {}, el('td', { class: 'mono' }, r.return_no || '—'), el('td', {}, formatDate(r.return_date)), el('td', { class: 'mono' }, r.invoice_no || '—'), el('td', { style: 'white-space:normal' }, r.customer_name),
        el('td', { style: 'white-space:normal;max-width:240px' }, r.items_text || ''), el('td', { class: 'num' }, formatBDT(r.total)), el('td', { class: 'num' }, Number(r.due_adjustment) ? formatBDT(r.due_adjustment) : '—'),
        el('td', { class: 'num' }, Number(r.refund_amount) ? formatBDT(r.refund_amount) : '—'), el('td', {}, badge(r)), el('td', {}, actions(r)))))))),
    el('div', { class: 'only-phone' }, rows.map(r => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title mono' }, r.return_no || '—'), badge(r)),
      el('div', { class: 'row muted' }, el('span', {}, r.customer_name), el('span', {}, formatDate(r.return_date))),
      el('div', { class: 'muted' }, 'Invoice ' + (r.invoice_no || '—') + (r.items_text ? ' · ' + r.items_text : '')),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Value'), el('strong', {}, formatBDT(r.total))), actions(r)))));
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
const openOne = id => openReturn(id, { extra: (v, m, row) => (v.voided ? [] : [el('button', { class: 'btn btn-danger', type: 'button', onclick: () => cancelReturn(row, m) }, 'Cancel return')]) });

function cancelReturn(row, receiptModal) {
  const reason = el('input', { class: 'input', maxlength: 200, placeholder: 'Reason (required)' }); const err = el('span', { class: 'error' });
  const m = openModal({ title: 'Cancel ' + row.return_no + '?', content: [
    el('p', {}, 'The return stays in the records, marked as cancelled. The system will:'),
    el('ul', { style: 'margin:0 0 var(--s3);padding-left:var(--s5)' }, el('li', {}, 'take the sellable items out of stock again (only if they are still in stock)'),
      Number(row.due_adjustment) > 0 ? el('li', {}, 'put ' + formatBDT(row.due_adjustment) + ' back on the customer’s due') : null),
    Number(row.refund_amount) > 0 ? el('p', { class: 'error' }, 'The refund already given (' + formatBDT(row.refund_amount) + ') is NOT taken back by the system. Ask the customer for it yourself.') : null,
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Reason'), reason, err)] });
  const go = el('button', { class: 'btn btn-danger', type: 'button' }, 'Cancel this return');
  go.addEventListener('click', async () => {
    err.textContent = ''; const c = R.validateVoid(reason.value); if (!c.ok) { err.textContent = c.error; return; }
    go.disabled = true; const r = await rpc('void_return', { p_return_id: row.id, p_reason: c.value }); go.disabled = false;
    if (!r.ok) { err.textContent = r.networkError ? 'Cannot reach the server. Nothing was changed.' : (r.error || 'Could not cancel.'); return; }
    m.close(); receiptModal.close(); toast('Return cancelled', 'ok'); load();
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Keep return'), go);
}

/* ---------- Export PDF ---------- */
async function exportPdf(btn) {
  btn.disabled = true; btn.textContent = 'Preparing…';
  const all = []; let page = 1;
  while (true) { const r = await get(R.buildReturnsQuery({ ...view, page, pageSize: 1000 }, todayDhaka())); if (!r.ok) { toast('Could not prepare the PDF.', 'error'); break; } all.push(...r.data); if (r.data.length < 1000 || all.length >= 5000) break; page++; }
  btn.disabled = false; btn.textContent = 'Export PDF';
  exportListPdf({ title: 'Returns', subtitle: R.filterSummary(view, todayDhaka()), shopName: shop.shop_name || '', rows: all, columns: [
    { key: 'return_no', label: 'Return' }, { key: 'return_date', label: 'Date', format: v => formatDate(v) }, { key: 'invoice_no', label: 'Invoice', format: v => v || '' }, { key: 'customer_name', label: 'Customer' },
    { key: 'items_text', label: 'Items', format: v => v || '' }, { key: 'total', label: 'Value', num: true, format: v => formatBDT(v) },
    { key: 'due_adjustment', label: 'Due reduced', num: true, format: v => (Number(v) ? formatBDT(v) : '') }, { key: 'refund_amount', label: 'Refund', num: true, format: v => (Number(v) ? formatBDT(v) : '') },
    { key: 'status', label: 'Status', format: v => (v === 'voided' ? 'Cancelled' : 'Completed') }] });
}

function sel(opts, value, onChange, label) { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; }

async function init() {
  const ctx = await boot('returns');
  if (!ctx) return;
  shop = ctx.shop || {};
  const page = document.querySelector('.page'); page.textContent = '';
  const pdfBtn = el('button', { class: 'btn', type: 'button' }, 'Export PDF'); pdfBtn.addEventListener('click', () => exportPdf(pdfBtn));
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Returns'), el('div', { class: 'btn-row' }, pdfBtn, el('a', { class: 'btn btn-primary', href: './return-new.html' }, '+ New return'))));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'The returns list needs a connection for now.'));
  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search return no., invoice or customer', autocomplete: 'off', 'aria-label': 'Search returns' });
  q.addEventListener('input', () => { view.q = q.value; clearTimeout(debounce); debounce = setTimeout(reset, 300); });
  presetSel = sel(Object.entries(R.PRESETS), view.preset, v => { view.preset = v; reset(); }, 'Date');
  const status = sel(Object.entries(R.STATUS), view.status, v => { view.status = v; reset(); }, 'Status');
  const dmg = el('input', { type: 'checkbox', id: 'dmg' }); dmg.addEventListener('change', () => { view.damaged = dmg.checked; reset(); });
  const from = el('input', { class: 'input', type: 'date', 'aria-label': 'From date' }), to = el('input', { class: 'input', type: 'date', 'aria-label': 'To date' });
  const custom = () => { view.preset = 'custom'; presetSel.value = 'custom'; view.from = from.value; view.to = to.value; reset(); };
  from.addEventListener('change', custom); to.addEventListener('change', custom);
  const clear = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { Object.assign(view, { q: '', preset: 'all', from: '', to: '', status: 'all', damaged: false, page: 1 }); q.value = ''; presetSel.value = 'all'; status.value = 'all'; dmg.checked = false; from.value = ''; to.value = ''; load(); } }, 'Clear filters');
  const more = el('details', { style: 'margin-bottom:var(--s3)' }, el('summary', { style: 'cursor:pointer;min-height:var(--tap);display:flex;align-items:center' }, 'More filters'),
    el('div', { class: 'toolbar' }, el('label', { style: 'display:flex;gap:var(--s2);align-items:center' }, dmg, 'Only returns with damaged items'), el('label', { class: 'muted' }, 'From ', from), el('label', { class: 'muted' }, 'to ', to), clear));
  summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); box = el('div', {}); pager = el('div', { class: 'pagination' });
  page.append(statCards('returns'), el('div', { class: 'toolbar' }, q, presetSel, status), more, summary, box, pager);
  await load();
}
init();
