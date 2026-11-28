/*
FILE: public/js/modules/legacy-import.js
PURPOSE: Reads the OLD app's backup file (JR-POS-Full-Backup, version 3.2, localStorage dump) and converts it into
         the payload for the database function import_legacy(): products (+ opening stock + stock moves) and
         customers (+ current due as opening due). Pure functions, no network. Rules: docs/LEGACY_MIGRATION_MAP.md
PHASE: 9   STATUS: written (Task 26, first part: customers + due, products, stock)
*/

const pick = (o, ...keys) => { for (const k of keys) if (o && o[k] != null && o[k] !== '') return o[k]; return undefined; };
const str = v => (v == null ? '' : String(v).trim());
const num = v => { const n = Number(String(v ?? '').replace(/[,৳\s]/g, '')); return Number.isFinite(n) ? n : null; };
const round2 = n => Math.round(n * 100) / 100;

/** Old data is a localStorage dump: each key may hold an array/object or the same thing as a JSON string. */
export function readKey(data, key) {
  let v = data ? data[key] : undefined;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return undefined; } }
  return v;
}
const asList = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);

/** 01XXXXXXXXX, accepts +88 / 88 / spaces / dashes. Returns null if it is not a valid Bangladesh mobile. */
export function cleanMobile(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('880')) d = d.slice(2);
  if (/^1[3-9]\d{8}$/.test(d)) d = '0' + d;
  return /^01[3-9]\d{8}$/.test(d) ? d : null;
}

export function detectLegacy(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'This is not a backup file.' };
  if (obj.type !== 'FULL_BACKUP') return { ok: false, error: 'This is not an old-app full backup (type FULL_BACKUP is missing).' };
  if (!/^3\./.test(String(obj.version ?? ''))) return { ok: false, error: 'This backup is version ' + (obj.version ?? 'unknown') + '. Only the old app version 3.x can be imported here.' };
  if (!obj.data || typeof obj.data !== 'object') return { ok: false, error: 'The backup has no data section.' };
  return { ok: true };
}

/** Returns { ok, payload, preview, issues[] }. Nothing is sent anywhere. */
export function convertLegacy(obj) {
  const d = detectLegacy(obj);
  if (!d.ok) return { ok: false, error: d.error };
  const data = obj.data, issues = [];

  // ---- products
  const rawProducts = asList(readKey(data, 'jrProducts'));
  const rawMoves = asList(readKey(data, 'jrStockMoves'));
  const movesBy = new Map();
  for (const m of rawMoves) {
    const pid = str(pick(m, 'productId', 'product_id', 'pid'));
    if (!pid) continue;
    let q = num(pick(m, 'qty', 'quantity', 'change', 'qtyChange'));
    if (q == null || q === 0) continue;
    const type = str(pick(m, 'type', 'movementType', 'kind')).toLowerCase();
    if (q > 0 && /(^|[^a-z])(out|damage|sale|remove|minus)/.test(type)) q = -q;
    (movesBy.get(pid) || movesBy.set(pid, []).get(pid)).push({ qty: q, note: str(pick(m, 'note', 'reason')) || null });
  }

  const products = [], seenCode = new Set(), seenBarcode = new Set();
  let maxCode = 0;
  rawProducts.forEach((p, i) => {
    const legacy_id = str(pick(p, 'id', 'productId'));
    const name = str(pick(p, 'name', 'productName', 'title'));
    const product_code = str(pick(p, 'productCode', 'product_code', 'code'));
    const label = name || product_code || '#' + (i + 1);
    if (!legacy_id) { issues.push(`Product ${label}: no id - skipped`); return; }
    if (!name) { issues.push(`Product ${label}: no name - skipped`); return; }
    if (!product_code) { issues.push(`Product ${label}: no Product Code - skipped`); return; }
    const barcode = str(pick(p, 'barcode', 'barCode')) || product_code;
    if (!/^[ -~]{1,40}$/.test(barcode)) { issues.push(`Product ${label}: barcode "${barcode}" is not allowed - skipped`); return; }
    if (seenCode.has(product_code.toLowerCase()) || seenBarcode.has(barcode.toLowerCase())) { issues.push(`Product ${label}: repeated Product Code or barcode in the file - skipped`); return; }
    seenCode.add(product_code.toLowerCase()); seenBarcode.add(barcode.toLowerCase());
    const n = num(product_code.replace(/\D/g, '')); if (n && n > maxCode) maxCode = n;
    const opening = num(pick(p, 'openingStock', 'opening_stock')) ?? 0;
    const moves = movesBy.get(legacy_id) || [];
    products.push({
      legacy_id, product_code, name, barcode,
      category: str(pick(p, 'category', 'categoryName')) || null,
      cost_code: str(pick(p, 'buyingCode', 'costCode', 'cost_code')),
      purchase_cost: num(pick(p, 'buyingPrice', 'purchaseCost', 'purchase_cost')) ?? 0,
      selling_price: num(pick(p, 'sellingPrice', 'selling_price', 'price')) ?? 0,
      low_stock: num(pick(p, 'lowStockAlert', 'low_stock_alert', 'lowStock')) ?? 0,
      opening_stock: opening, moves,
    });
  });

  // ---- customers (current due -> opening due)
  const rawCustomers = asList(readKey(data, 'jrCustomers'));
  const customers = [];
  let badMobile = 0;
  rawCustomers.forEach((c, i) => {
    const legacy_id = str(pick(c, 'id', 'customerId'));
    const name = str(pick(c, 'name', 'customerName', 'fullName'));
    if (!legacy_id || !name) { issues.push(`Customer #${i + 1}: ${!name ? 'no name' : 'no id'} - skipped`); return; }
    const rawMobile = str(pick(c, 'mobile', 'phone', 'phoneNumber', 'mobileNumber'));
    const mobile = cleanMobile(rawMobile);
    let note = str(pick(c, 'note', 'notes')) || '';
    if (rawMobile && !mobile) { badMobile++; note = (note ? note + ' | ' : '') + 'Old mobile: ' + rawMobile; }
    const due = num(pick(c, 'currentDue', 'current_due', 'due'));
    if (due != null && due < 0) issues.push(`Customer ${name}: negative due (${due}) - imported with no due`);
    customers.push({ legacy_id, name, mobile, address: str(pick(c, 'address')) || null, note: note || null, due: due != null && due > 0 ? round2(due) : 0 });
  });
  if (badMobile) issues.push(`${badMobile} customer mobile number(s) are not valid Bangladesh numbers; they were saved in the note instead.`);

  const stockUnits = products.reduce((s, p) => s + p.opening_stock + p.moves.reduce((a, m) => a + m.qty, 0), 0);
  const dueRows = customers.filter(c => c.due > 0);
  const preview = {
    products: products.length, productsInFile: rawProducts.length,
    customers: customers.length, customersInFile: rawCustomers.length,
    customersWithDue: dueRows.length, dueTotal: round2(dueRows.reduce((s, c) => s + c.due, 0)),
    stockUnits: round2(stockUnits), stockMoves: products.reduce((s, p) => s + p.moves.length, 0),
    negativeStock: products.filter(p => p.opening_stock + p.moves.reduce((a, m) => a + m.qty, 0) < 0).length,
    nextCode: maxCode ? maxCode + 1 : null,
  };
  if (!rawProducts.length) issues.push('No products found in this file (key jrProducts is empty).');
  if (!rawCustomers.length) issues.push('No customers found in this file (key jrCustomers is empty).');
  const payload = { next_code: preview.nextCode, products, customers };
  return { ok: true, payload, preview, issues };
}

/** Stock a product will have after import. */
export const productStock = p => round2(p.opening_stock + p.moves.reduce((a, m) => a + m.qty, 0));
