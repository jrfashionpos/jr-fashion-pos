/*
FILE: public/js/modules/dues.js
PURPOSE: Due Management: three tabs. Customers (who owes you: Receive payment, Remind, View), Suppliers (what you owe:
         Pay supplier, View) and Payments (every receipt / voucher with filters, View, Print, Cancel).
         Totals at the top. Export PDF on every tab. Rules: dues-logic.js. Dialog + receipt: due-payment-form.js.
STATUS: written (Task 21)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDate, timeAgo } from '../core/format.js';
import { openReminderDialog } from '../core/reminders.js';
import { normalizeBdMobile } from '../core/phone.js';
import { todayDhaka } from './stock-logic.js';
import { parseContentRange, pageInfo, PAGE_SIZES } from './products-logic.js';
import { openPaymentDialog, openReceipt } from './due-payment-form.js';
import * as D from './dues-logic.js';

const view = { tab: 'customer', customer: { q: '', sort: 'due_desc', page: 1, pageSize: 25 }, supplier: { q: '', sort: 'due_desc', page: 1, pageSize: 25 },
  payments: { q: '', party: 'all', status: 'all', preset: 'all', from: '', to: '', page: 1, pageSize: 25 } };
let rows = [], total = 0, seq = 0, shop = {}, body, controls, summary, pager, stats, debounce;
const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };
const cur = () => (view.tab === 'payments' ? view.payments : view[view.tab]);
const stat = (label, value, sub, cls = '') => el('div', { class: 'stat' }, el('div', { class: 'stat-label' }, label), el('div', { class: 'stat-value ' + cls }, value), sub ? el('div', { class: 'muted' }, sub) : null);

async function loadStats() {
  const [c, s] = await Promise.all([get(D.buildTotalsQuery('customer')), get(D.buildTotalsQuery('supplier'))]);
  stats.textContent = '';
  const one = r => (r.ok ? { sum: D.sumPaisa(r.data.map(x => x.due)) / 100, n: r.data.length } : null);
  const cu = one(c), su = one(s);
  stats.append(
    stat('Customers owe you', cu ? formatBDT(cu.sum) : '—', cu ? cu.n + ' customer' + (cu.n === 1 ? '' : 's') : '', cu && cu.sum > 0 ? 'error' : ''),
    stat('You owe suppliers', su ? formatBDT(su.sum) : '—', su ? su.n + ' supplier' + (su.n === 1 ? '' : 's') : ''));
}

function queryFor(extra = {}) {
  const v = { ...cur(), ...extra };
  return view.tab === 'payments' ? D.buildPaymentsQuery(v, todayDhaka()) : D.buildDuesQuery(view.tab, v);
}

async function load() {
  const my = ++seq; summary.textContent = 'Loading…';
  const r = await get(queryFor(), { Prefer: 'count=exact' });
  if (my !== seq) return;
  if (!r.ok) { rows = []; total = 0; body.textContent = ''; pager.textContent = ''; summary.textContent = '';
    body.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); return; }
  rows = r.data || []; total = parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && cur().page > 1) { cur().page = pageInfo(total, cur().page, cur().pageSize).page; return load(); }
  render();
}
const reset = () => { cur().page = 1; return load(); };
const refreshAll = () => { loadStats(); load(); };

/* ---------- row actions ---------- */
async function remind(c) {
  const r = await get(`/rest/v1/sales?select=invoice_no&customer_id=eq.${c.id}&status=eq.completed&due=gt.0&order=created_at.desc&limit=4`);
  openReminderDialog({ customer: c, invoices: r.ok ? r.data.map(x => x.invoice_no) : [], shop, onLogged: load });
}
const partyActions = (kind, r) => el('div', { class: 'btn-row' },
  el('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => openPaymentDialog({ kind, party: r, shop, onSaved: refreshAll }) }, kind === 'customer' ? 'Receive' : 'Pay'),
  kind === 'customer' && normalizeBdMobile(r.mobile) ? el('button', { class: 'btn btn-sm', type: 'button', onclick: () => remind(r) }, 'Remind') : null,
  el('a', { class: 'btn btn-sm', href: `./${kind}.html?id=${r.id}` }, 'View'));

/* ---------- render ---------- */
function render() {
  const info = pageInfo(total, cur().page, cur().pageSize);
  const noun = view.tab === 'payments' ? 'payment' : view.tab;
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total} ${noun}${total === 1 ? '' : 's'}` : '';
  body.textContent = '';
  if (!rows.length) {
    const f = cur().q || (view.tab === 'payments' && (cur().party !== 'all' || cur().status !== 'all' || cur().preset !== 'all'));
    body.append(el('div', { class: 'empty' }, el('strong', {}, f ? 'Nothing matches' : view.tab === 'customer' ? 'No customer owes you' : view.tab === 'supplier' ? 'You owe no supplier' : 'No payments yet'),
      f ? 'Try different filters.' : view.tab === 'payments' ? 'Payments you receive or make appear here with a receipt.' : 'Everything is paid up.'));
    pager.textContent = ''; return;
  }
  if (view.tab === 'payments') renderPayments(); else renderParties();
  renderPager(info);
}

function renderParties() {
  const kind = view.tab, customer = kind === 'customer';
  body.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Name'), el('th', {}, 'Mobile'), el('th', { class: 'num' }, customer ? 'Due' : 'Payable'), el('th', {}, customer ? 'Last reminder' : 'Last purchase'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(r => el('tr', {}, el('td', { style: 'white-space:normal' }, r.name), el('td', { class: 'mono' }, r.mobile || '—'), el('td', { class: 'num' }, el('strong', { class: 'error' }, formatBDT(r.due))),
        el('td', {}, customer ? (r.last_reminder ? timeAgo(r.last_reminder) : 'Never') : (r.last_purchase ? formatDate(r.last_purchase) : '—')), el('td', {}, partyActions(kind, r)))))))),
    el('div', { class: 'only-phone' }, rows.map(r => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title' }, r.name), el('strong', { class: 'error' }, formatBDT(r.due))),
      el('div', { class: 'row muted' }, el('span', { class: 'mono' }, r.mobile || '—'), el('span', {}, customer ? (r.last_reminder ? 'Reminded ' + timeAgo(r.last_reminder) : 'Never reminded') : (r.last_purchase ? 'Last purchase ' + formatDate(r.last_purchase) : ''))), partyActions(kind, r)))));
}

const stateBadge = r => el('span', { class: 'badge ' + (r.status === 'voided' ? '' : 'badge-ok') }, r.status === 'voided' ? 'Cancelled' : 'Completed');
const payActions = r => el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => viewReceipt(r) }, 'View'));
function renderPayments() {
  const sign = r => (r.party_type === 'customer' ? 'Received' : 'Paid');
  body.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Receipt', 'Date', 'Type', 'Party'].map(h => el('th', {}, h)), el('th', { class: 'num' }, 'Amount'), el('th', {}, 'Method'), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(r => el('tr', {}, el('td', { class: 'mono' }, r.receipt_no), el('td', {}, formatDate(r.pay_date)), el('td', {}, sign(r)), el('td', { style: 'white-space:normal' }, r.party_name),
        el('td', { class: 'num' }, formatBDT(r.amount)), el('td', {}, D.METHOD_LABEL[r.method] || r.method), el('td', {}, stateBadge(r)), el('td', {}, payActions(r)))))))),
    el('div', { class: 'only-phone' }, rows.map(r => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title mono' }, r.receipt_no), stateBadge(r)),
      el('div', { class: 'row muted' }, el('span', {}, r.party_name), el('span', {}, formatDate(r.pay_date))),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, sign(r) + ' · ' + (D.METHOD_LABEL[r.method] || r.method)), el('strong', {}, formatBDT(r.amount))), payActions(r)))));
}

function viewReceipt(r) {
  return openReceipt(r, { shop, extra: (rec, m) => (rec.status === 'voided' ? [] : [el('button', { class: 'btn btn-danger', type: 'button', onclick: () => cancelPayment(rec, m) }, 'Cancel payment')]) });
}

function cancelPayment(rec, receiptModal) {
  const customer = rec.party_type === 'customer';
  const reason = el('input', { class: 'input', maxlength: 200, placeholder: 'Reason (required)' }); const err = el('span', { class: 'error' });
  const m = openModal({ title: 'Cancel ' + rec.receipt_no + '?', content: [
    el('p', {}, 'The payment stays in the records, marked as cancelled. ' + (customer ? rec.party_name + "'s due goes back up by " : 'The amount you owe ' + rec.party_name + ' goes back up by ') + formatBDT(rec.amount) + '.'),
    el('p', { class: 'muted' }, 'The system does not move any money. If you already handed the money back or took it, settle that yourself.'),
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Reason'), reason, err)] });
  const go = el('button', { class: 'btn btn-danger', type: 'button' }, 'Cancel this payment');
  go.addEventListener('click', async () => {
    err.textContent = '';
    const text = reason.value.trim();
    if (text.length < 3) { err.textContent = 'A reason is required (at least 3 letters).'; return; }
    go.disabled = true; const r = await rpc('void_due_payment', { p_payment_id: rec.id, p_reason: text }); go.disabled = false;
    if (!r.ok) { err.textContent = r.networkError ? 'Cannot reach the server. Nothing was changed.' : (r.error || 'Could not cancel.'); return; }
    m.close(); receiptModal.close(); toast('Payment cancelled', 'ok'); refreshAll();
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Keep payment'), go);
}

function renderPager(info) {
  pager.textContent = '';
  const size = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Rows per page' }, PAGE_SIZES.map(n => el('option', { value: n }, n + ' per page')));
  size.value = String(cur().pageSize);
  size.addEventListener('change', () => { cur().pageSize = Number(size.value); reset(); });
  const go = p => { cur().page = p; load(); window.scrollTo({ top: 0 }); };
  pager.append(size, el('div', { class: 'pages' }, el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page <= 1, onclick: () => go(info.page - 1) }, '‹ Prev'),
    el('span', { style: 'padding:0 var(--s2);align-self:center' }, `Page ${info.page} of ${info.pages}`),
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page >= info.pages, onclick: () => go(info.page + 1) }, 'Next ›')));
}

/* ---------- controls ---------- */
function sel(opts, value, onChange, label) { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; }

function renderControls() {
  controls.textContent = '';
  const v = cur();
  const q = el('input', { class: 'input', type: 'search', autocomplete: 'off', 'aria-label': 'Search', value: v.q,
    placeholder: view.tab === 'payments' ? 'Search receipt no., name or reference' : 'Search name or mobile' });
  q.addEventListener('input', () => { v.q = q.value; clearTimeout(debounce); debounce = setTimeout(reset, 300); });
  const pdf = el('button', { class: 'btn', type: 'button' }, 'Export PDF'); pdf.addEventListener('click', () => exportPdf(pdf));
  if (view.tab !== 'payments') {
    const sorts = view.tab === 'customer' ? D.CUSTOMER_SORTS : D.SORTS;
    controls.append(el('div', { class: 'toolbar' }, q, sel(Object.entries(sorts).map(([k, s]) => [k, s.label]), v.sort, x => { v.sort = x; reset(); }, 'Sort'), pdf));
    return;
  }
  const preset = sel(Object.entries(D.PRESETS), v.preset, x => { v.preset = x; reset(); }, 'Date');
  const from = el('input', { class: 'input', type: 'date', 'aria-label': 'From date', value: v.from }), to = el('input', { class: 'input', type: 'date', 'aria-label': 'To date', value: v.to });
  const custom = () => { v.preset = 'custom'; preset.value = 'custom'; v.from = from.value; v.to = to.value; reset(); };
  from.addEventListener('change', custom); to.addEventListener('change', custom);
  controls.append(el('div', { class: 'toolbar' }, q, preset, sel(Object.entries(D.PARTY), v.party, x => { v.party = x; reset(); }, 'Type')),
    el('details', { style: 'margin-bottom:var(--s3)' }, el('summary', { style: 'cursor:pointer;min-height:var(--tap);display:flex;align-items:center' }, 'More filters'),
      el('div', { class: 'toolbar' }, sel(Object.entries(D.PAYMENT_STATUS), v.status, x => { v.status = x; reset(); }, 'Status'), el('label', { class: 'muted' }, 'From ', from), el('label', { class: 'muted' }, 'to ', to), pdf)));
}

async function exportPdf(btn) {
  btn.disabled = true; btn.textContent = 'Preparing…';
  const all = []; let page = 1;
  while (true) { const r = await get(queryFor({ page, pageSize: 1000 })); if (!r.ok) { toast('Could not prepare the PDF.', 'error'); break; } all.push(...r.data); if (r.data.length < 1000 || all.length >= 5000) break; page++; }
  btn.disabled = false; btn.textContent = 'Export PDF';
  const tab = view.tab;
  if (tab === 'payments') {
    return exportListPdf({ title: 'Payments (receipts and vouchers)', subtitle: D.paymentsSummary(view.payments, todayDhaka()), shopName: shop.shop_name || '', rows: all, columns: [
      { key: 'receipt_no', label: 'Receipt' }, { key: 'pay_date', label: 'Date', format: v => formatDate(v) }, { key: 'party_type', label: 'Type', format: v => (v === 'customer' ? 'Received' : 'Paid') },
      { key: 'party_name', label: 'Party' }, { key: 'amount', label: 'Amount', num: true, format: v => formatBDT(v) }, { key: 'method', label: 'Method', format: v => D.METHOD_LABEL[v] || v },
      { key: 'status', label: 'Status', format: v => (v === 'voided' ? 'Cancelled' : 'Completed') }] });
  }
  const sum = D.sumPaisa(all.map(r => r.due)) / 100;
  exportListPdf({ title: tab === 'customer' ? 'Customer dues' : 'Supplier payables', subtitle: (cur().q ? 'Search: "' + cur().q + '"  ·  ' : '') + 'Total ' + formatBDT(sum), shopName: shop.shop_name || '', rows: all, columns: [
    { key: 'name', label: 'Name' }, { key: 'mobile', label: 'Mobile', format: v => v || '' }, { key: 'due', label: tab === 'customer' ? 'Due' : 'Payable', num: true, format: v => formatBDT(v) },
    tab === 'customer' ? { key: 'last_reminder', label: 'Last reminder', format: v => (v ? formatDate(v) : 'Never') } : { key: 'last_purchase', label: 'Last purchase', format: v => (v ? formatDate(v) : '') }] });
}

function switchTab(tab, tabsEl) {
  view.tab = tab; seq++;
  tabsEl.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
  renderControls(); load();
}

async function init() {
  const ctx = await boot('dues');
  if (!ctx) return;
  shop = ctx.shop || {};
  const page = document.querySelector('.page'); page.textContent = '';
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Due Management')));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Due Management needs a connection for now.'));
  stats = el('div', { class: 'grid cols-4', style: 'margin-bottom:var(--s4)' });
  const tabsEl = el('div', { class: 'tabs', style: 'display:flex;gap:var(--s2);margin-bottom:var(--s3);flex-wrap:wrap' },
    ...[['customer', 'Customers'], ['supplier', 'Suppliers'], ['payments', 'Payments']].map(([k, t]) => el('button', { class: 'btn', type: 'button', 'data-tab': k, 'aria-pressed': String(view.tab === k), onclick: () => switchTab(k, tabsEl) }, t)));
  controls = el('div', {}); summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); body = el('div', {}); pager = el('div', { class: 'pagination' });
  page.append(stats, tabsEl, controls, summary, body, pager);
  renderControls();
  await Promise.all([loadStats(), load()]);
}
init();
