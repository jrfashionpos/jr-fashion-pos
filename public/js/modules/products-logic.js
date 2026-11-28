/*
FILE: public/js/modules/products-logic.js
PURPOSE: Pure rules for the Products list: search sanitising, server query building (filters, sort, paging),
         Content-Range parsing, stock badges. No DOM; unit-tested.
STATUS: written (Task 10)
*/
export const PAGE_SIZES = [25, 50, 100];
export const SELECT = 'id,product_code,name,barcode,category_id,category_name,selling_price,low_stock_alert,status,description,stock,is_low,is_out,created_at,updated_at';

export const SORTS = {
  newest:      { label: 'Newest first',        order: 'created_at.desc' },
  oldest:      { label: 'Oldest first',        order: 'created_at.asc' },
  name_asc:    { label: 'Name A → Z',          order: 'name.asc' },
  name_desc:   { label: 'Name Z → A',          order: 'name.desc' },
  code_asc:    { label: 'Code low → high',     order: 'code_no.asc.nullslast' },
  code_desc:   { label: 'Code high → low',     order: 'code_no.desc.nullslast' },
  price_asc:   { label: 'Price low → high',    order: 'selling_price.asc' },
  price_desc:  { label: 'Price high → low',    order: 'selling_price.desc' },
  stock_asc:   { label: 'Stock low → high',    order: 'stock.asc' },
  stock_desc:  { label: 'Stock high → low',    order: 'stock.desc' },
};

export const SHOW = { all: 'All products', active: 'Active', inactive: 'Inactive', low: 'Low stock', out: 'Out of stock', negative: 'Negative stock' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** remove characters that would break the filter syntax; keep letters, digits, - . / space */
export function sanitizeSearch(q) {
  return String(q ?? '').replace(/[,()*%"\\:]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** view: {q, show, category, from, to, sort, page, pageSize} -> "/rest/v1/product_list?..." */
export function buildQuery(view = {}, { tzOffset = '+06:00' } = {}) {
  const v = { q: '', show: 'all', category: '', from: '', to: '', sort: 'newest', page: 1, pageSize: 25, ...view };
  const p = [`select=${SELECT}`];
  if (v.show === 'active') p.push('status=eq.active');
  else if (v.show === 'inactive') p.push('status=eq.inactive');
  else if (v.show === 'low') p.push('is_low=eq.true');
  else if (v.show === 'out') p.push('is_out=eq.true');
  else if (v.show === 'negative') p.push('stock=lt.0');
  if (v.category === 'none') p.push('category_id=is.null');
  else if (UUID.test(v.category)) p.push('category_id=eq.' + v.category);
  const enc = encodeURIComponent;
  if (DATE.test(v.from)) p.push('created_at=gte.' + enc(`${v.from}T00:00:00${tzOffset}`));
  if (DATE.test(v.to)) p.push('created_at=lt.' + enc(`${addDays(v.to, 1)}T00:00:00${tzOffset}`));
  const q = sanitizeSearch(v.q).replace(/_/g, '\\_');
  if (q) p.push('or=' + enc(`(name.ilike.*${q}*,product_code.ilike.*${q}*,barcode.ilike.*${q}*)`));
  const sort = (SORTS[v.sort] || SORTS.newest).order;
  p.push('order=' + sort + ',id.asc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 25;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/product_list?' + p.join('&');
}

/** "0-24/312" -> 312 ; "*\/0" -> 0 ; null -> null */
export function parseContentRange(h) {
  const m = /\/(\d+|\*)$/.exec(String(h ?? ''));
  return m && m[1] !== '*' ? Number(m[1]) : null;
}

export function pageInfo(total, page, pageSize) {
  const pages = Math.max(1, Math.ceil((total || 0) / pageSize));
  const cur = Math.min(Math.max(1, page), pages);
  const from = total ? (cur - 1) * pageSize + 1 : 0;
  const to = total ? Math.min(cur * pageSize, total) : 0;
  return { pages, page: cur, from, to };
}

export function stockBadge(row) { return row.is_out ? 'out' : row.is_low ? 'low' : 'ok'; }

export function fmtQty(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '—';
  return Number.isInteger(x) ? String(x) : x.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

/** a row whose barcode or product code equals what was typed/scanned (case-insensitive) */
export function exactMatch(rows, q) {
  const s = String(q ?? '').trim().toLowerCase();
  if (!s) return null;
  return rows.find(r => String(r.barcode).toLowerCase() === s || String(r.product_code).toLowerCase() === s) || null;
}

export const MOVEMENT_LABELS = {
  opening: 'Opening stock', stock_in: 'Stock in', purchase: 'Purchase', purchase_reversal: 'Purchase reversed', sale: 'Sale', sale_reversal: 'Sale reversed',
  return_in: 'Customer return', supplier_return: 'Returned to supplier', damage: 'Damaged', adjustment_in: 'Adjustment (+)',
  adjustment_out: 'Adjustment (−)', legacy_import: 'Imported',
};
