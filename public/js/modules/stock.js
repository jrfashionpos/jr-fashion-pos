/*
FILE: public/js/modules/stock.js
PURPOSE: Stock Management: Overview (current stock, filters, Stock In / Count adjustment / Damage) and
         History (ledger with running balance, filters by product / type / date). Export PDF on both.
         Stock is never edited - each action adds a movement through a database function. Rules: stock-logic.js.
STATUS: written (Task 12)
*/
import { boot } from '../core/app.js';
import { statCards } from '../core/stat-cards.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { scanField } from '../core/scanner.js';
import { exportListPdf } from '../core/export.js';
import { formatDateTime } from '../core/format.js';
import * as P from './products-logic.js';
import * as S from './stock-logic.js';

const ov = { q: '', show: 'all', category: '', from: '', to: '', sort: 'name_asc', page: 1, pageSize: 25 };
const hv = { productId: '', productLabel: '', type: '', from: '', to: '', page: 1, pageSize: 50 };
let tab = 'overview', shop = {}, seq = 0, rows = [], total = 0;
let box, summary, pager, debounce, tabBar, toolbarBox;
const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };

/* ---------- load / render ---------- */
async function load() {
  const my = ++seq;
  summary.textContent = 'Loading…';
  const view = tab === 'overview' ? ov : hv;
  const q = tab === 'overview' ? P.buildQuery(ov) : S.buildHistoryQuery(hv);
  const r = await get(q, { Prefer: 'count=exact' });
  if (my !== seq) return;
  if (!r.ok) { rows = []; total = 0; box.textContent = ''; pager.textContent = ''; summary.textContent = '';
    box.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); return; }
  rows = r.data || []; total = P.parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && view.page > 1) { view.page = P.pageInfo(total, view.page, view.pageSize).page; return load(); }
  render();
}
const reset = () => { (tab === 'overview' ? ov : hv).page = 1; return load(); };

const stockBadge = r => { const k = P.stockBadge(r); return el('span', { class: 'badge ' + (k === 'out' ? 'badge-danger' : k === 'low' ? 'badge-warn' : '') }, P.fmtQty(r.stock) + (k === 'out' ? ' · Out' : k === 'low' ? ' · Low' : '')); };

function rowActions(r) {
  return el('div', { class: 'btn-row' },
    el('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => openForm('in', r) }, 'Stock In'),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openForm('adjust', r) }, 'Count'),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openForm('damage', r) }, 'Damage'),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { hv.productId = r.id; hv.productLabel = r.name; hv.page = 1; setTab('history'); } }, 'History'));
}

function render() {
  const view = tab === 'overview' ? ov : hv;
  const info = P.pageInfo(total, view.page, view.pageSize);
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total}` : '';
  box.textContent = '';
  if (!rows.length) { box.append(el('div', { class: 'empty' }, el('strong', {}, tab === 'overview' ? 'No products found' : 'No stock movements found'), 'Try different filters.')); pager.textContent = ''; return; }
  if (tab === 'overview') renderOverview(); else renderHistory();
  renderPager(info, view);
}

function renderOverview() {
  box.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Product', 'Code', 'Barcode'].map(h => el('th', {}, h)), el('th', { class: 'num' }, 'Stock'), el('th', { class: 'num' }, 'Low at'), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(r => el('tr', {}, el('td', { style: 'white-space:normal;min-width:160px' }, r.name), el('td', { class: 'mono' }, r.product_code), el('td', { class: 'mono' }, r.barcode),
        el('td', { class: 'num' }, stockBadge(r)), el('td', { class: 'num' }, P.fmtQty(r.low_stock_alert)),
        el('td', {}, el('span', { class: 'badge ' + (r.status === 'active' ? 'badge-ok' : '') }, r.status === 'active' ? 'Active' : 'Inactive')), el('td', {}, rowActions(r)))))))),
    el('div', { class: 'only-phone' }, rows.map(r => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title' }, r.name), stockBadge(r)),
      el('div', { class: 'row muted' }, el('span', { class: 'mono' }, r.product_code + ' · ' + r.barcode)),
      rowActions(r)))));
}

function qtyCell(x) { const s = S.splitQty(x.qty_change); return [s.in === null ? '' : '+' + P.fmtQty(s.in), s.out === null ? '' : '−' + P.fmtQty(s.out)]; }
function renderHistory() {
  box.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['When', 'Product', 'Type', 'Reference / note'].map(h => el('th', {}, h)), el('th', { class: 'num' }, 'In'), el('th', { class: 'num' }, 'Out'), el('th', { class: 'num' }, 'Balance'))),
      el('tbody', {}, rows.map(x => { const [i, o] = qtyCell(x); return el('tr', {}, el('td', {}, formatDateTime(x.created_at)),
        el('td', { style: 'white-space:normal' }, x.product_name + ' (' + x.product_code + ')'), el('td', {}, P.MOVEMENT_LABELS[x.movement_type] || x.movement_type),
        el('td', { style: 'white-space:normal;max-width:280px' }, [x.reference, x.note].filter(Boolean).join(' · ')), el('td', { class: 'num' }, i), el('td', { class: 'num' }, o), el('td', { class: 'num' }, P.fmtQty(x.balance))); }))))),
    el('div', { class: 'only-phone' }, rows.map(x => { const [i, o] = qtyCell(x); return el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title' }, x.product_name), el('strong', {}, i || o)),
      el('div', { class: 'row muted' }, el('span', {}, P.MOVEMENT_LABELS[x.movement_type] || x.movement_type), el('span', {}, 'Balance ' + P.fmtQty(x.balance))),
      el('div', { class: 'muted' }, formatDateTime(x.created_at)), (x.reference || x.note) ? el('div', {}, [x.reference, x.note].filter(Boolean).join(' · ')) : null); })));
}

function renderPager(info, view) {
  pager.textContent = '';
  const size = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Rows per page' }, P.PAGE_SIZES.map(n => el('option', { value: n }, n + ' per page')));
  size.value = String(view.pageSize);
  size.addEventListener('change', () => { view.pageSize = Number(size.value); reset(); });
  const go = p => { view.page = p; load(); window.scrollTo({ top: 0 }); };
  pager.append(size, el('div', { class: 'pages' },
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page <= 1, onclick: () => go(info.page - 1) }, '‹ Prev'),
    el('span', { style: 'padding:0 var(--s2);align-self:center' }, `Page ${info.page} of ${info.pages}`),
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page >= info.pages, onclick: () => go(info.page + 1) }, 'Next ›')));
}

/* ---------- forms: Stock In / Count / Damage ---------- */
function openForm(kind, r) {
  const today = S.todayDhaka();
  const cfg = {
    in:     { title: 'Stock In', fn: 'stock_in', reasons: S.IN_REASONS, qtyLabel: 'Quantity to add', save: 'Add stock' },
    adjust: { title: 'Count adjustment', fn: 'adjust_stock', reasons: S.ADJUST_REASONS, qtyLabel: 'Actual quantity counted', save: 'Save count' },
    damage: { title: 'Damaged / lost', fn: 'damage_stock', reasons: S.DAMAGE_REASONS, qtyLabel: 'Quantity to remove', save: 'Remove stock' },
  }[kind];
  const input = (o = {}) => el('input', { class: 'input', autocomplete: 'off', ...o });
  const f = (label, node, err, help) => el('div', { class: 'field' }, el('label', { class: 'label' }, label), node, help ? el('span', { class: 'help' }, help) : null, err);
  const qty = input({ inputmode: 'numeric' }); const qtyErr = el('span', { class: 'error' });
  const reason = el('select', { class: 'select' }, el('option', { value: '' }, 'Choose…'), cfg.reasons.map(x => el('option', { value: x }, x))); const reasonErr = el('span', { class: 'error' });
  const ref = input({ maxlength: 60 }); const refErr = el('span', { class: 'error' });
  const note = input({ maxlength: 200 }); const noteErr = el('span', { class: 'error' });
  const date = input({ type: 'date', max: today }); date.value = today; const dateErr = el('span', { class: 'error' });
  const hint = el('p', { class: 'muted', style: 'margin:0 0 var(--s3)' }, '');
  const cur = Number(r.stock);
  if (kind === 'adjust') qty.addEventListener('input', () => { const c = S.parseQty(qty.value, { allowZero: true }); hint.textContent = c.ok ? 'Difference: ' + (c.value - cur > 0 ? '+' : '') + (c.value - cur) : ''; });

  const m = openModal({ title: cfg.title + ' — ' + r.name, content: [
    el('p', { class: 'muted' }, 'Current stock: ', el('strong', {}, P.fmtQty(cur))),
    f(cfg.qtyLabel, qty, qtyErr), kind === 'adjust' ? hint : null,
    f('Reason', reason, reasonErr), f('Reference (optional)', ref, refErr, 'Example: supplier invoice or count sheet number.'),
    f('Note (optional)', note, noteErr), f('Date', date, dateErr)] });

  const save = el('button', { class: 'btn btn-primary', type: 'button' }, cfg.save);
  save.addEventListener('click', async () => {
    [qtyErr, reasonErr, refErr, noteErr, dateErr].forEach(e => { e.textContent = ''; });
    const raw = { qty: qty.value, counted: qty.value, reason: reason.value, reference: ref.value, note: note.value, date: date.value };
    const res = kind === 'in' ? S.validateStockIn(raw, { today }) : kind === 'adjust' ? S.validateAdjust(raw, { current: cur, today }) : S.validateDamage(raw, { current: cur, today });
    if (!res.ok) { const E = res.errors; qtyErr.textContent = E.qty || E.counted || ''; reasonErr.textContent = E.reason || ''; refErr.textContent = E.reference || ''; noteErr.textContent = E.note || ''; dateErr.textContent = E.date || ''; return; }
    const v = res.values; save.disabled = true;
    const args = kind === 'in' ? { p_product_id: r.id, p_qty: v.qty, p_reference: v.reference, p_note: v.note, p_date: v.date }
      : kind === 'adjust' ? { p_product_id: r.id, p_counted: v.counted, p_note: v.note, p_reference: v.reference, p_date: v.date }
      : { p_product_id: r.id, p_qty: v.qty, p_note: v.note, p_reference: v.reference, p_date: v.date };
    const out = await rpc(cfg.fn, args);
    save.disabled = false;
    if (!out.ok) { qtyErr.textContent = out.networkError ? 'Cannot reach the server. Nothing was saved.' : (out.error || 'Could not save.'); return; }
    m.close(); toast(`Stock updated: ${P.fmtQty(out.data.stock_before)} → ${P.fmtQty(out.data.stock_after)}`, 'ok'); load();
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), save);
}

/* ---------- Export PDF ---------- */
async function exportPdf(btn) {
  btn.disabled = true; btn.textContent = 'Preparing…';
  const all = []; let page = 1;
  while (true) {
    const r = await get(tab === 'overview' ? P.buildQuery({ ...ov, page, pageSize: 1000 }) : S.buildHistoryQuery({ ...hv, page, pageSize: 1000 }));
    if (!r.ok) { toast('Could not prepare the PDF.', 'error'); break; }
    all.push(...r.data); if (r.data.length < 1000 || all.length >= 5000) break; page++;
  }
  btn.disabled = false; btn.textContent = 'Export PDF';
  if (tab === 'overview') {
    const parts = []; if (ov.show !== 'all') parts.push(P.SHOW[ov.show]); if (P.sanitizeSearch(ov.q)) parts.push('Search: "' + P.sanitizeSearch(ov.q) + '"');
    exportListPdf({ title: 'Stock', subtitle: parts.join('  ·  '), shopName: shop.shop_name || '', rows: all, columns: [
      { key: 'name', label: 'Product' }, { key: 'product_code', label: 'Code' }, { key: 'barcode', label: 'Barcode' },
      { key: 'stock', label: 'Stock', num: true, format: v => P.fmtQty(v) }, { key: 'low_stock_alert', label: 'Low at', num: true, format: v => P.fmtQty(v) },
      { key: 'status', label: 'Status', format: v => (v === 'active' ? 'Active' : 'Inactive') }] });
  } else {
    const parts = []; if (hv.productId) parts.push('Product: ' + hv.productLabel); if (hv.type) parts.push(P.MOVEMENT_LABELS[hv.type]); if (hv.from || hv.to) parts.push((hv.from || '…') + ' to ' + (hv.to || '…'));
    exportListPdf({ title: 'Stock history', subtitle: parts.join('  ·  '), shopName: shop.shop_name || '', rows: all, columns: [
      { key: 'created_at', label: 'When', format: v => formatDateTime(v) }, { key: 'product_name', label: 'Product' }, { key: 'product_code', label: 'Code' },
      { key: 'movement_type', label: 'Type', format: v => P.MOVEMENT_LABELS[v] || v }, { key: 'reference', label: 'Reference', format: (v, x) => [v, x.note].filter(Boolean).join(' · ') },
      { key: 'qty_change', label: 'In', num: true, format: v => (S.splitQty(v).in === null ? '' : '+' + P.fmtQty(S.splitQty(v).in)) },
      { key: 'qty_change', label: 'Out', num: true, format: v => (S.splitQty(v).out === null ? '' : '−' + P.fmtQty(S.splitQty(v).out)) },
      { key: 'balance', label: 'Balance', num: true, format: v => P.fmtQty(v) }] });
  }
}

/* ---------- tabs + toolbars ---------- */
function setTab(t) {
  tab = t; seq++;
  tabBar.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
  buildToolbar(); load();
}

function sel(opts, value, onChange, label) { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; }

function buildToolbar() {
  toolbarBox.textContent = '';
  if (tab === 'overview') {
    const q = el('input', { class: 'input', type: 'search', placeholder: 'Search name, code or scan barcode', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search products' });
    q.value = ov.q;
    q.addEventListener('input', () => { ov.q = q.value; clearTimeout(debounce); debounce = setTimeout(reset, 300); });
    toolbarBox.append(el('div', { class: 'toolbar' }, scanField(q, { title: 'Scan a product' }),
      sel(Object.entries(P.SHOW).filter(([k]) => k !== 'inactive'), ov.show, v => { ov.show = v; reset(); }, 'Show'),
      sel(['name_asc', 'stock_asc', 'stock_desc', 'code_asc', 'newest'].map(k => [k, P.SORTS[k].label]), ov.sort, v => { ov.sort = v; reset(); }, 'Sort')));
  } else {
    const type = sel([['', 'All movement types'], ...Object.entries(P.MOVEMENT_LABELS)], hv.type, v => { hv.type = v; reset(); }, 'Movement type');
    const from = el('input', { class: 'input', type: 'date', 'aria-label': 'From date' }); from.value = hv.from; from.addEventListener('change', () => { hv.from = from.value; reset(); });
    const to = el('input', { class: 'input', type: 'date', 'aria-label': 'To date' }); to.value = hv.to; to.addEventListener('change', () => { hv.to = to.value; reset(); });
    const chip = hv.productId ? el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { hv.productId = ''; hv.productLabel = ''; buildToolbar(); reset(); } }, 'Product: ' + hv.productLabel + '  ✕') : null;
    toolbarBox.append(el('div', { class: 'toolbar' }, chip, type, el('label', { class: 'muted' }, 'From ', from), el('label', { class: 'muted' }, 'to ', to)));
  }
}

async function init() {
  const ctx = await boot('stock');
  if (!ctx) return;
  shop = ctx.shop || {};
  const page = document.querySelector('.page');
  page.textContent = '';
  const pdfBtn = el('button', { class: 'btn', type: 'button' }, 'Export PDF'); pdfBtn.addEventListener('click', () => exportPdf(pdfBtn));
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Stock Management'), pdfBtn));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Stock can be changed only while online.'));
  tabBar = el('div', { class: 'tabs', style: 'display:flex;gap:var(--s2);margin-bottom:var(--s3)' },
    el('button', { class: 'btn', type: 'button', 'data-tab': 'overview', 'aria-pressed': 'true', onclick: () => setTab('overview') }, 'Overview'),
    el('button', { class: 'btn', type: 'button', 'data-tab': 'history', 'aria-pressed': 'false', onclick: () => setTab('history') }, 'History'));
  toolbarBox = el('div', {}); summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); box = el('div', {}); pager = el('div', { class: 'pagination' });
  page.append(statCards('stock'), tabBar, toolbarBox, summary, box, pager);
  buildToolbar(); await load();
}
init();
