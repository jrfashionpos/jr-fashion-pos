/*
FILE: public/js/modules/sales-logic.js
PURPOSE: Pure rules for the Sales list: date presets (Dhaka), filters, query building, status badges,
         cancel-reason check. No DOM; unit-tested. The query never asks for cost or profit.
STATUS: written (Task 17)
*/
import { addDays, PAGE_SIZES, sanitizeSearch } from './products-logic.js';

export const SALES_SELECT = 'id,invoice_no,sale_date,created_at,customer_id,customer_name,subtotal,discount,total,paid,due,status,void_reason';
export const PRESETS = { all: 'All dates', today: 'Today', yesterday: 'Yesterday', week: 'Last 7 days', days30: 'Last 30 days', month: 'This month', custom: 'Custom dates' };
export const PAY = { all: 'All payments', paid: 'Paid in full', partial: 'Partly paid', unpaid: 'Not paid (all due)' };
export const STATUS = { all: 'All sales', completed: 'Completed', voided: 'Cancelled' };
export const SORTS = {
  newest: { label: 'Newest first', order: 'created_at.desc' }, oldest: { label: 'Oldest first', order: 'created_at.asc' },
  total_desc: { label: 'Total high → low', order: 'total.desc' }, total_asc: { label: 'Total low → high', order: 'total.asc' },
  due_desc: { label: 'Due high → low', order: 'due.desc' },
};
export const METHODS = ['cash', 'bkash', 'nagad', 'card', 'bank', 'other'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** today = 'YYYY-MM-DD' (Dhaka). Returns {from,to} (inclusive) or null for no date filter */
export function presetRange(preset, today) {
  switch (preset) {
    case 'today': return { from: today, to: today };
    case 'yesterday': { const y = addDays(today, -1); return { from: y, to: y }; }
    case 'week': return { from: addDays(today, -6), to: today };
    case 'days30': return { from: addDays(today, -29), to: today };
    case 'month': return { from: today.slice(0, 8) + '01', to: today };
    default: return null;
  }
}

/** view: {q,preset,from,to,pay,status,method,customer,sort,page,pageSize}; today for presets */
export function buildSalesQuery(view = {}, today = '') {
  const v = { q: '', preset: 'all', from: '', to: '', pay: 'all', status: 'all', method: '', customer: '', sort: 'newest', page: 1, pageSize: 25, ...view };
  const enc = encodeURIComponent;
  const useMethod = METHODS.includes(v.method);
  const p = [`select=${SALES_SELECT}${useMethod ? ',sale_payments!inner(method)' : ''}`];

  if (v.status === 'completed' || v.status === 'voided') p.push('status=eq.' + v.status);
  if (v.pay !== 'all' && v.status === 'all') p.push('status=eq.completed');           // payment filters only make sense for live sales
  if (v.pay === 'paid') p.push('due=eq.0');
  else if (v.pay === 'partial') p.push('paid=gt.0', 'due=gt.0');
  else if (v.pay === 'unpaid') p.push('paid=eq.0', 'due=gt.0');
  if (useMethod) p.push('sale_payments.method=eq.' + v.method);

  const range = v.preset === 'custom' ? { from: v.from, to: v.to } : presetRange(v.preset, today);
  if (range && DATE.test(range.from || '')) p.push('sale_date=gte.' + range.from);
  if (range && DATE.test(range.to || '')) p.push('sale_date=lte.' + range.to);

  if (v.customer === 'walkin') p.push('customer_id=is.null');
  else if (UUID.test(v.customer)) p.push('customer_id=eq.' + v.customer);

  const q = sanitizeSearch(v.q).replace(/_/g, '\\_');
  if (q) p.push('or=' + enc(`(invoice_no.ilike.*${q}*,customer_name.ilike.*${q}*)`));

  p.push('order=' + (SORTS[v.sort] || SORTS.newest).order + ',id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/sales?' + p.join('&');
}

/** cancelled | paid | partial | unpaid */
export function payState(row) {
  if (row.status === 'voided') return 'cancelled';
  const due = Number(row.due), paid = Number(row.paid);
  return due <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
}
export const PAY_LABEL = { cancelled: 'Cancelled', paid: 'Paid', partial: 'Partly paid', unpaid: 'Not paid' };

export function validateVoid(reason) {
  const r = String(reason ?? '').replace(/\s+/g, ' ').trim();
  if (r.length < 3) return { ok: false, error: 'Write the reason (at least 3 letters).' };
  if (r.length > 200) return { ok: false, error: 'Use at most 200 characters.' };
  return { ok: true, value: r };
}

export function filterSummary(view, today = '') {
  const parts = [];
  if (view.preset && view.preset !== 'all') { const r = view.preset === 'custom' ? { from: view.from, to: view.to } : presetRange(view.preset, today); parts.push(PRESETS[view.preset] + (r ? ` (${r.from || '…'} to ${r.to || '…'})` : '')); }
  if (view.pay && view.pay !== 'all') parts.push(PAY[view.pay]);
  if (view.status && view.status !== 'all') parts.push(STATUS[view.status]);
  if (METHODS.includes(view.method)) parts.push('Paid by ' + view.method);
  if (sanitizeSearch(view.q)) parts.push('Search: "' + sanitizeSearch(view.q) + '"');
  return parts.join('  ·  ');
}
