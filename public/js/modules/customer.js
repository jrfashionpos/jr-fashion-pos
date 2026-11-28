/*
FILE: public/js/modules/customer.js
PURPOSE: Customer page (customer.html?id=<uuid>): summary, contact, sales history, ledger with running balance,
         reminder history, Edit, Remind, Export PDF (ledger). Rules: customers-logic.js.
STATUS: written (Task 18)
*/
import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDate, formatDateTime, timeAgo } from '../core/format.js';
import { openInvoice } from '../core/invoice.js';
import { openReminderDialog } from '../core/reminders.js';
import { openPaymentDialog } from './due-payment-form.js';
import { payState, PAY_LABEL } from './sales-logic.js';
import { openCustomerForm } from './customer-form.js';
import * as C from './customers-logic.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const get = async path => { const token = await getAccessToken(); return request(path, { token }); };
let cust, shop = {}, tab = 'sales', ledger = [], sales = [], reminders = [], body;

async function loadAll(id) {
  const [c, s, l, r] = await Promise.all([
    get(`/rest/v1/customer_list?select=${C.CUSTOMER_SELECT}&id=eq.${id}`),
    get(`/rest/v1/sales?select=id,invoice_no,created_at,total,paid,due,status&customer_id=eq.${id}&order=created_at.desc&limit=50`),
    get(`/rest/v1/customer_ledger_history?select=id,entry_type,amount,entry_date,note,balance,created_at&customer_id=eq.${id}&order=entry_date.desc,created_at.desc&limit=200`),
    get(`/rest/v1/reminder_log?select=channel,created_at,due_amount&customer_id=eq.${id}&order=created_at.desc&limit=5`),
  ]);
  if (!c.ok || !c.data[0]) return false;
  cust = c.data[0]; sales = s.ok ? s.data : []; ledger = l.ok ? C.ledgerRows(l.data) : []; reminders = r.ok ? r.data : [];
  return true;
}

const stat = (label, value, cls = '') => el('div', { class: 'stat' }, el('div', { class: 'stat-label' }, label), el('div', { class: 'stat-value ' + cls }, value));

function header(page) {
  page.textContent = '';
  const payBtn = C.hasDue(cust) ? el('button', { class: 'btn btn-primary', type: 'button', onclick: () => openPaymentDialog({ kind: 'customer', party: cust, shop, onSaved: () => refresh() }) }, 'Receive payment') : null;
  const remindBtn = C.canRemind(cust) ? el('button', { class: 'btn btn-primary', type: 'button', onclick: remind }, 'Remind') : null;
  page.append(
    el('div', { class: 'page-header' }, el('h1', {}, cust.name),
      el('div', { class: 'btn-row' }, el('a', { class: 'btn', href: './customers.html' }, '← Customers'),
        el('button', { class: 'btn', type: 'button', onclick: () => openCustomerForm({ customer: cust, onSaved: () => refresh() }) }, 'Edit'), payBtn, remindBtn)),
    el('div', { class: 'grid cols-4', style: 'margin-bottom:var(--s4)' },
      stat('Current due', C.hasDue(cust) ? formatBDT(cust.due) : Number(cust.due) < 0 ? 'Credit ' + formatBDT(-cust.due) : '৳ 0', C.hasDue(cust) ? 'error' : ''),
      stat('Total purchase', formatBDT(cust.total_purchase)), stat('Last purchase', cust.last_purchase ? timeAgo(cust.last_purchase) : '—'),
      stat('Status', cust.status === 'active' ? 'Active' : 'Inactive')),
    el('div', { class: 'card', style: 'margin-bottom:var(--s4)' },
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Mobile'), el('span', { class: 'mono' }, cust.mobile || '—')),
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Address'), el('span', { style: 'text-align:right' }, cust.address || '—')),
      cust.note ? el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Notes'), el('span', { style: 'text-align:right' }, cust.note)) : null,
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Customer since'), el('span', {}, formatDate(cust.created_at))),
      reminders.length ? el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Last reminders'), el('span', { style: 'text-align:right' }, reminders.map(r => (r.channel === 'sms' ? 'SMS' : 'WhatsApp') + ' ' + timeAgo(r.created_at)).join(' · '))) : null),
    el('div', { style: 'display:flex;gap:var(--s2);margin-bottom:var(--s3)', class: 'tabs' },
      ...[['sales', 'Sales'], ['ledger', 'Ledger']].map(([k, t]) => el('button', { class: 'btn', type: 'button', 'data-tab': k, 'aria-pressed': String(tab === k), onclick: () => { tab = k; header(page); renderTab(); } }, t))));
  body = el('div', {}); page.append(body);
}

function renderTab() {
  body.textContent = '';
  if (tab === 'sales') {
    if (!sales.length) return body.append(el('div', { class: 'empty' }, el('strong', {}, 'No sales yet'), 'Sales made to this customer appear here.'));
    body.append(
      el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Invoice'), el('th', {}, 'Date'), el('th', { class: 'num' }, 'Total'), el('th', { class: 'num' }, 'Paid'), el('th', { class: 'num' }, 'Due'), el('th', {}, 'Status'), el('th', {}, ''))),
        el('tbody', {}, sales.map(s => el('tr', {}, el('td', { class: 'mono' }, s.invoice_no), el('td', {}, formatDateTime(s.created_at)), el('td', { class: 'num' }, formatBDT(s.total)), el('td', { class: 'num' }, formatBDT(s.paid)),
          el('td', { class: 'num' }, Number(s.due) > 0 ? el('span', { class: 'error' }, formatBDT(s.due)) : '—'), el('td', {}, PAY_LABEL[payState(s)]), el('td', {}, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openInvoice(s.id) }, 'View')))))))),
      el('div', { class: 'only-phone' }, sales.map(s => el('div', { class: 'list-card' },
        el('div', { class: 'row' }, el('span', { class: 'title mono' }, s.invoice_no), el('span', { class: 'muted' }, PAY_LABEL[payState(s)])),
        el('div', { class: 'row muted' }, el('span', {}, formatDateTime(s.created_at)), el('strong', {}, formatBDT(s.total))),
        Number(s.due) > 0 ? el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Due'), el('strong', { class: 'error' }, formatBDT(s.due))) : null,
        el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openInvoice(s.id) }, 'View')))),
      el('p', { style: 'margin-top:var(--s3)' }, el('a', { href: './sales.html?customer=' + cust.id + '&name=' + encodeURIComponent(cust.name) }, 'All sales of this customer →')));
  } else {
    if (!ledger.length) return body.append(el('div', { class: 'empty' }, el('strong', {}, 'No ledger entries'), 'Opening due, credit sales and payments appear here.'));
    body.append(
      el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Date'), el('th', {}, 'Entry'), el('th', {}, 'Note'), el('th', { class: 'num' }, 'Due added'), el('th', { class: 'num' }, 'Paid / reduced'), el('th', { class: 'num' }, 'Balance'))),
        el('tbody', {}, ledger.map(e => el('tr', {}, el('td', {}, formatDate(e.entry_date)), el('td', {}, e.label), el('td', { class: 'mono' }, e.note || ''), el('td', { class: 'num' }, e.debit === null ? '' : formatBDT(e.debit)),
          el('td', { class: 'num' }, e.credit === null ? '' : formatBDT(e.credit)), el('td', { class: 'num' }, formatBDT(e.balance)))))))),
      el('div', { class: 'only-phone' }, ledger.map(e => el('div', { class: 'list-card' },
        el('div', { class: 'row' }, el('span', { class: 'title' }, e.label), el('strong', {}, e.debit !== null ? '+ ' + formatBDT(e.debit) : '− ' + formatBDT(e.credit))),
        el('div', { class: 'row muted' }, el('span', {}, formatDate(e.entry_date) + (e.note ? ' · ' + e.note : '')), el('span', {}, 'Balance ' + formatBDT(e.balance)))))),
      ledger.length >= 200 ? el('p', { class: 'muted' }, 'Showing the latest 200 entries.') : '',
      el('div', { class: 'btn-row', style: 'margin-top:var(--s3)' }, el('button', { class: 'btn', type: 'button', onclick: exportLedger }, 'Export ledger PDF')));
  }
}

function exportLedger() {
  exportListPdf({ title: 'Customer ledger — ' + cust.name, subtitle: (cust.mobile ? cust.mobile + '  ·  ' : '') + 'Current due ' + formatBDT(cust.due), shopName: shop.shop_name || '', rows: ledger.slice().reverse(), columns: [
    { key: 'entry_date', label: 'Date', format: v => formatDate(v) }, { key: 'label', label: 'Entry' }, { key: 'note', label: 'Note', format: v => v || '' },
    { key: 'debit', label: 'Due added', num: true, format: v => (v === null ? '' : formatBDT(v)) }, { key: 'credit', label: 'Paid / reduced', num: true, format: v => (v === null ? '' : formatBDT(v)) },
    { key: 'balance', label: 'Balance', num: true, format: v => formatBDT(v) }] });
}

async function remind() {
  const r = await get(`/rest/v1/sales?select=invoice_no&customer_id=eq.${cust.id}&status=eq.completed&due=gt.0&order=created_at.desc&limit=4`);
  openReminderDialog({ customer: cust, invoices: r.ok ? r.data.map(x => x.invoice_no) : [], shop, onLogged: refresh });
}

let pageEl;
async function refresh() { if (await loadAll(cust.id)) { header(pageEl); renderTab(); } else toast('Could not reload.', 'error'); }

async function init() {
  const ctx = await boot('customers');
  if (!ctx) return;
  pageEl = document.querySelector('.page'); pageEl.textContent = '';
  const id = new URLSearchParams(location.search).get('id');
  if (!id || !UUID.test(id)) return pageEl.append(el('div', { class: 'empty' }, el('strong', {}, 'Customer not found'), 'The link is not valid.'));
  if (ctx.offline) return pageEl.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Customer details need a connection for now.'));
  const sr = await get('/rest/v1/settings?select=shop_name,reminder_template,reminder_channel&id=eq.1'); shop = sr.ok && sr.data[0] ? sr.data[0] : { shop_name: ctx.shop && ctx.shop.shop_name };
  if (!(await loadAll(id))) return pageEl.append(el('div', { class: 'empty' }, el('strong', {}, 'Customer not found'), 'It may have been removed.'));
  header(pageEl); renderTab();
}
init();
