/*
FILE: public/js/modules/suppliers.js
PURPOSE: Suppliers list: search, filters (with payable / active / inactive), sort, 25/50/100 paging,
         Add, Edit, View, Export PDF. (Paying a supplier = Due Management, next phase.) Rules: suppliers-logic.js.
STATUS: written (Task 19)
*/
import { boot } from '../core/app.js';
import { statCards } from '../core/stat-cards.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDate } from '../core/format.js';
import { parseContentRange, pageInfo, PAGE_SIZES } from './products-logic.js';
import { openSupplierForm } from './supplier-form.js';
import * as S from './suppliers-logic.js';

const view = { q: '', show: 'all', sort: 'name_asc', page: 1, pageSize: 25 };
let rows = [], total = 0, seq = 0, shop = {}, box, summary, pager, debounce;
const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };

async function load() {
  const my = ++seq; summary.textContent = 'Loading…';
  const r = await get(S.buildSuppliersQuery(view), { Prefer: 'count=exact' });
  if (my !== seq) return;
  if (!r.ok) { rows = []; total = 0; box.textContent = ''; pager.textContent = ''; summary.textContent = '';
    box.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load suppliers'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); return; }
  rows = r.data || []; total = parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && view.page > 1) { view.page = pageInfo(total, view.page, view.pageSize).page; return load(); }
  render();
}
const reset = () => { view.page = 1; return load(); };
const actions = s => el('div', { class: 'btn-row' }, el('a', { class: 'btn btn-sm', href: './supplier.html?id=' + s.id }, 'View'),
  el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openSupplierForm({ supplier: s, onSaved: load }) }, 'Edit'));
const dueCell = s => (S.hasDue(s) ? el('strong', { class: 'error' }, formatBDT(s.due)) : el('span', { class: 'muted' }, Number(s.due) < 0 ? 'Advance ' + formatBDT(-s.due) : '—'));
const statusBadge = s => el('span', { class: 'badge ' + (s.status === 'active' ? 'badge-ok' : '') }, s.status === 'active' ? 'Active' : 'Inactive');

function render() {
  const info = pageInfo(total, view.page, view.pageSize);
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total} supplier${total === 1 ? '' : 's'}` : '';
  box.textContent = '';
  if (!rows.length) { const f = view.q || view.show !== 'all'; box.append(el('div', { class: 'empty' }, el('strong', {}, f ? 'No suppliers match' : 'No suppliers yet'), f ? 'Try a different search.' : 'Add the people you buy stock from.')); pager.textContent = ''; return; }
  box.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Name', 'Phone'].map(h => el('th', {}, h)), el('th', { class: 'num' }, 'Total purchases'), el('th', { class: 'num' }, 'Paid'), el('th', { class: 'num' }, 'Current due'), el('th', {}, 'Last purchase'), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(s => el('tr', {}, el('td', { style: 'white-space:normal' }, s.name), el('td', { class: 'mono' }, s.mobile || '—'), el('td', { class: 'num' }, formatBDT(s.total_purchase)),
        el('td', { class: 'num' }, formatBDT(s.paid)), el('td', { class: 'num' }, dueCell(s)), el('td', {}, s.last_purchase ? formatDate(s.last_purchase) : '—'), el('td', {}, statusBadge(s)), el('td', {}, actions(s)))))))),
    el('div', { class: 'only-phone' }, rows.map(s => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title' }, s.name), statusBadge(s)),
      el('div', { class: 'row muted' }, el('span', { class: 'mono' }, s.mobile || 'No phone'), el('span', {}, s.last_purchase ? 'Last ' + formatDate(s.last_purchase) : 'No purchase yet')),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Current due'), dueCell(s)), actions(s)))));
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

async function exportPdf(btn) {
  btn.disabled = true; btn.textContent = 'Preparing…';
  const all = []; let page = 1;
  while (true) { const r = await get(S.buildSuppliersQuery({ ...view, page, pageSize: 1000 })); if (!r.ok) { toast('Could not prepare the PDF.', 'error'); break; } all.push(...r.data); if (r.data.length < 1000 || all.length >= 5000) break; page++; }
  btn.disabled = false; btn.textContent = 'Export PDF';
  const parts = []; if (view.show !== 'all') parts.push(S.SHOW[view.show]); if (view.q.trim()) parts.push('Search: "' + view.q.trim() + '"');
  exportListPdf({ title: 'Suppliers', subtitle: parts.join('  ·  '), shopName: shop.shop_name || '', rows: all, columns: [
    { key: 'name', label: 'Name' }, { key: 'mobile', label: 'Phone', format: v => v || '' }, { key: 'total_purchase', label: 'Total purchases', num: true, format: v => formatBDT(v) },
    { key: 'paid', label: 'Paid', num: true, format: v => formatBDT(v) }, { key: 'due', label: 'Current due', num: true, format: v => (Number(v) ? formatBDT(v) : '') },
    { key: 'last_purchase', label: 'Last purchase', format: v => (v ? formatDate(v) : '') }, { key: 'status', label: 'Status', format: v => (v === 'active' ? 'Active' : 'Inactive') }] });
}

const sel = (opts, value, onChange, label) => { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; };

async function init() {
  const ctx = await boot('suppliers');
  if (!ctx) return;
  shop = ctx.shop || {};
  const page = document.querySelector('.page'); page.textContent = '';
  const pdfBtn = el('button', { class: 'btn', type: 'button' }, 'Export PDF'); pdfBtn.addEventListener('click', () => exportPdf(pdfBtn));
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Suppliers'), el('div', { class: 'btn-row' }, pdfBtn, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => openSupplierForm({ onSaved: load }) }, '+ Add supplier'))));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Suppliers need a connection for now.'));
  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search name or phone', autocomplete: 'off', 'aria-label': 'Search suppliers' });
  q.addEventListener('input', () => { view.q = q.value; clearTimeout(debounce); debounce = setTimeout(reset, 300); });
  summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); box = el('div', {}); pager = el('div', { class: 'pagination' });
  page.append(statCards('suppliers'), el('div', { class: 'toolbar' }, q, sel(Object.entries(S.SHOW), view.show, v => { view.show = v; reset(); }, 'Show'),
    sel(Object.entries(S.SORTS).map(([k, s]) => [k, s.label]), view.sort, v => { view.sort = v; reset(); }, 'Sort')), summary, box, pager);
  await load();
}
init();
