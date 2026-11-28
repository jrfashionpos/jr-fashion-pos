/*
FILE: public/js/modules/customers-logic.js
PURPOSE: Pure rules for Customers: validation, list query (search by name or mobile, filters, sort, paging),
         ledger labels. No DOM; unit-tested.
STATUS: written (Task 18)
*/
import { normalizeBdMobile } from '../core/phone.js';
import { parseMoney } from './product-logic.js';
import { PAGE_SIZES, sanitizeSearch } from './products-logic.js';

export const CUSTOMER_SELECT = 'id,name,mobile,address,note,status,created_at,due,total_purchase,last_purchase,last_reminder';
export const SHOW = { all: 'All customers', due: 'With due', active: 'Active', inactive: 'Inactive' };
export const SORTS = {
  name_asc: { label: 'Name A → Z', order: 'name.asc' }, name_desc: { label: 'Name Z → A', order: 'name.desc' },
  due_desc: { label: 'Due high → low', order: 'due.desc' }, recent: { label: 'Recent buyers', order: 'last_purchase.desc.nullslast' },
  newest: { label: 'Newest added', order: 'created_at.desc' },
};
export const LEDGER_LABEL = { opening: 'Opening due', sale: 'Sale on credit', collection: 'Payment received', return: 'Return', adjustment: 'Adjustment' };

/** v: {name, mobile, address, note, opening_due, status}; mode 'add' | 'edit' */
export function validateCustomer(v, { mode = 'add' } = {}) {
  const errors = {};
  const name = String(v.name ?? '').replace(/\s+/g, ' ').trim();
  const address = String(v.address ?? '').trim(), note = String(v.note ?? '').trim(), status = v.status || 'active';
  if (!name) errors.name = 'Customer name is required.';
  else if (name.length > 80) errors.name = 'Use at most 80 characters.';
  let mobile = null;
  if (String(v.mobile ?? '').trim()) { mobile = normalizeBdMobile(v.mobile); if (!mobile) errors.mobile = 'Enter a valid Bangladesh mobile number, like 01712345678.'; }
  if (address.length > 200) errors.address = 'Use at most 200 characters.';
  if (note.length > 300) errors.note = 'Use at most 300 characters.';
  if (!['active', 'inactive'].includes(status)) errors.status = 'Choose Active or Inactive.';
  let opening = 0;
  if (mode === 'add' && String(v.opening_due ?? '').trim()) {
    const m = parseMoney(v.opening_due);
    if (!m.ok) errors.opening_due = 'Enter an amount like 500 or 500.50.'; else opening = m.value;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, errors: {}, values: { name, mobile, address: address || null, note: note || null, opening_due: opening, status } };
}

/** What the search box means: a phone number (digits) or a name */
export function searchFilter(raw) {
  const q = sanitizeSearch(raw);
  if (!q) return '';
  const esc = q.replace(/_/g, '\\_');
  if (/^[\d+\-\s]+$/.test(String(raw).trim()) && q.replace(/\D/g, '').length >= 3) {
    let d = q.replace(/\D/g, '');
    if (d.startsWith('880')) d = d.slice(2); else if (/^1\d/.test(d)) d = '0' + d;
    return `(mobile.ilike.*${d}*,name.ilike.*${esc}*)`;
  }
  return `(name.ilike.*${esc}*,mobile.ilike.*${esc}*)`;
}

export function buildCustomersQuery(view = {}) {
  const v = { q: '', show: 'all', sort: 'name_asc', page: 1, pageSize: 25, ...view };
  const p = [`select=${CUSTOMER_SELECT}`];
  if (v.show === 'due') p.push('due=gt.0');
  else if (v.show === 'active' || v.show === 'inactive') p.push('status=eq.' + v.show);
  const f = searchFilter(v.q);
  if (f) p.push('or=' + encodeURIComponent(f));
  p.push('order=' + (SORTS[v.sort] || SORTS.name_asc).order + ',id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/customer_list?' + p.join('&');
}

export const hasDue = c => Number(c && c.due) > 0;
export const canRemind = c => hasDue(c) && !!normalizeBdMobile(c.mobile);

export function ledgerRows(entries) {
  return entries.map(e => ({ ...e, label: LEDGER_LABEL[e.entry_type] || e.entry_type, debit: Number(e.amount) > 0 ? Number(e.amount) : null, credit: Number(e.amount) < 0 ? -Number(e.amount) : null }));
}
