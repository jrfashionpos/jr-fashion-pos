/*
FILE: public/js/modules/sales.js
PURPOSE: Sales list: search (invoice / customer), date presets, payment + status filters, sort, 25/50/100 paging,
         View (invoice), Print, Cancel sale (with reason; stock and due are reversed by the database), Export PDF.
         Never shows cost or profit. Rules: sales-logic.js.
STATUS: written (Task 17)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDateTime } from '../core/format.js';
import { openInvoice, printSaleById } from '../core/invoice.js';
import { statCards } from '../core/stat-cards.js';
import { todayDhaka } from './stock-logic.js';
import { parseContentRange, pageInfo, PAGE_SIZES } from './products-logic.js';
import * as S from './sales-logic.js';

const view = { q: '', preset: 'all', from: '', to: '', pay: 'all', status: 'all', method: '', customer: '', sort: 'newest', page: 1, pageSize: 25 };
let rows = [], total = 0, seq = 0, shop = {}, cards, box, summary, pager, debounce, fromIn, toIn, presetSel;
const get = async (path, headers) => { const token = await getAccessToken(); return request(path, { token, headers }); };

async function load() {
  const my = ++seq;
  summary.textContent = 'Loading…';
  const r = await get(S.buildSalesQuery(view, todayDhaka()), { Prefer: 'count=exact' });
  if (my !== seq) return;
  if (!r.ok) { rows = []; total = 0; box.textContent = ''; pager.textContent = ''; summary.textContent = '';
    box.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load sales'), r.networkError ? 'Cannot reach the server.' : (r.error || 'Run JR_POS_SETUP.sql again, then reload.'))); return; }
  rows = r.data || []; total = parseContentRange(r.range) ?? rows.length;
  if (!rows.length && total > 0 && view.page > 1) { view.page = pageInfo(total, view.page, view.pageSize).page; return load(); }
  render();
}
const reset = () => { view.page = 1; return load(); };

const badge = r => { const k = S.payState(r); return el('span', { class: 'badge ' + (k === 'paid' ? 'badge-ok' : k === 'partial' ? 'badge-warn' : k === 'cancelled' ? '' : 'badge-danger') }, S.PAY_LABEL[k]); };

function actions(r) {
  return el('div', { class: 'btn-row' },
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => openSale(r.id) }, 'View'),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: () => printSaleById(r.id) }, 'Print'));
}

function render() {
  const info = pageInfo(total, view.page, view.pageSize);
  summary.textContent = total ? `Showing ${info.from}–${info.to} of ${total} sale${total === 1 ? '' : 's'}` : '';
  box.textContent = '';
  if (!rows.length) {
    const filtered = view.q || view.preset !== 'all' || view.pay !== 'all' || view.status !== 'all' || view.method;
    box.append(el('div', { class: 'empty' }, el('strong', {}, filtered ? 'No sales match' : 'No sales yet'), filtered ? 'Try different filters.' : 'Sales made in New Sale appear here.'));
    pager.textContent = ''; return;
  }
  box.append(
    el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
      el('thead', {}, el('tr', {}, ['Invoice', 'Date', 'Customer'].map(h => el('th', {}, h)), ...['Total', 'Discount', 'Paid', 'Due'].map(h => el('th', { class: 'num' }, h)), el('th', {}, 'Status'), el('th', {}, 'Actions'))),
      el('tbody', {}, rows.map(r => el('tr', {}, el('td', { class: 'mono' }, r.invoice_no), el('td', {}, formatDateTime(r.created_at)), el('td', { style: 'white-space:normal' }, r.customer_name),
        el('td', { class: 'num' }, formatBDT(r.total)), el('td', { class: 'num' }, Number(r.discount) ? formatBDT(r.discount) : '—'), el('td', { class: 'num' }, formatBDT(r.paid)),
        el('td', { class: 'num' }, Number(r.due) > 0 ? el('span', { class: 'error' }, formatBDT(r.due)) : '—'), el('td', {}, badge(r)), el('td', {}, actions(r)))))))),
    el('div', { class: 'only-phone' }, rows.map(r => el('div', { class: 'list-card' },
      el('div', { class: 'row' }, el('span', { class: 'title mono' }, r.invoice_no), badge(r)),
      el('div', { class: 'row muted' }, el('span', {}, r.customer_name), el('span', {}, formatDateTime(r.created_at))),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Total'), el('strong', {}, formatBDT(r.total))),
      el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Paid'), el('strong', { style: Number(r.paid) > 0 ? 'color:var(--ok)' : '' }, formatBDT(r.paid))),
      Number(r.due) > 0 ? el('div', { class: 'row' }, el('span', { class: 'muted' }, 'Due'), el('strong', { class: 'error' }, formatBDT(r.due))) : null,
      actions(r)))));
  renderPager(info);
}

function renderPager(info) {
  pager.textContent = '';
  const size = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Rows per page' }, PAGE_SIZES.map(n => el('option', { value: n }, n + ' per page')));
  size.value = String(view.pageSize);
  size.addEventListener('change', () => { view.pageSize = Number(size.value); reset(); });
  const go = p => { view.page = p; load(); window.scrollTo({ top: 0 }); };
  pager.append(size, el('div', { class: 'pages' },
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page <= 1, onclick: () => go(info.page - 1) }, '‹ Prev'),
    el('span', { style: 'padding:0 var(--s2);align-self:center' }, `Page ${info.page} of ${info.pages}`),
    el('button', { class: 'btn btn-sm', type: 'button', disabled: info.page >= info.pages, onclick: () => go(info.page + 1) }, 'Next ›')));
}

/* ---------- view + cancel ---------- */
function openSale(id) {
  return openInvoice(id, { extra: (v, m) => (v.voided ? [] : [el('a', { class: 'btn', href: './return-new.html?sale=' + id }, 'Return items'), el('button', { class: 'btn btn-danger', type: 'button', onclick: () => cancelSale(id, v, m) }, 'Cancel sale')]) });
}

function cancelSale(id, v, invoiceModal) {
  const reason = el('input', { class: 'input', maxlength: 200, placeholder: 'Reason (required)' }); const err = el('span', { class: 'error' });
  const m = openModal({ title: 'Cancel ' + v.invoiceNo + '?', content: [
    el('p', {}, 'The sale stays in the records, marked as cancelled. The system will:'),
    el('ul', { style: 'margin:0 0 var(--s3);padding-left:var(--s5)' }, el('li', {}, 'put the sold items back into stock'),
      v.due > 0 ? el('li', {}, 'cancel the customer’s due of ' + formatBDT(v.due) + ' from this sale') : null),
    v.paid > 0 ? el('p', { class: 'error' }, 'Money already received (' + formatBDT(v.paid) + ') is NOT refunded by the system. You must hand it back to the customer.') : null,
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Reason'), reason, err)] });
  const go = el('button', { class: 'btn btn-danger', type: 'button' }, 'Cancel this sale');
  go.addEventListener('click', async () => {
    err.textContent = ''; const c = S.validateVoid(reason.value); if (!c.ok) { err.textContent = c.error; return; }
    go.disabled = true;
    const r = await rpc('void_sale', { p_sale_id: id, p_reason: c.value });
    go.disabled = false;
    if (!r.ok) { err.textContent = r.networkError ? 'Cannot reach the server. Nothing was changed.' : (r.error || 'Could not cancel.'); return; }
    m.close(); invoiceModal.close(); toast('Sale cancelled', 'ok'); load(); cards && cards.refresh();
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Keep sale'), go);
}

/* ---------- Export PDF ---------- */
async function exportPdf(btn) {
  btn.disabled = true; btn.textContent = 'Preparing…';
  const all = []; let page = 1;
  while (true) {
    const r = await get(S.buildSalesQuery({ ...view, page, pageSize: 1000 }, todayDhaka()));
    if (!r.ok) { toast('Could not prepare the PDF.', 'error'); break; }
    all.push(...r.data); if (r.data.length < 1000 || all.length >= 5000) break; page++;
  }
  btn.disabled = false; btn.textContent = 'Export PDF';
  exportListPdf({ title: 'Sales', subtitle: S.filterSummary(view, todayDhaka()), shopName: shop.shop_name || '', rows: all, columns: [
    { key: 'invoice_no', label: 'Invoice' }, { key: 'created_at', label: 'Date', format: v => formatDateTime(v) }, { key: 'customer_name', label: 'Customer' },
    { key: 'total', label: 'Total', num: true, format: v => formatBDT(v) }, { key: 'discount', label: 'Discount', num: true, format: v => (Number(v) ? formatBDT(v) : '') },
    { key: 'paid', label: 'Paid', num: true, format: v => formatBDT(v) }, { key: 'due', label: 'Due', num: true, format: v => (Number(v) > 0 ? formatBDT(v) : '') },
    { key: 'status', label: 'Status', format: (v, r) => S.PAY_LABEL[S.payState(r)] }] });
}

/* ---------- page ---------- */
function sel(opts, value, onChange, label) { const s = el('select', { class: 'select', 'aria-label': label }, opts.map(([v, t]) => el('option', { value: v }, t))); s.value = value; s.addEventListener('change', () => onChange(s.value)); return s; }

async function init() {
  const ctx = await boot('sales');
  if (!ctx) return;
  shop = ctx.shop || {};
  const page = document.querySelector('.page'); page.textContent = '';
  const pdfBtn = el('button', { class: 'btn', type: 'button' }, 'Export PDF'); pdfBtn.addEventListener('click', () => exportPdf(pdfBtn));
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Sales'), el('div', { class: 'btn-row' }, pdfBtn, el('a', { class: 'btn btn-primary', href: './pos.html' }, '+ New sale'))));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'The sales list needs a connection for now.'));

  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search invoice or customer', autocomplete: 'off', 'aria-label': 'Search sales' });
  q.addEventListener('input', () => { view.q = q.value; clearTimeout(debounce); debounce = setTimeout(reset, 300); });
  presetSel = sel(Object.entries(S.PRESETS), view.preset, v => { view.preset = v; reset(); }, 'Date');
  const pay = sel(Object.entries(S.PAY), view.pay, v => { view.pay = v; reset(); }, 'Payment');
  const status = sel(Object.entries(S.STATUS), view.status, v => { view.status = v; reset(); }, 'Status');
  const method = sel([['', 'Any payment method'], ...S.METHODS.map(m => [m, m === 'bkash' ? 'bKash' : m[0].toUpperCase() + m.slice(1)])], view.method, v => { view.method = v; reset(); }, 'Payment method');
  const sort = sel(Object.entries(S.SORTS).map(([k, s]) => [k, s.label]), view.sort, v => { view.sort = v; reset(); }, 'Sort');
  fromIn = el('input', { class: 'input', type: 'date', 'aria-label': 'From date' }); toIn = el('input', { class: 'input', type: 'date', 'aria-label': 'To date' });
  const custom = () => { view.preset = 'custom'; presetSel.value = 'custom'; view.from = fromIn.value; view.to = toIn.value; reset(); };
  fromIn.addEventListener('change', custom); toIn.addEventListener('change', custom);
  const clear = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { Object.assign(view, { q: '', preset: 'all', from: '', to: '', pay: 'all', status: 'all', method: '', sort: 'newest', page: 1 }); q.value = ''; presetSel.value = 'all'; pay.value = 'all'; status.value = 'all'; method.value = ''; sort.value = 'newest'; fromIn.value = ''; toIn.value = ''; load(); } }, 'Clear filters');
  const more = el('details', { style: 'margin-bottom:var(--s3)' }, el('summary', { style: 'cursor:pointer;min-height:var(--tap);display:flex;align-items:center' }, 'More filters'),
    el('div', { class: 'toolbar' }, status, method, sort, el('label', { class: 'muted' }, 'From ', fromIn), el('label', { class: 'muted' }, 'to ', toIn), clear));

  summary = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }); box = el('div', {}); pager = el('div', { class: 'pagination' });
  const params = new URLSearchParams(location.search);
  const chipBox = el('div', {});
  if (/^[0-9a-f-]{36}$/i.test(params.get('customer') || '')) {
    view.customer = params.get('customer');
    chipBox.append(el('button', { class: 'btn btn-sm', type: 'button', style: 'margin-bottom:var(--s3)', onclick: () => { view.customer = ''; chipBox.textContent = ''; reset(); } }, 'Customer: ' + (params.get('name') || 'selected') + '  ✕'));
  }
  cards = statCards('sales');
  page.append(cards, chipBox, el('div', { class: 'toolbar' }, q, presetSel, pay), more, summary, box, pager);
  await load();
}
init();
