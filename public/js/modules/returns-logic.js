/*
FILE: public/js/modules/returns-logic.js
PURPOSE: Pure rules for customer Returns: value of a returned line (same maths as the database, exact integers),
         settlement (reduce due + refund), validation, payload for post_return(), Returns list query. Unit-tested.
         The database re-checks everything (never more than sold minus already returned).
STATUS: written (Task 22)
*/
import { parseMoney } from './product-logic.js';
import { toMinor, fromMinor, money, METHODS, newKey } from './pos-logic.js';
import { PAGE_SIZES, sanitizeSearch } from './products-logic.js';
import { presetRange, PRESETS, validateVoid } from './sales-logic.js';
export { toMinor, fromMinor, money, METHODS, newKey, PRESETS, validateVoid };

export const REASONS = ['Wrong size', 'Defective / damaged', 'Customer changed mind', 'Wrong item given', 'Other'];
export const CONDITIONS = { sellable: 'Sellable (goes back to stock)', damaged: 'Damaged (not sellable)' };
export const STATUS = { all: 'All returns', completed: 'Completed', voided: 'Cancelled' };

/**
 * What the customer really paid for `qty` units of a line, in paisa:
 *   line_total * (sale_total / sum_of_line_totals) * qty / sold_qty, rounded half up to 1 paisa.
 * Integer (BigInt) arithmetic, so it matches the database to the paisa.
 */
export function lineValueMinor({ lineTotalMinor, saleTotalMinor, itemsNetMinor, soldQty, qty }) {
  if (!(itemsNetMinor > 0) || !(soldQty > 0) || !(qty > 0)) return 0;
  const num = BigInt(Math.round(lineTotalMinor)) * BigInt(Math.round(saleTotalMinor)) * BigInt(Math.round(qty));
  const den = BigInt(Math.round(itemsNetMinor)) * BigInt(Math.round(soldQty));
  return Number((2n * num + den) / (2n * den));
}

export function newReturn() { return { sale: null, lines: [], reason: '', note: '', date: '', adjustment: '', method: 'cash', customerDue: 0, priorAdjusted: 0 }; }

/** sale: {id,invoice_no,total,due,customer_id,customer_name,created_at}; rows: sale_item_returns rows */
export function startReturn(sale, rows) {
  const ret = newReturn();
  ret.sale = { ...sale, totalMinor: toMinor(sale.total), dueMinor: toMinor(sale.due) };
  ret.lines = rows.slice().sort((a, b) => Number(a.line_no) - Number(b.line_no)).map(r => ({
    id: r.id, product_id: r.product_id, name: r.product_name, sold: Number(r.qty), returned: Number(r.returned), returnable: Number(r.returnable),
    unit_price: toMinor(r.unit_price), discount: toMinor(r.discount), line_total: toMinor(r.line_total), qty: 0, condition: 'sellable' }));
  return ret;
}

export const itemsNet = ret => ret.lines.reduce((a, l) => a + l.line_total, 0);
export const lineValue = (ret, l) => lineValueMinor({ lineTotalMinor: l.line_total, saleTotalMinor: ret.sale.totalMinor, itemsNetMinor: itemsNet(ret), soldQty: l.sold, qty: l.qty });

export function setQty(l, text) {
  const n = Number(String(text).replace(/[\s,]/g, ''));
  l.qty = Number.isInteger(n) && n >= 0 ? Math.min(n, l.returnable) : l.qty;
  return l.qty;
}
export const chosen = ret => ret.lines.filter(l => l.qty > 0);
export const totalValue = ret => chosen(ret).reduce((a, l) => a + lineValue(ret, l), 0);

/** a sensible starting point: take it off the customer's due, never more than what is still due on THIS sale or on the customer */
export function suggestAdjustment(ret) {
  if (!ret.sale || !ret.sale.customer_id) return 0;
  const saleDueLeft = Math.max(0, ret.sale.dueMinor - toMinor(ret.priorAdjusted));
  return Math.max(0, Math.min(totalValue(ret), saleDueLeft, toMinor(Math.max(ret.customerDue, 0))));
}

/** Parse the adjustment box (empty = 0). Returns {ok, minor} */
export function parseAdjustment(text) {
  if (!String(text ?? '').trim()) return { ok: true, minor: 0 };
  const r = parseMoney(text);
  return r.ok ? { ok: true, minor: toMinor(r.value) } : { ok: false };
}

export function settlement(ret) {
  const value = totalValue(ret);
  const a = parseAdjustment(ret.adjustment);
  const adj = a.ok ? a.minor : 0;
  return { value, adj, refund: value - adj, adjustmentInvalid: !a.ok };
}

export function validateReturn(ret, { today } = {}) {
  const errors = [];
  if (!ret.sale) errors.push('Choose the invoice first.');
  const picked = chosen(ret);
  if (!picked.length) errors.push('Enter how many of at least one item are coming back.');
  for (const l of ret.lines) {
    if (l.qty > l.returnable) errors.push(`${l.name}: only ${l.returnable} can still be returned.`);
    if (!['sellable', 'damaged'].includes(l.condition)) errors.push(`${l.name}: choose the condition.`);
  }
  if (!String(ret.reason).trim()) errors.push('Choose a reason.');
  if (ret.date && today && ret.date > today) errors.push('The date cannot be in the future.');
  const s = settlement(ret);
  if (s.adjustmentInvalid) errors.push('Enter the due reduction like 100 or 100.50.');
  else {
    if (s.adj > s.value) errors.push('The due reduction is more than the return value.');
    if (s.adj > 0 && ret.sale && !ret.sale.customer_id) errors.push('Only a sale to a customer can reduce a due.');
    if (s.adj > toMinor(Math.max(ret.customerDue, 0))) errors.push('The due reduction is more than the customer’s current due.');
    if (s.value > 0 && s.refund > 0 && !METHODS.some(([k]) => k === ret.method)) errors.push('Choose how the refund is paid.');
  }
  return { ok: errors.length === 0, errors };
}

export function buildPayload(ret, key) {
  const s = settlement(ret);
  return {
    idempotency_key: key, sale_id: ret.sale.id, return_date: ret.date || null,
    reason: ret.reason === 'Other' && ret.note.trim() ? 'Other: ' + ret.note.trim() : ret.reason, note: ret.note.trim() || null,
    due_adjustment: fromMinor(s.adj), refund_method: s.refund > 0 ? ret.method : null,
    items: chosen(ret).map(l => ({ sale_item_id: l.id, qty: l.qty, condition: l.condition })),
  };
}

/* ---------- Returns list ---------- */
export const RETURN_SELECT = 'id,return_no,sale_id,invoice_no,customer_id,customer_name,return_date,created_at,total,due_adjustment,refund_amount,refund_method,reason,note,status,void_reason,items_text,has_damaged';
export const SORTS = { newest: { label: 'Newest first', order: 'created_at.desc' }, oldest: { label: 'Oldest first', order: 'created_at.asc' }, total_desc: { label: 'Value high → low', order: 'total.desc' } };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function buildReturnsQuery(view = {}, today = '') {
  const v = { q: '', preset: 'all', from: '', to: '', status: 'all', damaged: false, sort: 'newest', page: 1, pageSize: 25, ...view };
  const p = [`select=${RETURN_SELECT}`];
  if (v.status === 'completed' || v.status === 'voided') p.push('status=eq.' + v.status);
  if (v.damaged) p.push('has_damaged=eq.true');
  const range = v.preset === 'custom' ? { from: v.from, to: v.to } : presetRange(v.preset, today);
  if (range && DATE.test(range.from || '')) p.push('return_date=gte.' + range.from);
  if (range && DATE.test(range.to || '')) p.push('return_date=lte.' + range.to);
  const q = sanitizeSearch(v.q).replace(/_/g, '\\_');
  if (q) p.push('or=' + encodeURIComponent(`(return_no.ilike.*${q}*,invoice_no.ilike.*${q}*,customer_name.ilike.*${q}*)`));
  p.push('order=' + (SORTS[v.sort] || SORTS.newest).order + ',id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/return_list?' + p.join('&');
}

export function filterSummary(view, today = '') {
  const parts = [];
  if (view.preset && view.preset !== 'all') { const r = view.preset === 'custom' ? { from: view.from, to: view.to } : presetRange(view.preset, today); parts.push(PRESETS[view.preset] + (r ? ` (${r.from || '…'} to ${r.to || '…'})` : '')); }
  if (view.status && view.status !== 'all') parts.push(STATUS[view.status]);
  if (view.damaged) parts.push('With damaged items');
  if (sanitizeSearch(view.q)) parts.push('Search: "' + sanitizeSearch(view.q) + '"');
  return parts.join('  ·  ');
}
