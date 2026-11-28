/*
FILE: public/js/modules/pos-logic.js
PURPOSE: Pure rules of the POS / New Sale screen: cart, discounts, totals, payments, validation, payload for
         post_sale(). ALL money is handled in paisa (whole numbers) so there are no 0.1 + 0.2 errors.
         The database re-checks everything. No DOM; unit-tested.
STATUS: written (Task 14)
*/
import { parseMoney, parseWhole, validateProduct } from './product-logic.js';

export const METHODS = [['cash', 'Cash'], ['bkash', 'bKash'], ['nagad', 'Nagad'], ['bank', 'Bank'], ['other', 'Other']];

export const toMinor = v => Math.round(Number(v) * 100);
export const fromMinor = m => Math.round(m) / 100;
export const money = m => (m % 100 === 0 ? String(m / 100) : (m / 100).toFixed(2));   // 85000 -> "850", 85050 -> "850.50"

export function newCart() { return { lines: [], customer: null, discount: { mode: 'amount', value: '' }, payments: [] }; }

/** product: row of product_list. Same product again -> quantity + 1 */
export function addProduct(cart, product, qty = 1) {
  const found = cart.lines.find(l => l.product_id === product.id);
  if (found) { found.qty += qty; return found; }
  const line = { product_id: product.id, name: product.name, code: product.product_code, barcode: product.barcode,
    stock: Number(product.stock), qty, unit_price: toMinor(product.selling_price), discount: 0 };
  cart.lines.push(line);
  return line;
}

/** Manual item (a product that is not in the list yet): v = {name, cost_code, qty, selling_price} (text from the boxes).
    It is saved as a normal product with opening stock = qty, so this sale can take it out of stock. */
export function validateManualItem(v, costMap) {
  const res = validateProduct({ ...v, opening_stock: v.qty, low_stock: '' }, { mode: 'add', costMap });
  const errors = { ...res.errors };
  delete errors.opening_stock;
  const q = parseWhole(v.qty);
  if (!q.ok || q.value === null || q.value < 1 || q.value > 100000) errors.qty = 'Enter a quantity of 1 or more.';
  const price = parseMoney(v.selling_price);
  if (price.ok && price.value <= 0) errors.selling_price = 'Selling price must be more than zero.';
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, errors, values: res.values };
}

export function setQty(line, text) {
  const n = Number(String(text).replace(/[\s,]/g, ''));
  line.qty = Number.isInteger(n) && n >= 1 && n <= 100000 ? n : line.qty;
  return line.qty;
}
export function setPrice(line, text) { const r = parseMoney(text); if (r.ok) line.unit_price = toMinor(r.value); return r.ok; }
export function setLineDiscount(line, text) {
  if (String(text).trim() === '') { line.discount = 0; return true; }
  const r = parseMoney(text); if (!r.ok) return false; line.discount = toMinor(r.value); return true;
}
export const removeLine = (cart, productId) => { cart.lines = cart.lines.filter(l => l.product_id !== productId); };

export const lineGross = l => l.qty * l.unit_price;
export const lineNet = l => lineGross(l) - l.discount;

/** invoice discount in paisa. {mode:'amount'|'percent', value:text}. Returns {ok, minor} or {ok:false,error} */
export function invoiceDiscount(d, netMinor) {
  const text = String(d.value ?? '').trim();
  if (!text) return { ok: true, minor: 0 };
  if (d.mode === 'percent') {
    const n = Number(text);
    if (!Number.isFinite(n) || n < 0 || n > 100 || !/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false, error: 'Percent must be between 0 and 100.' };
    return { ok: true, minor: Math.round(netMinor * n / 100) };
  }
  const r = parseMoney(text);
  if (!r.ok) return { ok: false, error: 'Enter the discount like 50 or 50.50.' };
  return { ok: true, minor: toMinor(r.value) };
}

export function totals(cart) {
  const gross = cart.lines.reduce((a, l) => a + lineGross(l), 0);
  const lineDisc = cart.lines.reduce((a, l) => a + l.discount, 0);
  const net = gross - lineDisc;
  const inv = invoiceDiscount(cart.discount, net);
  const invDisc = inv.ok ? inv.minor : 0;
  const total = net - invDisc;
  const paidIn = cart.payments.reduce((a, p) => a + p.amount, 0);
  const cash = cart.payments.filter(p => p.method === 'cash').reduce((a, p) => a + p.amount, 0);
  const change = Math.max(paidIn - total, 0);
  const paid = paidIn - change;
  return { gross, lineDisc, net, invDisc, discountError: inv.ok ? null : inv.error, total, paidIn, cash, change, paid, due: total - paid };
}

export function addPayment(cart, method, text, reference = '') {
  if (!METHODS.some(([k]) => k === method)) return { ok: false, error: 'Choose a payment method.' };
  const r = parseMoney(text);
  if (!r.ok || r.value <= 0) return { ok: false, error: 'Enter an amount like 500 or 500.50.' };
  cart.payments.push({ method, amount: toMinor(r.value), reference: String(reference).trim() });
  return { ok: true };
}
export const removePayment = (cart, i) => { cart.payments.splice(i, 1); };

/** -> {ok, errors[]} */
export function validateSale(cart, { allowNegative = false } = {}) {
  const errors = [];
  if (!cart.lines.length) errors.push('Add at least one product.');
  const perProduct = new Map();
  for (const l of cart.lines) {
    if (!Number.isInteger(l.qty) || l.qty < 1) errors.push(`${l.name}: quantity must be 1 or more.`);
    if (l.unit_price < 0) errors.push(`${l.name}: price cannot be negative.`);
    if (l.discount < 0 || l.discount > lineGross(l)) errors.push(`${l.name}: discount cannot be more than the line amount.`);
    perProduct.set(l.product_id, { name: l.name, stock: l.stock, qty: (perProduct.get(l.product_id)?.qty || 0) + l.qty });
  }
  if (!allowNegative) for (const p of perProduct.values()) if (p.qty > p.stock) errors.push(`Not enough stock for ${p.name}: only ${p.stock} in stock.`);
  const t = totals(cart);
  if (t.discountError) errors.push(t.discountError);
  else if (t.invDisc > t.net) errors.push('The discount is more than the total.');
  if (cart.lines.length && !t.discountError && t.total <= 0) errors.push('The total must be more than zero.');
  if (t.change > t.cash) errors.push('Extra money can be given back only from cash.');
  if (t.due > 0 && !cart.customer) errors.push('Choose a customer to sell with due.');
  return { ok: errors.length === 0, errors };
}

/** Payload for the database function post_sale(p) */
export function buildPayload(cart, idempotencyKey, note = '') {
  const t = totals(cart);
  return {
    idempotency_key: idempotencyKey,
    customer_id: cart.customer ? cart.customer.id : null,
    discount: fromMinor(t.invDisc),
    note: note || null,
    items: cart.lines.map(l => ({ product_id: l.product_id, qty: l.qty, unit_price: fromMinor(l.unit_price), discount: fromMinor(l.discount) })),
    payments: cart.payments.map(p => ({ method: p.method, amount: fromMinor(p.amount), reference: p.reference || null })),
  };
}

export const newKey = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : 'k' + Date.now() + Math.random().toString(16).slice(2));
