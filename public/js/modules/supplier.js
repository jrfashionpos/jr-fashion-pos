/*
FILE: public/js/modules/supplier.js
PURPOSE: Supplier page (supplier.html?id=<uuid>): summary, contact, purchase history, ledger with running balance,
         Edit, ledger PDF. Pay supplier opens the Due Management payment dialog.
STATUS: written (Task 19)
*/
import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDate } from '../core/format.js';
import { openSupplierForm } from './supplier-form.js';
import { openPaymentDialog } from './due-payment-form.js';
import * as S from './suppliers-logic.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const get = async path => { const token = await getAccessToken(); return request(path, { token }); };
let sup, shop = {}, tab = 'purchases', ledger = [], purchases = [], body, pageEl;

async function loadAll(id) {
  const [c, p, l] = await Promise.all([
    get(`/rest/v1/supplier_list?select=${S.SUPPLIER_SELECT}&id=eq.${id}`),
    get(`/rest/v1/purchases?select=id,purchase_date,total,paid,due,status,note&supplier_id=eq.${id}&order=purchase_date.desc,created_at.desc&limit=50`),
    get(`/rest/v1/supplier_ledger_history?select=id,entry_type,amount,entry_date,note,balance,created_at&supplier_id=eq.${id}&order=entry_date.desc,created_at.desc&limit=200`),
  ]);
  if (!c.ok || !c.data[0]) return false;
  sup = c.data[0]; purchases = p.ok ? p.data : []; ledger = l.ok ? S.ledgerRows(l.data) : [];
  return true;
}
const stat = (label, value, cls = '') => el('div', { class: 'stat' }, el('div', { class: 'stat-label' }, label), el('div', { class: 'stat-value ' + cls }, value));

function header() {
  pageEl.textContent = '';
  pageEl.append(
    el('div', { class: 'page-header' }, el('h1', {}, sup.name), el('div', { class: 'btn-row' }, el('a', { class: 'btn', href: './suppliers.html' }, '← Suppliers'),
      el('button', { class: 'btn', type: 'button', onclick: () => openSupplierForm({ supplier: sup, onSaved: refresh }) }, 'Edit'),
      S.hasDue(sup) ? el('button', { class: 'btn btn-primary', type: 'button', onclick: () => openPaymentDialog({ kind: 'supplier', party: sup, shop, onSaved: refresh }) }, 'Pay supplier') : null)),
    el('div', { class: 'grid cols-4', style: 'margin-bottom:var(--s4)' },
      stat('Current due', S.hasDue(sup) ? formatBDT(sup.due) : Number(sup.due) < 0 ? 'Advance ' + formatBDT(-sup.due) : '৳ 0', S.hasDue(sup) ? 'error' : ''),
      stat('Total purchases', formatBDT(sup.total_purchase)), stat('Paid', formatBDT(sup.paid)), stat('Last purchase', sup.last_purchase ? formatDate(sup.last_purchase) : '—')),
    el('div', { class: 'card', style: 'margin-bottom:var(--s4)' },
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Phone'), el('span', { class: 'mono' }, sup.mobile || '—')),
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Address'), el('span', { style: 'text-align:right' }, sup.address || '—')),
      sup.note ? el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Notes'), el('span', { style: 'text-align:right' }, sup.note)) : null,
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Status'), el('span', {}, sup.status === 'active' ? 'Active' : 'Inactive'))),
    el('div', { style: 'display:flex;gap:var(--s2);margin-bottom:var(--s3)', class: 'tabs' },
      ...[['purchases', 'Purchases'], ['ledger', 'Ledger']].map(([k, t]) => el('button', { class: 'btn', type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; header(); renderTab(); } }, t))));
  body = el('div', {}); pageEl.append(body);
}

function renderTab() {
  body.textContent = '';
  if (tab === 'purchases') {
    if (!purchases.length) return body.append(el('div', { class: 'empty' }, el('strong', {}, 'No purchases yet'), 'Purchases recorded for this supplier appear here.'));
    return body.append(
      el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Date'), el('th', { class: 'num' }, 'Total'), el('th', { class: 'num' }, 'Paid'), el('th', { class: 'num' }, 'Due'), el('th', {}, 'Status'), el('th', {}, 'Note'))),
        el('tbody', {}, purchases.map(p => el('tr', {}, el('td', {}, formatDate(p.purchase_date)), el('td', { class: 'num' }, formatBDT(p.total)), el('td', { class: 'num' }, formatBDT(p.paid)),
          el('td', { class: 'num' }, Number(p.due) > 0 ? el('span', { class: 'error' }, formatBDT(p.due)) : '—'), el('td', {}, p.status === 'voided' ? 'Cancelled' : 'Received'), el('td', {}, p.note || ''))))))),
      el('div', { class: 'only-phone' }, purchases.map(p => el('div', { class: 'list-card' },
        el('div', { class: 'row' }, el('span', { class: 'title' }, formatDate(p.purchase_date)), el('strong', {}, formatBDT(p.total))),
        el('div', { class: 'row muted' }, el('span', {}, 'Paid ' + formatBDT(p.paid)), Number(p.due) > 0 ? el('span', { class: 'error' }, 'Due ' + formatBDT(p.due)) : el('span', {}, p.status === 'voided' ? 'Cancelled' : 'Received'))))));
  }
  if (!ledger.length) return body.append(el('div', { class: 'empty' }, el('strong', {}, 'No ledger entries'), 'Opening payable, credit purchases and payments appear here.'));
  body.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Date'), el('th', {}, 'Entry'), el('th', {}, 'Note'), el('th', { class: 'num' }, 'Payable added'), el('th', { class: 'num' }, 'Paid / reduced'), el('th', { class: 'num' }, 'Balance'))),
      el('tbody', {}, ledger.map(e => el('tr', {}, el('td', {}, formatDate(e.entry_date)), el('td', {}, e.label), el('td', {}, e.note || ''), el('td', { class: 'num' }, e.debit === null ? '' : formatBDT(e.debit)),
        el('td', { class: 'num' }, e.credit === null ? '' : formatBDT(e.credit)), el('td', { class: 'num' }, formatBDT(e.balance)))))))),
    el('div', { class: 'only-phone' }, ledger.map(e => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title' }, e.label), el('strong', {}, e.debit !== null ? '+ ' + formatBDT(e.debit) : '− ' + formatBDT(e.credit))),
      el('div', { class: 'row muted' }, el('span', {}, formatDate(e.entry_date) + (e.note ? ' · ' + e.note : '')), el('span', {}, 'Balance ' + formatBDT(e.balance)))))),
    el('div', { class: 'btn-row', style: 'margin-top:var(--s3)' }, el('button', { class: 'btn', type: 'button', onclick: exportLedger }, 'Export ledger PDF')));
}

function exportLedger() {
  exportListPdf({ title: 'Supplier ledger — ' + sup.name, subtitle: (sup.mobile ? sup.mobile + '  ·  ' : '') + 'Current due ' + formatBDT(sup.due), shopName: shop.shop_name || '', rows: ledger.slice().reverse(), columns: [
    { key: 'entry_date', label: 'Date', format: v => formatDate(v) }, { key: 'label', label: 'Entry' }, { key: 'note', label: 'Note', format: v => v || '' },
    { key: 'debit', label: 'Payable added', num: true, format: v => (v === null ? '' : formatBDT(v)) }, { key: 'credit', label: 'Paid / reduced', num: true, format: v => (v === null ? '' : formatBDT(v)) },
    { key: 'balance', label: 'Balance', num: true, format: v => formatBDT(v) }] });
}

async function refresh() { if (await loadAll(sup.id)) { header(); renderTab(); } else toast('Could not reload.', 'error'); }

async function init() {
  const ctx = await boot('suppliers');
  if (!ctx) return;
  shop = ctx.shop || {};
  pageEl = document.querySelector('.page'); pageEl.textContent = '';
  const id = new URLSearchParams(location.search).get('id');
  if (!id || !UUID.test(id)) return pageEl.append(el('div', { class: 'empty' }, el('strong', {}, 'Supplier not found'), 'The link is not valid.'));
  if (ctx.offline) return pageEl.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Supplier details need a connection for now.'));
  if (!(await loadAll(id))) return pageEl.append(el('div', { class: 'empty' }, el('strong', {}, 'Supplier not found'), 'It may have been removed.'));
  header(); renderTab();
}
init();
