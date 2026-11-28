/*
FILE: public/js/modules/purchase-logic.js
PURPOSE: Pure rules of the New Purchase screen: lines, discount, totals (paisa), payments, validation, payload for
         post_purchase(), cost-code preview. No DOM; unit-tested. The database re-checks everything.
STATUS: written (Task 20)
*/
import { parseMoney } from './product-logic.js';
import { toMinor, fromMinor, money, METHODS, newKey, invoiceDiscount } from './pos-logic.js';
export { toMinor, fromMinor, money, METHODS, newKey };

export function newPurchase() { return { lines: [], supplier: null, discount: { mode: 'amount', value: '' }, payments: [], date: '', reference: '' }; }

/** product: {id,name,product_code,stock}; cost: {cost_minor, cost_code} = the product's CURRENT cost (owner-only data) */
export function addProduct(p, product, cost = {}, qty = 1) {
  const found = p.lines.find(l => l.product_id === product.id);
  if (found) { found.qty += qty; return found; }
  const line = { product_id: product.id, name: product.name, code: product.product_code, stock: Number(product.stock) || 0, qty,
    unit_cost: Number.isFinite(cost.cost_minor) ? cost.cost_minor : 0, current_cost: Number.isFinite(cost.cost_minor) ? cost.cost_minor : 0,
    current_code: cost.cost_code || '', update_cost: false };
  p.lines.push(line);
  return line;
}

export function setQty(line, text) { const n = Number(String(text).replace(/[\s,]/g, '')); if (Number.isInteger(n) && n >= 1 && n <= 100000) line.qty = n; return line.qty; }
export function setCost(line, text) {
  const r = parseMoney(String(text).trim() === '0' ? '0' : text);
  if (!r.ok) return false;
  line.unit_cost = toMinor(r.value);
  if (!canUpdateCost(line)) line.update_cost = false;
  return true;
}
export const removeLine = (p, id) => { p.lines = p.lines.filter(l => l.product_id !== id); };
export const lineTotal = l => l.qty * l.unit_cost;

/** "Set as product cost" is possible only for a whole-taka cost that differs from the current cost */
export const canUpdateCost = l => l.unit_cost % 100 === 0 && l.unit_cost !== l.current_cost;

/** 450 -> "AsL" using mapping {letter:digit}; null when not a whole number or a digit has no letter (preview only) */
export function encodeCost(takaWhole, map) {
  if (!Number.isInteger(takaWhole) || takaWhole < 0) return null;
  const inv = {}; for (const [l, d] of Object.entries(map || {})) inv[d] = l;
  let out = '';
  for (const ch of String(takaWhole)) { const l = inv[Number(ch)]; if (l === undefined) return null; out += l; }
  return out;
}

export function totals(p) {
  const subtotal = p.lines.reduce((a, l) => a + lineTotal(l), 0);
  const d = invoiceDiscount(p.discount, subtotal);
  const disc = d.ok ? d.minor : 0;
  const total = subtotal - disc;
  const paid = p.payments.reduce((a, x) => a + x.amount, 0);
  return { subtotal, disc, discountError: d.ok ? null : d.error, total, paid, due: total - paid, overpaid: Math.max(paid - total, 0) };
}

export function addPayment(p, method, text, reference = '') {
  if (!METHODS.some(([k]) => k === method)) return { ok: false, error: 'Choose a payment method.' };
  const r = parseMoney(text);
  if (!r.ok || r.value <= 0) return { ok: false, error: 'Enter an amount like 5000 or 5000.50.' };
  p.payments.push({ method, amount: toMinor(r.value), reference: String(reference).trim() });
  return { ok: true };
}
export const removePayment = (p, i) => { p.payments.splice(i, 1); };

export function validatePurchase(p) {
  const errors = [];
  if (!p.supplier) errors.push('Choose a supplier.');
  if (!p.lines.length) errors.push('Add at least one product.');
  for (const l of p.lines) {
    if (!Number.isInteger(l.qty) || l.qty < 1) errors.push(`${l.name}: quantity must be 1 or more.`);
    if (l.unit_cost < 0) errors.push(`${l.name}: cost cannot be negative.`);
  }
  const t = totals(p);
  if (t.discountError) errors.push(t.discountError);
  else if (t.disc > t.subtotal) errors.push('The discount is more than the total.');
  if (p.lines.length && !t.discountError && t.total <= 0) errors.push('The total must be more than zero.');
  if (t.overpaid > 0) errors.push('The paid amount cannot be more than the total.');
  return { ok: errors.length === 0, errors };
}

export function buildPayload(p, key, note = '') {
  const t = totals(p);
  return {
    idempotency_key: key, supplier_id: p.supplier ? p.supplier.id : null, purchase_date: p.date || null,
    reference: p.reference ? String(p.reference).trim() : null, discount: fromMinor(t.disc), note: note || null,
    items: p.lines.map(l => ({ product_id: l.product_id, qty: l.qty, unit_cost: fromMinor(l.unit_cost), update_cost: !!(l.update_cost && canUpdateCost(l)) })),
    payments: p.payments.map(x => ({ method: x.method, amount: fromMinor(x.amount), reference: x.reference || null })),
  };
}
