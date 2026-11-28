/*
FILE: public/js/modules/suppliers-logic.js
PURPOSE: Pure rules for Suppliers: validation, list query, ledger labels. No DOM; unit-tested.
STATUS: written (Task 19)
*/
import { parseMoney } from './product-logic.js';
import { PAGE_SIZES, sanitizeSearch } from './products-logic.js';

export const SUPPLIER_SELECT = 'id,name,mobile,address,note,status,created_at,due,total_purchase,paid,last_purchase';
export const SHOW = { all: 'All suppliers', due: 'With payable', active: 'Active', inactive: 'Inactive' };
export const SORTS = {
  name_asc: { label: 'Name A → Z', order: 'name.asc' }, name_desc: { label: 'Name Z → A', order: 'name.desc' },
  due_desc: { label: 'Payable high → low', order: 'due.desc' }, recent: { label: 'Recent purchase', order: 'last_purchase.desc.nullslast' },
  newest: { label: 'Newest added', order: 'created_at.desc' },
};
export const LEDGER_LABEL = { opening: 'Opening payable', purchase: 'Purchase on credit', payment: 'Payment made', return: 'Return to supplier', adjustment: 'Adjustment' };
export const PHONE = /^[0-9+][0-9+ -]{3,19}$/;

export function validateSupplier(v, { mode = 'add' } = {}) {
  const errors = {};
  const name = String(v.name ?? '').replace(/\s+/g, ' ').trim();
  const phone = String(v.phone ?? '').replace(/\s+/g, ' ').trim();
  const address = String(v.address ?? '').trim(), note = String(v.note ?? '').trim(), status = v.status || 'active';
  if (!name) errors.name = 'Supplier name is required.'; else if (name.length > 80) errors.name = 'Use at most 80 characters.';
  if (phone && !PHONE.test(phone)) errors.phone = 'Use digits, +, - and spaces only (4 to 20 characters).';
  if (address.length > 200) errors.address = 'Use at most 200 characters.';
  if (note.length > 300) errors.note = 'Use at most 300 characters.';
  if (!['active', 'inactive'].includes(status)) errors.status = 'Choose Active or Inactive.';
  let opening = 0;
  if (mode === 'add' && String(v.opening_payable ?? '').trim()) {
    const m = parseMoney(v.opening_payable);
    if (!m.ok) errors.opening_payable = 'Enter an amount like 5000 or 5000.50.'; else opening = m.value;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, errors: {}, values: { name, phone: phone || null, address: address || null, note: note || null, opening_payable: opening, status } };
}

export function searchFilter(raw) {
  const q = sanitizeSearch(raw);
  if (!q) return '';
  const esc = q.replace(/_/g, '\\_');
  return `(name.ilike.*${esc}*,mobile.ilike.*${esc}*)`;
}

export function buildSuppliersQuery(view = {}) {
  const v = { q: '', show: 'all', sort: 'name_asc', page: 1, pageSize: 25, ...view };
  const p = [`select=${SUPPLIER_SELECT}`];
  if (v.show === 'due') p.push('due=gt.0');
  else if (v.show === 'active' || v.show === 'inactive') p.push('status=eq.' + v.show);
  const f = searchFilter(v.q);
  if (f) p.push('or=' + encodeURIComponent(f));
  p.push('order=' + (SORTS[v.sort] || SORTS.name_asc).order + ',id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/supplier_list?' + p.join('&');
}

export const hasDue = s => Number(s && s.due) > 0;

export function ledgerRows(entries) {
  return entries.map(e => ({ ...e, label: LEDGER_LABEL[e.entry_type] || e.entry_type, debit: Number(e.amount) > 0 ? Number(e.amount) : null, credit: Number(e.amount) < 0 ? -Number(e.amount) : null }));
}
