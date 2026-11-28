/*
FILE: public/js/modules/customers.js
PURPOSE: Customers list: search (name or mobile), filters (with due / active / inactive), sort, 25/50/100 paging,
         Add, Edit, View, Remind (WhatsApp/SMS), Export PDF. Rules: customers-logic.js.
STATUS: written (Task 18)
*/
import { boot } from '../core/app.js';
import { statCards } from '../core/stat-cards.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDateTime, timeAgo } from '../core/format.js';
import { openReminderDialog } from '../core/reminders.js';
import { parseContentRange, pageInfo, PAGE_SIZES } from './products-logic.js';
import { openCustomerForm } from './customer-form.js';
import * as C from './customers-logic.js';

const view = { q: '', show: 'all', sort: 'name_asc', page: 1, pageSize: 25 };
let rows = [], total = 0, seq = 0, shop = {}, box, summary, pager, debounce;
const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };

async function load() {
  const my = ++seq; summary.textContent = 'Loading…';
  const r = await get(C.buildCustomersQuery(view), { Prefer: 'count=exact' });
  if (my !== seq) return;
  if (!r.ok) { rows = []; total = 0; box.textContent = ''; pager.textContent = ''; summary.textContent = '';
    box.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load customers'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); return; }
  rows = r.data || []; total = parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && view.page > 1) { view.page = pageInfo(total, view.page, view.pageSize).page; return load(); }
  render();
}
const reset = () => { view.page = 1; return load(); };

async function remind(c) {
  const r = await get(`/rest/v1/sales?select=invoice_no&customer_id=eq.${c.id}&status=eq.completed&due=gt.0&order=created_at.desc&limit=4`);
  openReminderDialog({ customer: c, invoices: r.ok ? r.data.map(x => x.invoice_no) : [], shop, onLogged: load });
}

function actions(c) {
  return el('div', { class: 'btn-row' },
    el('a', { class: 'btn btn-sm', href: './customer.html?id=' + c.id }, 'View'),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openCustomerForm({ customer: c, onSaved: load }) }, 'Edit'),
    C.canRemind(c) ? el('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => remind(c) }, 'Remind') : null);
}
const dueCell = c => (C.hasDue(c) ? el('strong', { class: 'error' }, formatBDT(c.due)) : el('span', { class: 'muted' }, Number(c.due) < 0 ? 'Credit ' + formatBDT(-c.due) : '—'));
const statusBadge = c => el('span', { class: 'badge ' + (c.status === 'active' ? 'badge-ok' : '') }, c.status === 'active' ? 'Active' : 'Inactive');

function render() {
  const info = pageInfo(total, view.page, view.pageSize);
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total} customer${total === 1 ? '' : 's'}` : '';
  box.textContent = '';
  if (!rows.length) { const f = view.q || view.show !== 'all'; box.append(el('div', { class: 'empty' }, el('strong', {}, f ? 'No customers match' : 'No customers yet'), f ? 'Try a different search.' : 'Add your first customer, or choose one while selling.')); pager.textContent = ''; return; }
  box.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Name', 'Phone'].map(h => el('th', {}, h)), el('th', { class: 'num' }, 'Total purchase'), el('th', { class: 'num' }, 'Current due'), el('th', {}, 'Last purchase'), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(c => el('tr', {}, el('td', { style: 'white-space:normal' }, c.name), el('td', { class: 'mono' }, c.mobile || '—'), el('td', { class: 'num' }, formatBDT(c.total_purchase)),
        el('td', { class: 'num' }, dueCell(c)), el('td', {}, c.last_purchase ? timeAgo(c.last_purchase) : '—'), el('td', {}, statusBadge(c)), el('td', {}, actions(c)))))))),
    el('div', { class: 'only-phone' }, rows.map(c => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title' }, c.name), statusBadge(c)),
      el('div', { class: 'row muted' }, el('span', { class: 'mono' }, c.mobile || 'No mobile'), el('span', {}, c.last_purchase ? 'Bought ' + timeAgo(c.last_purchase) : 'No purchase yet')),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Current due'), dueCell(c)),
      c.last_reminder && C.hasDue(c) ? el('div', { class: 'muted' }, 'Reminder opened ' + timeAgo(c.last_reminder)) : null, actions(c)))));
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
  while (true) { const r = await get(C.buildCustomersQuery({ ...view, page, pageSize: 1000 })); if (!r.ok) { toast('Could not prepare the PDF.', 'error'); break; } all.push(...r.data); if (r.data.length < 1000 || all.length >= 5000) break; page++; }
  btn.disabled = false; btn.textContent = 'Export PDF';
  const parts = []; if (view.show !== 'all') parts.push(C.SHOW[view.show]); if (view.q.trim()) parts.push('Search: "' + view.q.trim() + '"');
  exportListPdf({ title: 'Customers', subtitle: parts.join('  ·  '), shopName: shop.shop_name || '', rows: all, columns: [
    { key: 'name', label: 'Name' }, { key: 'mobile', label: 'Phone', format: v => v || '' }, { key: 'total_purchase', label: 'Total purchase', num: true, format: v => formatBDT(v) },
    { key: 'due', label: 'Current due', num: true, format: v => (Number(v) ? formatBDT(v) : '') }, { key: 'last_purchase', label: 'Last purchase', format: v => (v ? formatDateTime(v) : '') },
    { key: 'status', label: 'Status', format: v => (v === 'active' ? 'Active' : 'Inactive') }] });
}

const sel = (opts, value, onChange, label) => { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; };

async function init() {
  const ctx = await boot('customers');
  if (!ctx) return;
  const page = document.querySelector('.page'); page.textContent = '';
  const pdfBtn = el('button', { class: 'btn', type: 'button' }, 'Export PDF'); pdfBtn.addEventListener('click', () => exportPdf(pdfBtn));
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Customers'), el('div', { class: 'btn-row' }, pdfBtn, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => openCustomerForm({ onSaved: load }) }, '+ Add customer'))));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Customers need a connection for now.'));
  const sr = await get('/rest/v1/settings?select=shop_name,reminder_template,reminder_channel&id=eq.1'); shop = sr.ok && sr.data[0] ? sr.data[0] : { shop_name: ctx.shop && ctx.shop.shop_name };

  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search name or mobile', autocomplete: 'off', 'aria-label': 'Search customers' });
  q.addEventListener('input', () => { view.q = q.value; clearTimeout(debounce); debounce = setTimeout(reset, 300); });
  summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); box = el('div', {}); pager = el('div', { class: 'pagination' });
  page.append(statCards('customers'), el('div', { class: 'toolbar' }, q, sel(Object.entries(C.SHOW), view.show, v => { view.show = v; reset(); }, 'Show'),
    sel(Object.entries(C.SORTS).map(([k, s]) => [k, s.label]), view.sort, v => { view.sort = v; reset(); }, 'Sort')), summary, box, pager);
  await load();
}
init();
