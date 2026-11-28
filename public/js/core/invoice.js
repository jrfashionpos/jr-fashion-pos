/*
FILE: public/js/core/invoice.js
PURPOSE: Invoice: load a sale, show it, print it (58 mm / 80 mm receipt or A4). NEVER contains cost or profit:
         the query below does not even ask for those columns. Pure helpers are unit-tested.
STATUS: written (Task 16)
*/
import { el, toast, openModal } from './ui.js';
import { request } from './supabase-client.js';
import { getAccessToken } from './auth.js';
import { formatBDT, formatDateTime } from './format.js';
import { printPage } from './page-print.js';
import * as NP from './native-printer.js';
import { invoiceRows, returnRows, tsplReceiptChunks } from './receipt-raster.js';

export const INVOICE_SELECT = 'id,invoice_no,sale_date,created_at,customer_name,subtotal,discount,total,paid,due,change_given,status,void_reason,note,'
  + 'customers(mobile),sale_items(product_name,qty,unit_price,discount,line_total,line_no),sale_payments(amount,method,reference,paid_at)';
export const SHOP_SELECT = 'shop_name,phone,address,invoice_footer,return_policy';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const invoiceUrl = id => `/rest/v1/sales?select=${INVOICE_SELECT}&id=eq.${id}&sale_items.order=line_no.asc&sale_payments.order=paid_at.asc`;
export const canLoad = id => UUID.test(String(id));

export const PAPERS = {
  '58': { label: '58 mm receipt', width: 58, text: 9 },
  '80': { label: '80 mm receipt', width: 80, text: 10 },
  a4:   { label: 'A4 page', width: 210, text: 11 },
};
export const FORMAT_KEY = 'jrpos.invoiceFormat';
export const getFormat = () => { try { const f = localStorage.getItem(FORMAT_KEY); return PAPERS[f] ? f : '58'; } catch { return '58'; } };
export const setFormat = f => { try { localStorage.setItem(FORMAT_KEY, PAPERS[f] ? f : '58'); } catch { /* ignore */ } };

const METHOD = { cash: 'Cash', bkash: 'bKash', nagad: 'Nagad', card: 'Card', bank: 'Bank', other: 'Other' };
const num = v => Number(v) || 0;

/** Plain, print-ready model. Only customer-facing fields are copied. */
export function invoiceView(sale, shop = {}) {
  const customer = sale.customers && !Array.isArray(sale.customers) ? sale.customers : (Array.isArray(sale.customers) ? sale.customers[0] : null);
  return {
    shopName: shop.shop_name || 'JR FASHION', address: shop.address || '', phone: shop.phone || '',
    footer: shop.invoice_footer || '', policy: shop.return_policy || '',
    invoiceNo: sale.invoice_no, when: sale.created_at, customerName: sale.customer_name || 'Walk-in Customer',
    customerMobile: (customer && customer.mobile) || '',
    voided: sale.status === 'voided', voidReason: sale.void_reason || '', note: sale.note || '',
    lines: (sale.sale_items || []).slice().sort((a, b) => num(a.line_no) - num(b.line_no)).map(i => ({
      name: i.product_name, qty: num(i.qty), unit: num(i.unit_price), discount: num(i.discount), total: num(i.line_total) })),
    subtotal: num(sale.subtotal), discount: num(sale.discount), total: num(sale.total), paid: num(sale.paid), due: num(sale.due), change: num(sale.change_given),
    payments: (sale.sale_payments || []).map(p => ({ label: METHOD[p.method] || p.method, amount: num(p.amount), reference: p.reference || '' })),
  };
}

/** Purchase voucher: same layout, supplier instead of customer. An INTERNAL document, so unit cost is shown. */
export const VOUCHER_SELECT = 'id,purchase_no,purchase_date,created_at,supplier_name,reference,subtotal,discount,total,paid,due,status,void_reason,note,'
  + 'suppliers(mobile),purchase_items(item_name,qty,unit_cost,line_total,line_no),purchase_payments(amount,method,reference,paid_at)';
export const voucherUrl = id => `/rest/v1/purchases?select=${VOUCHER_SELECT}&id=eq.${id}&purchase_items.order=line_no.asc&purchase_payments.order=paid_at.asc`;
export function voucherView(pur, shop = {}) {
  const sup = pur.suppliers && !Array.isArray(pur.suppliers) ? pur.suppliers : (Array.isArray(pur.suppliers) ? pur.suppliers[0] : null);
  return {
    title: 'PURCHASE VOUCHER', numberLabel: 'Purchase', partyLabel: 'Supplier',
    shopName: shop.shop_name || 'JR FASHION', address: shop.address || '', phone: shop.phone || '', footer: '', policy: '',
    invoiceNo: pur.purchase_no, when: pur.created_at, customerName: pur.supplier_name || '—', customerMobile: (sup && sup.mobile) || '',
    voided: pur.status === 'voided', voidReason: pur.void_reason || '',
    note: [pur.reference && 'Supplier ref: ' + pur.reference, pur.note].filter(Boolean).join(' · '),
    lines: (pur.purchase_items || []).slice().sort((a, b) => num(a.line_no) - num(b.line_no)).map(i => ({ name: i.item_name, qty: num(i.qty), unit: num(i.unit_cost), discount: 0, total: num(i.line_total) })),
    subtotal: num(pur.subtotal), discount: num(pur.discount), total: num(pur.total), paid: num(pur.paid), due: num(pur.due), change: 0,
    payments: (pur.purchase_payments || []).map(p => ({ label: METHOD[p.method] || p.method, amount: num(p.amount), reference: p.reference || '' })),
  };
}

/** Receipt height estimate (mm) so thermal printers get a page long enough */
export const pageHeightMm = v => Math.max(100, Math.round(70 + v.lines.length * 12 + v.payments.length * 5 + (v.policy ? 12 : 0) + (v.note ? 6 : 0)));

/** Plain text copy (WhatsApp / SMS sharing later) */
export function textInvoice(v) {
  const L = [v.shopName, v.address, v.phone && 'Phone: ' + v.phone, '', 'Invoice ' + v.invoiceNo, formatDateTime(v.when), 'Customer: ' + v.customerName, ''];
  v.lines.forEach(l => L.push(`${l.name}  ${l.qty} x ${formatBDT(l.unit)} = ${formatBDT(l.total)}`));
  L.push('', 'Total: ' + formatBDT(v.total), 'Paid: ' + formatBDT(v.paid));
  if (v.due > 0) L.push('Due: ' + formatBDT(v.due));
  if (v.footer) L.push('', v.footer);
  return L.filter(x => x !== false && x !== '' || x === '').join('\n').replace(/\n{3,}/g, '\n\n');
}

/* ---------------- DOM ---------------- */
export function buildInvoice(v, format = '58') {
  const line = (k, val, cls = '') => el('div', { class: 'inv-line ' + cls }, el('span', {}, k), el('span', {}, val));
  const a4 = format === 'a4';
  const items = a4
    ? el('table', { class: 'inv-table' }, el('thead', {}, el('tr', {}, el('th', {}, 'Item'), el('th', { class: 'r' }, 'Qty'), el('th', { class: 'r' }, 'Price'), el('th', { class: 'r' }, 'Discount'), el('th', { class: 'r' }, 'Total'))),
        el('tbody', {}, v.lines.map(l => el('tr', {}, el('td', {}, l.name), el('td', { class: 'r' }, String(l.qty)), el('td', { class: 'r' }, formatBDT(l.unit)), el('td', { class: 'r' }, l.discount ? formatBDT(l.discount) : ''), el('td', { class: 'r' }, formatBDT(l.total))))))
    : el('div', { class: 'inv-items' }, v.lines.map(l => el('div', { class: 'inv-item' }, el('div', { class: 'inv-name' }, l.name),
        line(`${l.qty} × ${formatBDT(l.unit)}`, formatBDT(l.total)), l.discount > 0 ? line('Discount', '− ' + formatBDT(l.discount), 'inv-sub') : null)));
  return el('div', { class: 'inv f' + format },
    el('div', { class: 'inv-head' }, el('div', { class: 'inv-shop' }, v.shopName), v.address ? el('div', {}, v.address) : null, v.phone ? el('div', {}, 'Phone: ' + v.phone) : null),
    el('div', { class: 'inv-title' }, (v.title || 'INVOICE') + (v.voided ? ' — CANCELLED' : '')),
    el('div', { class: 'inv-meta' }, line(v.numberLabel || 'Invoice', v.invoiceNo), line('Date', formatDateTime(v.when)), line(v.partyLabel || 'Customer', v.customerName), v.customerMobile ? line('Mobile', v.customerMobile) : null),
    items,
    el('div', { class: 'inv-totals' },
      line('Subtotal', formatBDT(v.subtotal)), v.discount > 0 ? line('Discount', '− ' + formatBDT(v.discount)) : null,
      line('Total', formatBDT(v.total), 'inv-strong'),
      ...v.payments.map(p => line('Paid · ' + p.label + (p.reference ? ' (' + p.reference + ')' : ''), formatBDT(p.amount))),
      v.change > 0 ? line('Change given', formatBDT(v.change)) : null,
      line('Due', formatBDT(v.due), v.due > 0 ? 'inv-strong' : '')),
    v.voided ? el('div', { class: 'inv-note' }, 'This sale was cancelled' + (v.voidReason ? ': ' + v.voidReason : '.')) : null,
    v.note ? el('div', { class: 'inv-note' }, 'Note: ' + v.note) : null,
    v.policy ? el('div', { class: 'inv-note' }, v.policy) : null,
    v.footer ? el('div', { class: 'inv-foot' }, v.footer) : null);
}

/** Android app + a receipt printer chosen in Settings + 58/80 mm paper -> print straight to the printer (no Android print screen). */
export const canPrintDirect = format => { try { return NP.isNative() && format !== 'a4' && !!NP.getInvoicePrinter(); } catch { return false; } };
const MODE_KEY = 'jrpos.receiptMode.v1';
export const RECEIPT_MODES = ['tspl', 'tspl-b', 'tspl-c'];   // 'escpos' also works in code but this printer prints nothing with it
export const getReceiptMode = () => { try { const m = localStorage.getItem(MODE_KEY); return RECEIPT_MODES.includes(m) ? m : 'tspl'; } catch { return 'tspl'; } };
export const setReceiptMode = m => { try { localStorage.setItem(MODE_KEY, RECEIPT_MODES.includes(m) ? m : 'tspl'); } catch { /* ignore */ } };
export async function printDirect(rows, format) {
  const p = NP.getInvoicePrinter(); if (!p) throw new Error('Choose a receipt printer first: Settings → Receipt printer.');
  /* The receipt is drawn as a picture (Bangla + English) and sent as one TSPL job. */
  const chunks = tsplReceiptChunks(rows, format);
  for (const chunk of chunks) { await NP.printBytes(p.address, chunk); await new Promise(r => setTimeout(r, 40)); }
}
const direct = (rows, format, fallback) => {
  toast('Printing…', 'ok');
  printDirect(rows, format).then(() => toast('Sent to ' + NP.getInvoicePrinter().name, 'ok'))
    .catch(e => { toast(((e && e.message) || 'Printing failed.') + ' Opening the print screen instead.', 'error'); fallback(); });
};

export function printInvoice(v, format) {
  if (canPrintDirect(format)) return direct(invoiceRows(v), format, () => printInvoiceBrowser(v, format));
  printInvoiceBrowser(v, format);
}
function printInvoiceBrowser(v, format) {
  document.querySelectorAll('.print-root').forEach(n => n.remove());
  const root = el('div', { class: 'print-root invoices' }, buildInvoice(v, format));
  const size = format === 'a4' ? 'A4' : `${PAPERS[format].width}mm ${pageHeightMm(v)}mm`;
  const pageStyle = el('style', { id: 'inv-page' }, `@page { size: ${size}; margin: ${format === 'a4' ? '12mm' : '3mm'}; }`);
  document.head.append(pageStyle); document.body.append(root); document.body.classList.add('print-invoice');
  const cleanup = () => { document.body.classList.remove('print-invoice'); root.remove(); pageStyle.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  printPage('Invoice ' + v.invoiceNo);
}

async function loadView(url, build) {
  const id = url.match(/id=eq\.([0-9a-f-]{36})/i);
  if (!id || !canLoad(id[1])) return { error: 'Not found.' };
  const token = await getAccessToken();
  const [sr, shr] = await Promise.all([request(url, { token }), request(`/rest/v1/settings?select=${SHOP_SELECT}&id=eq.1`, { token })]);
  if (!sr.ok || !sr.data || !sr.data[0]) return { error: sr.networkError ? 'Cannot reach the server.' : 'Could not load the document.' };
  return { view: build(sr.data[0], (shr.ok && shr.data[0]) || {}) };
}

/** Loads the sale + shop details -> {view} or {error} */
export async function loadInvoice(saleId) {
  if (!canLoad(saleId)) return { error: 'Invoice not found.' };
  return loadView(invoiceUrl(saleId), invoiceView);
}
export async function loadVoucher(purchaseId) {
  if (!canLoad(purchaseId)) return { error: 'Purchase not found.' };
  return loadView(voucherUrl(purchaseId), voucherView);
}

/** Print straight away (used by the Print button in lists) */
export async function printSaleById(saleId) {
  const r = await loadInvoice(saleId);
  if (r.error) return toast(r.error, 'error');
  printInvoice(r.view, getFormat());
}
export async function printVoucherById(purchaseId) {
  const r = await loadVoucher(purchaseId);
  if (r.error) return toast(r.error, 'error');
  printInvoice(r.view, getFormat());
}

function showDocument(view, extra) {
  let format = getFormat();
  const stage = el('div', { class: 'inv-stage' });
  const show = () => { stage.textContent = ''; stage.append(buildInvoice(view, format)); };
  const sel = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Paper size' }, Object.entries(PAPERS).map(([k, p]) => el('option', { value: k }, p.label)));
  sel.value = format; sel.addEventListener('change', () => { format = sel.value; setFormat(format); show(); });
  show();
  const m = openModal({ title: (view.title ? 'Purchase ' : 'Invoice ') + view.invoiceNo, content: [el('div', { class: 'toolbar' }, sel), stage] });
  const more = extra ? extra(view, m) : [];
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'), ...more,
    el('button', { class: 'btn btn-primary', type: 'button', onclick: () => printInvoice(view, format) }, 'Print'));
  return m;
}

/** Shows the invoice with a paper-size choice and Print. extra(view, modal) may return more footer buttons (e.g. Cancel sale). */
export async function openInvoice(saleId, { extra } = {}) {
  const r = await loadInvoice(saleId);
  if (r.error) return toast(r.error, 'error');
  return showDocument(r.view, extra);
}
export async function openVoucher(purchaseId, { extra } = {}) {
  const r = await loadVoucher(purchaseId);
  if (r.error) return toast(r.error, 'error');
  return showDocument(r.view, extra);
}

/* ---------------- customer return receipt (Task 22) ---------------- */
export const RETURN_FIELDS = 'id,return_no,sale_id,invoice_no,customer_id,customer_name,return_date,created_at,total,due_adjustment,refund_amount,refund_method,reason,note,status,void_reason,items_text,has_damaged';
export const returnUrl = id => `/rest/v1/return_list?select=${RETURN_FIELDS}&id=eq.${id}`;
export const returnItemsUrl = id => `/rest/v1/return_items?select=product_name,qty,unit_price,line_value,condition,line_no&return_id=eq.${id}&order=line_no.asc`;

/** r: row of return_list; items: rows of return_items. No cost anywhere. */
export function returnView(r, items = [], shop = {}) {
  return {
    title: 'RETURN RECEIPT', shopName: shop.shop_name || 'JR FASHION', address: shop.address || '', phone: shop.phone || '',
    returnNo: r.return_no, invoiceNo: r.invoice_no || '—', when: r.created_at, customerName: r.customer_name || 'Walk-in Customer',
    voided: r.status === 'voided', voidReason: r.void_reason || '', reason: r.reason || '', note: r.note || '',
    lines: items.slice().sort((a, b) => num(a.line_no) - num(b.line_no)).map(i => ({ name: i.product_name, qty: num(i.qty), unit: num(i.unit_price), value: num(i.line_value), damaged: i.condition === 'damaged' })),
    total: num(r.total), dueAdjustment: num(r.due_adjustment), refund: num(r.refund_amount), refundMethod: METHOD[r.refund_method] || r.refund_method || '',
  };
}

export function buildReturnSlip(v, format = '58') {
  const line = (k, val, cls = '') => el('div', { class: 'inv-line ' + cls }, el('span', {}, k), el('span', {}, val));
  return el('div', { class: 'inv f' + format },
    el('div', { class: 'inv-head' }, el('div', { class: 'inv-shop' }, v.shopName), v.address ? el('div', {}, v.address) : null, v.phone ? el('div', {}, 'Phone: ' + v.phone) : null),
    el('div', { class: 'inv-title' }, v.title + (v.voided ? ' — CANCELLED' : '')),
    el('div', { class: 'inv-meta' }, line('Return', v.returnNo || '—'), line('Invoice', v.invoiceNo), line('Date', formatDateTime(v.when)), line('Customer', v.customerName)),
    el('div', { class: 'inv-items' }, v.lines.map(l => el('div', { class: 'inv-item' }, el('div', { class: 'inv-name' }, l.name + (l.damaged ? ' (damaged)' : '')), line(`${l.qty} × ${formatBDT(l.unit)}`, formatBDT(l.value))))),
    el('div', { class: 'inv-totals' }, line('Return value', formatBDT(v.total), 'inv-strong'),
      v.dueAdjustment > 0 ? line('Taken off your due', formatBDT(v.dueAdjustment)) : null,
      v.refund > 0 ? line('Refunded' + (v.refundMethod ? ' (' + v.refundMethod + ')' : ''), formatBDT(v.refund), 'inv-strong') : null),
    v.reason ? el('div', { class: 'inv-note' }, 'Reason: ' + v.reason) : null, v.note ? el('div', { class: 'inv-note' }, v.note) : null,
    v.voided ? el('div', { class: 'inv-note' }, 'This return was cancelled' + (v.voidReason ? ': ' + v.voidReason : '.')) : null);
}

export function printReturn(v, format) {
  if (canPrintDirect(format)) return direct(returnRows(v), format, () => printReturnBrowser(v, format));
  printReturnBrowser(v, format);
}
function printReturnBrowser(v, format) {
  document.querySelectorAll('.print-root').forEach(n => n.remove());
  const root = el('div', { class: 'print-root invoices' }, buildReturnSlip(v, format));
  const height = Math.max(100, 70 + v.lines.length * 12);
  const size = format === 'a4' ? 'A4' : `${PAPERS[format].width}mm ${height}mm`;
  const pageStyle = el('style', { id: 'inv-page' }, `@page { size: ${size}; margin: ${format === 'a4' ? '12mm' : '3mm'}; }`);
  document.head.append(pageStyle); document.body.append(root); document.body.classList.add('print-invoice');
  const cleanup = () => { document.body.classList.remove('print-invoice'); root.remove(); pageStyle.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  printPage('Return ' + (v.returnNo || ''));
}

export async function loadReturn(returnId) {
  if (!canLoad(returnId)) return { error: 'Return not found.' };
  const token = await getAccessToken();
  const [rr, ir, shr] = await Promise.all([request(returnUrl(returnId), { token }), request(returnItemsUrl(returnId), { token }), request(`/rest/v1/settings?select=${SHOP_SELECT}&id=eq.1`, { token })]);
  if (!rr.ok || !rr.data || !rr.data[0]) return { error: rr.networkError ? 'Cannot reach the server.' : 'Could not load the return.' };
  return { view: returnView(rr.data[0], ir.ok ? ir.data : [], (shr.ok && shr.data[0]) || {}), row: rr.data[0] };
}

export async function printReturnById(returnId) {
  const r = await loadReturn(returnId);
  if (r.error) return toast(r.error, 'error');
  printReturn(r.view, getFormat());
}

/** Shows the return receipt. extra(view, modal, row) may return more footer buttons (e.g. Cancel return). */
export async function openReturn(returnId, { extra } = {}) {
  const r = await loadReturn(returnId);
  if (r.error) return toast(r.error, 'error');
  let format = getFormat();
  const stage = el('div', { class: 'inv-stage' });
  const show = () => { stage.textContent = ''; stage.append(buildReturnSlip(r.view, format)); };
  const sel = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Paper size' }, Object.entries(PAPERS).map(([k, p]) => el('option', { value: k }, p.label)));
  sel.value = format; sel.addEventListener('change', () => { format = sel.value; setFormat(format); show(); });
  show();
  const m = openModal({ title: 'Return ' + r.view.returnNo, content: [el('div', { class: 'toolbar' }, sel), stage] });
  const more = extra ? extra(r.view, m, r.row) : [];
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'), ...more,
    el('button', { class: 'btn btn-primary', type: 'button', onclick: () => printReturn(r.view, format) }, 'Print'));
  return m;
}
