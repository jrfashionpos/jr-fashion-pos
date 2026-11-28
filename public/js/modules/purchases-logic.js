/*
FILE: public/js/modules/purchases-logic.js
PURPOSE: Pure rules for the Purchases list: query (search, date presets, payment/status filters, sort, paging). Unit-tested.
STATUS: written (Task 20)
*/
import { addDays, PAGE_SIZES, sanitizeSearch } from './products-logic.js';
import { presetRange, METHODS } from './sales-logic.js';

export { PRESETS, PAY, METHODS, payState, PAY_LABEL, validateVoid } from './sales-logic.js';
export const PURCHASE_SELECT = 'id,purchase_no,purchase_date,created_at,supplier_id,supplier_name,reference,subtotal,discount,total,paid,due,status,void_reason';
export const STATUS = { all: 'All purchases', received: 'Received', voided: 'Cancelled' };
export const SORTS = {
  newest: { label: 'Newest first', order: 'created_at.desc' }, oldest: { label: 'Oldest first', order: 'created_at.asc' },
  total_desc: { label: 'Total high → low', order: 'total.desc' }, due_desc: { label: 'Due high → low', order: 'due.desc' },
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function buildPurchasesQuery(view = {}, today = '') {
  const v = { q: '', preset: 'all', from: '', to: '', pay: 'all', status: 'all', method: '', supplier: '', sort: 'newest', page: 1, pageSize: 25, ...view };
  const useMethod = METHODS.includes(v.method);
  const p = [`select=${PURCHASE_SELECT}${useMethod ? ',purchase_payments!inner(method)' : ''}`];
  if (v.status === 'received' || v.status === 'voided') p.push('status=eq.' + v.status);
  if (v.pay !== 'all' && v.status === 'all') p.push('status=eq.received');
  if (v.pay === 'paid') p.push('due=eq.0');
  else if (v.pay === 'partial') p.push('paid=gt.0', 'due=gt.0');
  else if (v.pay === 'unpaid') p.push('paid=eq.0', 'due=gt.0');
  if (useMethod) p.push('purchase_payments.method=eq.' + v.method);
  const range = v.preset === 'custom' ? { from: v.from, to: v.to } : presetRange(v.preset, today);
  if (range && DATE.test(range.from || '')) p.push('purchase_date=gte.' + range.from);
  if (range && DATE.test(range.to || '')) p.push('purchase_date=lte.' + range.to);
  if (UUID.test(v.supplier)) p.push('supplier_id=eq.' + v.supplier);
  const q = sanitizeSearch(v.q).replace(/_/g, '\\_');
  if (q) p.push('or=' + encodeURIComponent(`(purchase_no.ilike.*${q}*,supplier_name.ilike.*${q}*,reference.ilike.*${q}*)`));
  p.push('order=' + (SORTS[v.sort] || SORTS.newest).order + ',id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/purchases?' + p.join('&');
}

export function filterSummary(view, today = '') {
  const parts = [];
  if (view.preset && view.preset !== 'all') { const r = view.preset === 'custom' ? { from: view.from, to: view.to } : presetRange(view.preset, today); parts.push(view.preset + (r ? ` (${r.from || '…'} to ${r.to || '…'})` : '')); }
  if (view.pay && view.pay !== 'all') parts.push(view.pay);
  if (view.status && view.status !== 'all') parts.push(STATUS[view.status]);
  if (sanitizeSearch(view.q)) parts.push('Search: "' + sanitizeSearch(view.q) + '"');
  return parts.join('  ·  ');
}
