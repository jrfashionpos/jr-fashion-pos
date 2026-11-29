/*
FILE: public/js/modules/products.js
PURPOSE: Products list: search (name / code / barcode, scanner friendly), filters, sort, 25/50/100 paging,
         desktop table + phone cards, Edit / View / Print, Export PDF. Text only - no images.
         Data comes from the product_list view (no cost columns). Rules: products-logic.js.
STATUS: written (Task 10)  (real label printing = Task 11)
*/
import { boot } from '../core/app.js';
import { deleteButton } from './delete-record.js';
import { statCards } from '../core/stat-cards.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { scanField } from '../core/scanner.js';
import { barcodeSvg } from '../core/barcode.js';
import { exportListPdf } from '../core/export.js';
import { openLabelDialog } from '../core/print.js';
import { formatBDT, formatDateTime } from '../core/format.js';
import * as L from './products-logic.js';

const view = { q: '', show: 'all', category: '', from: '', to: '', sort: 'newest', page: 1, pageSize: 25 };
let rows = [], total = 0, seq = 0, shop = {}, categories = [];
let listBox, summary, pager, searchInput, debounce;

const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };

/* ---------- loading ---------- */
async function load() {
  const my = ++seq;
  summary.textContent = 'Loading…';
  const r = await get(L.buildQuery(view), { Prefer: 'count=exact' });
  if (my !== seq) return null;
  if (!r.ok) { rows = []; total = 0; listBox.textContent = ''; listBox.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load products'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); summary.textContent = ''; pager.textContent = ''; return null; }
  rows = r.data || [];
  total = L.parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && view.page > 1) { view.page = L.pageInfo(total, view.page, view.pageSize).page; return load(); }
  render();
  return rows;
}

function resetAndLoad() { view.page = 1; return load(); }

/* ---------- render ---------- */
const stockBadge = r => {
  const k = L.stockBadge(r);
  return el('span', { class: 'badge ' + (k === 'out' ? 'badge-danger' : k === 'low' ? 'badge-warn' : '') }, L.fmtQty(r.stock) + (k === 'out' ? ' · Out' : k === 'low' ? ' · Low' : ''));
};
const statusBadge = r => el('span', { class: 'badge ' + (r.status === 'active' ? 'badge-ok' : '') }, r.status === 'active' ? 'Active' : 'Inactive');

function actions(r) {
  return el('div', { class: 'btn-row' },
    el('a', { class: 'btn btn-sm', href: './product-form.html?id=' + r.id }, 'Edit'),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openView(r) }, 'View'),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openPrint(r) }, 'Print'),
    deleteButton('product', r, load));
}

function render() {
  const info = L.pageInfo(total, view.page, view.pageSize);
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total} product${total === 1 ? '' : 's'}` : '';
  listBox.textContent = '';
  if (!rows.length) {
    const filtered = view.q || view.show !== 'all' || view.category || view.from || view.to;
    listBox.append(el('div', { class: 'empty' }, el('strong', {}, filtered ? 'No products match' : 'No products yet'),
      filtered ? 'Try a different search or clear the filters.' : 'Add your first product to see it here.'));
    pager.textContent = ''; return;
  }
  listBox.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Product', 'Code', 'Barcode', 'Category'].map(h => el('th', {}, h)), el('th', { class: 'num' }, 'Price'), el('th', { class: 'num' }, 'Stock'), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(r => el('tr', {},
        el('td', { style: 'white-space:normal;min-width:160px' }, r.name), el('td', { class: 'mono' }, r.product_code), el('td', { class: 'mono' }, r.barcode),
        el('td', {}, r.category_name || '—'), el('td', { class: 'num' }, formatBDT(r.selling_price)), el('td', { class: 'num' }, stockBadge(r)),
        el('td', {}, statusBadge(r)), el('td', {}, actions(r)))))))),
    el('div', { class: 'only-phone' }, rows.map(r => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title' }, r.name), statusBadge(r)),
      el('div', { class: 'row muted' }, el('span', { class: 'mono' }, r.product_code + ' · ' + r.barcode)),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, r.category_name || 'Uncategorized'), el('strong', {}, formatBDT(r.selling_price))),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Stock'), stockBadge(r)),
      actions(r)))));
  renderPager(info);
}

function renderPager(info) {
  pager.textContent = '';
  const size = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Rows per page' }, L.PAGE_SIZES.map(n => el('option', { value: n }, n + ' per page')));
  size.value = String(view.pageSize);
  size.addEventListener('change', () => { view.pageSize = Number(size.value); resetAndLoad(); });
  const go = p => { view.page = p; load(); window.scrollTo({ top: 0 }); };
  pager.append(size, el('div', { class: 'pages' },
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page <= 1, onclick: () => go(info.page - 1) }, '‹ Prev'),
    el('span', { style: 'padding:0 var(--s2);align-self:center' }, `Page ${info.page} of ${info.pages}`),
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page >= info.pages, onclick: () => go(info.page + 1) }, 'Next ›')));
}

/* ---------- View ---------- */
async function openView(r) {
  const dl = (k, v) => [el('dt', { class: 'muted' }, k), el('dd', { style: 'margin:0 0 var(--s2)' }, v)];
  const svg = barcodeSvg(r.barcode);
  const hist = el('div', { class: 'muted' }, 'Loading stock history…');
  const m = openModal({ title: r.name, content: [
    el('dl', { style: 'margin:0' },
      ...dl('Product code', el('span', { class: 'mono' }, r.product_code)), ...dl('Category', r.category_name || 'Uncategorized'),
      ...dl('Selling price', formatBDT(r.selling_price)), ...dl('Current stock', stockBadge(r)), ...dl('Low stock alert', L.fmtQty(r.low_stock_alert)),
      ...dl('Status', statusBadge(r)), ...dl('Description', r.description || '—'),
      ...dl('Created', formatDateTime(r.created_at)), ...dl('Updated', formatDateTime(r.updated_at))),
    el('div', { style: 'max-width:360px;margin:var(--s3) 0' }, svg || '', el('div', { class: 'mono', style: 'text-align:center' }, r.barcode)),
    el('h3', {}, 'Stock history'), hist] });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'), el('a', { class: 'btn btn-primary', href: './product-form.html?id=' + r.id }, 'Edit'));
  const h = await get(`/rest/v1/stock_movements?select=movement_type,qty_change,note,created_at&product_id=eq.${r.id}&order=created_at.desc&limit=20`);
  hist.textContent = '';
  if (!h.ok) { hist.textContent = 'Could not load stock history.'; return; }
  if (!h.data.length) { hist.textContent = 'No stock movements yet.'; return; }
  hist.append(el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
    el('thead', {}, el('tr', {}, el('th', {}, 'When'), el('th', {}, 'Type'), el('th', { class: 'num' }, 'Qty'))),
    el('tbody', {}, h.data.map(x => el('tr', {}, el('td', {}, formatDateTime(x.created_at)), el('td', {}, L.MOVEMENT_LABELS[x.movement_type] || x.movement_type),
      el('td', { class: 'num' }, (x.qty_change > 0 ? '+' : '') + L.fmtQty(x.qty_change))))))));
}

/* ---------- Print label (preview, copies, Bluetooth or browser print) ---------- */
function openPrint(r) { openLabelDialog({ name: r.name, barcode: r.barcode, sellingPrice: r.selling_price, shop }); }

/* ---------- Export PDF (all rows matching the filters) ---------- */
async function exportPdf(btn) {
  btn.disabled = true; btn.textContent = 'Preparing…';
  const all = []; let page = 1, truncated = false;
  while (true) {
    const r = await get(L.buildQuery({ ...view, page, pageSize: 1000 }));
    if (!r.ok) { toast('Could not prepare the PDF.', 'error'); btn.disabled = false; btn.textContent = 'Export PDF'; return; }
    all.push(...r.data);
    if (r.data.length < 1000) break;
    if (all.length >= 5000) { truncated = true; break; }
    page++;
  }
  btn.disabled = false; btn.textContent = 'Export PDF';
  if (truncated) toast('Showing the first 5000 products only.', 'error');
  const parts = [];
  if (view.show !== 'all') parts.push(L.SHOW[view.show]);
  if (view.category) parts.push('Category: ' + (view.category === 'none' ? 'Uncategorized' : (categories.find(c => c.id === view.category) || {}).name));
  if (view.from || view.to) parts.push('Added: ' + (view.from || '…') + ' to ' + (view.to || '…'));
  if (L.sanitizeSearch(view.q)) parts.push('Search: "' + L.sanitizeSearch(view.q) + '"');
  exportListPdf({ title: 'Products', subtitle: parts.join('  ·  '), shopName: shop.shop_name || '', rows: all,
    columns: [{ key: 'name', label: 'Product' }, { key: 'product_code', label: 'Code' }, { key: 'barcode', label: 'Barcode' },
      { key: 'category_name', label: 'Category', format: v => v || '' }, { key: 'selling_price', label: 'Price', num: true, format: v => formatBDT(v) },
      { key: 'stock', label: 'Stock', num: true, format: v => L.fmtQty(v) }, { key: 'status', label: 'Status', format: v => (v === 'active' ? 'Active' : 'Inactive') }] });
}

/* ---------- scanner / old barcode ---------- */
async function onEnter() {
  clearTimeout(debounce);
  view.page = 1;
  const list = await load();
  if (!list) return;
  const hit = L.exactMatch(list, view.q);
  if (hit) { openView(hit); searchInput.select(); return; }
  const q = L.sanitizeSearch(view.q);
  if (!list.length && q) {
    const h = await get('/rest/v1/product_barcode_history?select=product_id&old_barcode=ilike.' + encodeURIComponent(q.replace(/_/g, '\\_')) + '&limit=1');
    if (h.ok && h.data[0]) {
      const p = await get(L.buildQuery({ pageSize: 25 }) + '&id=eq.' + h.data[0].product_id);
      if (p.ok && p.data[0]) { toast('That was an OLD barcode of this product. Replace the label.', 'error'); openView(p.data[0]); }
    }
  }
}

/* ---------- page ---------- */
async function init() {
  const ctx = await boot('products');
  if (!ctx) return;
  shop = ctx.shop || {};
  const page = document.querySelector('.page');
  page.textContent = '';
  const pdfBtn = el('button', { class: 'btn', type: 'button' }, 'Export PDF');
  pdfBtn.addEventListener('click', () => exportPdf(pdfBtn));
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Products'),
    el('div', { class: 'btn-row' }, pdfBtn, el('a', { class: 'btn btn-primary', href: './product-form.html' }, '+ Add product'))));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'The product list needs a connection for now.'));

  const cr = await get('/rest/v1/categories?select=id,name&order=name.asc');
  categories = cr.ok ? cr.data : [];

  searchInput = el('input', { class: 'input', type: 'search', placeholder: 'Search name, code or scan barcode', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search products' });
  searchInput.addEventListener('input', () => { view.q = searchInput.value; clearTimeout(debounce); debounce = setTimeout(resetAndLoad, 300); });
  searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });

  const sel = (opts, value, onChange, label) => { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; };
  const show = sel(Object.entries(L.SHOW), view.show, v => { view.show = v; resetAndLoad(); }, 'Show');
  const sort = sel(Object.entries(L.SORTS).map(([k, s]) => [k, s.label]), view.sort, v => { view.sort = v; resetAndLoad(); }, 'Sort');
  const cat = sel([['', 'All categories'], ['none', 'Uncategorized'], ...categories.map(c => [c.id, c.name])], '', v => { view.category = v; resetAndLoad(); }, 'Category');
  const from = el('input', { class: 'input', type: 'date', 'aria-label': 'Added from' }); const to = el('input', { class: 'input', type: 'date', 'aria-label': 'Added to' });
  from.addEventListener('change', () => { view.from = from.value; resetAndLoad(); }); to.addEventListener('change', () => { view.to = to.value; resetAndLoad(); });
  const clear = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { Object.assign(view, { q: '', show: 'all', category: '', from: '', to: '', sort: 'newest', page: 1 }); searchInput.value = ''; show.value = 'all'; sort.value = 'newest'; cat.value = ''; from.value = ''; to.value = ''; load(); } }, 'Clear filters');
  const more = el('details', { style: 'margin-bottom:var(--s3)' }, el('summary', { style: 'cursor:pointer;min-height:var(--tap);display:flex;align-items:center' }, 'More filters'),
    el('div', { class: 'toolbar' }, cat, el('label', { class: 'muted' }, 'Added from ', from), el('label', { class: 'muted' }, 'to ', to), clear));

  summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); listBox = el('div', {}); pager = el('div', { class: 'pagination' });
  page.append(statCards('products'), el('div', { class: 'toolbar' }, scanField(searchInput, { title: 'Scan a product' }), show, sort), more, summary, listBox, pager);
  if (matchMedia('(min-width: 900px)').matches) searchInput.focus();
  await load();
}
init();
