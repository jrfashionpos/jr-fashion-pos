/*
FILE: public/js/modules/product-logic.js
PURPOSE: Pure rules for the Product form: money/number parsing, validation, barcode building and warnings. No DOM; unit-tested.
STATUS: written (Task 9)
*/
import { decodeWithMap } from './settings-logic.js';

export const MAX_PRICE = 9999999.99;
export const MAX_QTY = 1000000;

/** "1,250.5" -> 1250.5 ; at most 2 decimals */
export function parseMoney(input) {
  const s = String(input ?? '').replace(/[\s,]/g, '');
  if (!s) return { ok: false, error: 'required' };
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { ok: false, error: 'bad' };
  const v = Number(s);
  if (v > MAX_PRICE) return { ok: false, error: 'big' };
  return { ok: true, value: v };
}

/** whole number >= 0; empty -> {ok,value:null} */
export function parseWhole(input) {
  const s = String(input ?? '').replace(/[\s,]/g, '');
  if (!s) return { ok: true, value: null };
  if (!/^\d+$/.test(s)) return { ok: false, error: 'bad' };
  const v = Number(s);
  if (v > MAX_QTY) return { ok: false, error: 'big' };
  return { ok: true, value: v };
}

export const buildBarcode = (productCode, costCode) => `${productCode}-${String(costCode).trim()}`;

/**
 * v: {name, category_id, cost_code, selling_price, opening_stock, low_stock, description, status}
 * opts: {mode:'add'|'edit', costMap}
 */
export function validateProduct(v, { mode = 'add', costMap } = {}) {
  const errors = {};
  const name = String(v.name ?? '').replace(/\s+/g, ' ').trim();
  const cost_code = String(v.cost_code ?? '').trim();
  const description = String(v.description ?? '').trim();
  const status = v.status || 'active';

  if (!name) errors.name = 'Product name is required.';
  else if (name.length > 120) errors.name = 'Use at most 120 characters.';

  if (!cost_code) errors.cost_code = 'Purchase cost code is required.';
  else if (cost_code.length > 20) errors.cost_code = 'Use at most 20 letters.';
  else if (!costMap || decodeWithMap(cost_code, costMap) === null) errors.cost_code = 'This code has letters that are not in your Cost Code Mapping (Settings).';

  const price = parseMoney(v.selling_price);
  if (!price.ok) errors.selling_price = price.error === 'required' ? 'Selling price is required.' : price.error === 'big' ? 'Price is too large.' : 'Enter a number like 850 or 850.50.';

  let opening = { ok: true, value: 0 };
  if (mode === 'add') {
    opening = parseWhole(v.opening_stock);
    if (!opening.ok) errors.opening_stock = 'Enter a whole number (0 or more).';
    else if (opening.value === null) opening = { ok: true, value: 0 };
  }

  const low = parseWhole(v.low_stock);
  if (!low.ok) errors.low_stock = 'Enter a whole number (0 or more).';

  if (description.length > 500) errors.description = 'Use at most 500 characters.';
  if (!['active', 'inactive'].includes(status)) errors.status = 'Choose Active or Inactive.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, errors: {}, values: {
    name, category_id: v.category_id || null, cost_code, selling_price: price.value,
    opening_stock: opening.value, low_stock: low.value, description: description || null, status } };
}

/** What barcode the form will save. Add: assigned by the database (null). Edit: follows the cost code unless "keep" is ticked. */
export function barcodeToSave({ mode, productCode, costCode, currentBarcode, keepBarcode }) {
  if (mode === 'add') return null;
  return keepBarcode ? currentBarcode : buildBarcode(productCode, costCode);
}

/** Text shown in the live preview */
export function previewBarcode({ mode, productCode, nextCodeText, costCode, currentBarcode, keepBarcode }) {
  const cost = String(costCode ?? '').trim();
  if (!cost) return null;
  if (mode === 'add') return buildBarcode(nextCodeText, cost);
  return keepBarcode ? currentBarcode : buildBarcode(productCode, cost);
}

export function mapDbError(r) {
  const m = (r && r.error) || '';
  if (r && r.networkError) return { field: null, message: 'Cannot reach the server. Nothing was saved.' };
  if (/barcode already exists/i.test(m)) return { field: 'cost_code', message: 'This barcode already exists on another product.' };
  if (/cost code/i.test(m)) return { field: 'cost_code', message: 'The database does not accept this cost code. Check Settings → Cost Code Mapping.' };
  if (/selling price/i.test(m)) return { field: 'selling_price', message: 'Invalid selling price.' };
  if (/name is required/i.test(m)) return { field: 'name', message: 'Product name is required.' };
  if (/Not allowed/i.test(m)) return { field: null, message: 'Not allowed. Sign in as the shop owner.' };
  return { field: null, message: m || 'Something went wrong. Nothing was saved.' };
}
