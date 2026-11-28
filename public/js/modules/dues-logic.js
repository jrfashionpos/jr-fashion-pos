/*
FILE: public/js/modules/dues-logic.js
PURPOSE: Pure rules for Due Management: payment validation (money in paisa, never floats), list queries for
         customers who owe / suppliers we owe / payment receipts, totals, labels. No DOM; unit-tested.
STATUS: written (Task 21)
*/
import { PAGE_SIZES, sanitizeSearch } from './products-logic.js';
import { formatBDT } from '../core/format.js';
import { presetRange, METHODS, PRESETS } from './sales-logic.js';

export { METHODS, PRESETS };
export const METHOD_LABEL = { cash: 'Cash', bkash: 'bKash', nagad: 'Nagad', card: 'Card', bank: 'Bank', other: 'Other' };
export const KINDS = { customer: { title: 'Customers', verb: 'Receive payment', receiptPrefix: 'RCV-' }, supplier: { title: 'Suppliers', verb: 'Pay supplier', receiptPrefix: 'PAY-' } };
export const SORTS = {
  due_desc: { label: 'Due high → low', order: 'due.desc' }, due_asc: { label: 'Due low → high', order: 'due.asc' },
  name_asc: { label: 'Name A → Z', order: 'name.asc' },
};
export const CUSTOMER_SORTS = { ...SORTS, remind_old: { label: 'Not reminded longest', order: 'last_reminder.asc.nullsfirst' } };
export const PAYMENT_STATUS = { all: 'All payments', completed: 'Completed', voided: 'Cancelled' };
export const PARTY = { all: 'Customers and suppliers', customer: 'Received from customers', supplier: 'Paid to suppliers' };
export const PAYMENT_SELECT = 'id,receipt_no,party_type,customer_id,supplier_id,party_name,amount,method,reference,note,pay_date,due_before,due_after,status,void_reason,created_at';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "1,250.50" -> 125050 paisa; null when not a plain money amount with at most 2 decimals. */
export function toPaisa(text) {
  const s = String(text ?? '').replace(/[,\s৳]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ''] = s.split('.');
  const n = Number(w) * 100 + Number((f + '00').slice(0, 2));
  return Number.isSafeInteger(n) ? n : null;
}
export const fromPaisa = p => Math.round(p) / 100;
/** paisa sum of a list of due values (strings or numbers) */
export const sumPaisa = list => (list || []).reduce((a, v) => a + Math.round(Number(v || 0) * 100), 0);

/**
 * v: {amount:text, method, date:'YYYY-MM-DD', reference, note}; ctx: {due:number, today:'YYYY-MM-DD'}
 * -> {ok:true, value:{amount:number, method, pay_date, reference|null, note|null}} | {ok:false, error, field}
 */
export function validatePayment(v = {}, { due = 0, today = '' } = {}) {
  const paisa = toPaisa(v.amount);
  if (String(v.amount ?? '').trim() === '') return { ok: false, field: 'amount', error: 'Enter the amount.' };
  if (paisa === null) return { ok: false, field: 'amount', error: 'Enter a valid amount (up to 2 decimals).' };
  if (paisa <= 0) return { ok: false, field: 'amount', error: 'Amount must be more than zero.' };
  const duePaisa = Math.round(Number(due) * 100);
  if (!(duePaisa > 0)) return { ok: false, field: 'amount', error: 'There is no due to pay.' };
  if (paisa > duePaisa) return { ok: false, field: 'amount', error: 'Amount is more than the current due (' + formatBDT(fromPaisa(duePaisa)) + ').' };
  const method = METHODS.includes(v.method) ? v.method : null;
  if (!method) return { ok: false, field: 'method', error: 'Choose a payment method.' };
  const date = String(v.date || today || '');
  if (!DATE.test(date)) return { ok: false, field: 'date', error: 'Choose a valid date.' };
  if (today && date > today) return { ok: false, field: 'date', error: 'Date cannot be in the future.' };
  const reference = String(v.reference ?? '').trim(), note = String(v.note ?? '').trim();
  if (reference.length > 60) return { ok: false, field: 'reference', error: 'Reference is too long (60 letters at most).' };
  if (note.length > 200) return { ok: false, field: 'note', error: 'Note is too long (200 letters at most).' };
  return { ok: true, value: { amount: fromPaisa(paisa), method, pay_date: date, reference: reference || null, note: note || null } };
}

/** Payload for the post_due_payment() database function. */
export const paymentPayload = (kind, partyId, value, key) => ({ p: { idempotency_key: key, party_type: kind, party_id: partyId, amount: value.amount, method: value.method, reference: value.reference, note: value.note, pay_date: value.pay_date } });

export const hasDue = r => Number(r && r.due) > 0;

/** Customers who owe us / suppliers we owe: only rows with due > 0 (inactive ones too: they still owe). view: {q, sort, page, pageSize} */
export function buildDuesQuery(kind, view = {}) {
  const v = { q: '', sort: 'due_desc', page: 1, pageSize: 25, ...view };
  const customer = kind === 'customer';
  const p = [`select=${customer ? 'id,name,mobile,due,last_purchase,last_reminder' : 'id,name,mobile,due,last_purchase'}`, 'due=gt.0'];
  const q = sanitizeSearch(v.q).replace(/_/g, '\\_');
  if (q) p.push('or=' + encodeURIComponent(`(name.ilike.*${q}*,mobile.ilike.*${q}*)`));
  const sorts = customer ? CUSTOMER_SORTS : SORTS;
  p.push('order=' + (sorts[v.sort] || sorts.due_desc).order + ',id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return `/rest/v1/${customer ? 'customer_list' : 'supplier_list'}?` + p.join('&');
}

/** All amounts due, for the totals at the top. */
export const buildTotalsQuery = kind => `/rest/v1/${kind === 'customer' ? 'customer_list' : 'supplier_list'}?select=due&due=gt.0&limit=10000`;

/** Receipts list. view: {q, party, status, preset, from, to, sort, page, pageSize} */
export function buildPaymentsQuery(view = {}, today = '') {
  const v = { q: '', party: 'all', status: 'all', preset: 'all', from: '', to: '', page: 1, pageSize: 25, ...view };
  const p = [`select=${PAYMENT_SELECT}`];
  if (v.party === 'customer' || v.party === 'supplier') p.push('party_type=eq.' + v.party);
  if (v.status === 'completed' || v.status === 'voided') p.push('status=eq.' + v.status);
  const range = v.preset === 'custom' ? { from: v.from, to: v.to } : presetRange(v.preset, today);
  if (range && DATE.test(range.from || '')) p.push('pay_date=gte.' + range.from);
  if (range && DATE.test(range.to || '')) p.push('pay_date=lte.' + range.to);
  const q = sanitizeSearch(v.q).replace(/_/g, '\\_');
  if (q) p.push('or=' + encodeURIComponent(`(receipt_no.ilike.*${q}*,party_name.ilike.*${q}*,reference.ilike.*${q}*)`));
  p.push('order=pay_date.desc,created_at.desc,id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/due_payments?' + p.join('&');
}

export function paymentsSummary(view, today = '') {
  const parts = [];
  if (view.party && view.party !== 'all') parts.push(PARTY[view.party]);
  if (view.status && view.status !== 'all') parts.push(PAYMENT_STATUS[view.status]);
  if (view.preset && view.preset !== 'all') { const r = view.preset === 'custom' ? { from: view.from, to: view.to } : presetRange(view.preset, today); parts.push(view.preset + (r ? ` (${r.from || '…'} to ${r.to || '…'})` : '')); }
  if (sanitizeSearch(view.q)) parts.push('Search: "' + sanitizeSearch(view.q) + '"');
  return parts.join('  ·  ');
}

/** Rows shown on a receipt (label / value pairs). Never contains cost or profit. */
export function receiptRows(r, { shopName = '' } = {}) {
  const fmt = n => formatBDT(Number(n));
  const customer = r.party_type === 'customer';
  return [
    ['Receipt no.', r.receipt_no], ['Date', r.pay_date], [customer ? 'Received from' : 'Paid to', r.party_name],
    [customer ? 'Amount received' : 'Amount paid', fmt(r.amount)], ['Method', METHOD_LABEL[r.method] || r.method],
    r.reference ? ['Reference', r.reference] : null, [customer ? 'Due before' : 'Payable before', fmt(r.due_before)],
    [customer ? 'Due after' : 'Payable after', fmt(r.due_after)], r.note ? ['Note', r.note] : null,
    r.status === 'voided' ? ['Status', 'CANCELLED' + (r.void_reason ? ' — ' + r.void_reason : '')] : null,
    shopName ? ['Shop', shopName] : null,
  ].filter(Boolean).map(([k, v]) => ({ k, v: String(v) }));
}

