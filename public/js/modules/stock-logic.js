/*
FILE: public/js/modules/stock-logic.js
PURPOSE: Pure rules for Stock Management: validation of Stock In / Count adjustment / Damage, history query building,
         in/out split, Dhaka "today". No DOM; unit-tested. (The database re-checks every rule.)
STATUS: written (Task 12)
*/
import { addDays, MOVEMENT_LABELS, PAGE_SIZES } from './products-logic.js';

export const IN_REASONS = ['New stock received', 'Found stock', 'Transfer in', 'Other'];
export const ADJUST_REASONS = ['Stock count', 'Lost / missing', 'Correction', 'Other'];
export const DAMAGE_REASONS = ['Damaged', 'Torn / stained', 'Unusable', 'Other'];
export const MAX_QTY = 1000000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const todayDhaka = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(now);

export function parseQty(input, { allowZero = false } = {}) {
  const s = String(input ?? '').replace(/[\s,]/g, '');
  if (!s) return { ok: false, error: 'required' };
  if (!/^\d+$/.test(s)) return { ok: false, error: 'bad' };
  const v = Number(s);
  if (v > MAX_QTY) return { ok: false, error: 'big' };
  if (v === 0 && !allowZero) return { ok: false, error: 'zero' };
  return { ok: true, value: v };
}

export function composeNote(reason, note) {
  const r = String(reason ?? '').trim(), n = String(note ?? '').trim();
  return [r, n].filter(Boolean).join(' — ');
}

function checkDate(date, today) {
  const d = String(date ?? '').trim();
  if (!d) return { ok: true, value: null };
  if (!DATE.test(d) || isNaN(new Date(d + 'T00:00:00Z'))) return { ok: false, error: 'Enter a valid date.' };
  if (d > today) return { ok: false, error: 'The date cannot be in the future.' };
  return { ok: true, value: d === today ? null : d };
}

const qtyMsg = e => (e === 'required' ? 'Enter a quantity.' : e === 'zero' ? 'Quantity must be more than zero.' : e === 'big' ? 'Quantity is too large.' : 'Use a whole number.');
const done = (errors, values) => (Object.keys(errors).length ? { ok: false, errors } : { ok: true, errors: {}, values });

export function validateStockIn(v, { today = todayDhaka() } = {}) {
  const errors = {};
  const q = parseQty(v.qty); if (!q.ok) errors.qty = qtyMsg(q.error);
  const d = checkDate(v.date, today); if (!d.ok) errors.date = d.error;
  const reference = String(v.reference ?? '').trim();
  if (reference.length > 60) errors.reference = 'Use at most 60 characters.';
  const note = composeNote(v.reason, v.note);
  if (!String(v.reason ?? '').trim()) errors.reason = 'Choose a reason.';
  if (note.length > 300) errors.note = 'Reason and note together: at most 300 characters.';
  return done(errors, { qty: q.value, date: d.value, reference: reference || null, note });
}

export function validateAdjust(v, { current, today = todayDhaka() } = {}) {
  const errors = {};
  const c = parseQty(v.counted, { allowZero: true });
  let diff = null;
  if (!c.ok) errors.counted = qtyMsg(c.error);
  else { diff = c.value - Number(current); if (diff === 0) errors.counted = 'This equals the current stock: nothing to adjust.'; }
  const d = checkDate(v.date, today); if (!d.ok) errors.date = d.error;
  const reference = String(v.reference ?? '').trim();
  if (reference.length > 60) errors.reference = 'Use at most 60 characters.';
  if (!String(v.reason ?? '').trim()) errors.reason = 'Choose a reason.';
  const note = composeNote(v.reason, v.note);
  if (note.length > 300) errors.note = 'Reason and note together: at most 300 characters.';
  return done(errors, { counted: c.value, diff, date: d.value, reference: reference || null, note });
}

export function validateDamage(v, { current, today = todayDhaka() } = {}) {
  const errors = {};
  const q = parseQty(v.qty);
  if (!q.ok) errors.qty = qtyMsg(q.error);
  else if (q.value > Number(current)) errors.qty = Number(current) > 0 ? `Only ${current} in stock.` : 'There is no stock to remove.';
  const d = checkDate(v.date, today); if (!d.ok) errors.date = d.error;
  const reference = String(v.reference ?? '').trim();
  if (reference.length > 60) errors.reference = 'Use at most 60 characters.';
  if (!String(v.reason ?? '').trim()) errors.reason = 'Choose a reason.';
  const note = composeNote(v.reason, v.note);
  if (note.length > 300) errors.note = 'Reason and note together: at most 300 characters.';
  return done(errors, { qty: q.value, date: d.value, reference: reference || null, note });
}

export const splitQty = q => { const n = Number(q); return { in: n > 0 ? n : null, out: n < 0 ? -n : null }; };

export const HISTORY_SELECT = 'id,product_id,product_name,product_code,movement_type,qty_change,reference,note,created_at,balance';

/** {productId,type,from,to,page,pageSize} -> "/rest/v1/stock_history?..." */
export function buildHistoryQuery(view = {}, { tzOffset = '+06:00' } = {}) {
  const v = { productId: '', type: '', from: '', to: '', page: 1, pageSize: 50, ...view };
  const enc = encodeURIComponent;
  const p = [`select=${HISTORY_SELECT}`];
  if (UUID.test(v.productId)) p.push('product_id=eq.' + v.productId);
  if (v.type && Object.prototype.hasOwnProperty.call(MOVEMENT_LABELS, v.type)) p.push('movement_type=eq.' + v.type);
  if (DATE.test(v.from)) p.push('created_at=gte.' + enc(`${v.from}T00:00:00${tzOffset}`));
  if (DATE.test(v.to)) p.push('created_at=lt.' + enc(`${addDays(v.to, 1)}T00:00:00${tzOffset}`));
  p.push('order=created_at.desc,id.desc');
  const size = PAGE_SIZES.includes(Number(v.pageSize)) || Number(v.pageSize) === 1000 ? Number(v.pageSize) : 50;
  const page = Math.max(1, Math.floor(Number(v.page)) || 1);
  p.push('limit=' + size, 'offset=' + (page - 1) * size);
  return '/rest/v1/stock_history?' + p.join('&');
}
