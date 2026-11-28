// Run: node tests/unit/legacy-import.test.mjs   (no dependencies)
import * as L from '../../public/js/modules/legacy-import.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };

const file = (data, extra = {}) => ({ app: 'JR POS', type: 'FULL_BACKUP', version: '3.2', data, ...extra });
const data = {
  jrProducts: JSON.stringify([
    { id: 'p1', productCode: '1084', name: 'Shirt', barcode: '1084-sLL', buyingCode: 'sLL', buyingPrice: 450, sellingPrice: 700, lowStockAlert: 2, openingStock: 10 },
    { id: 'p2', productCode: '1083', name: 'Pant', buyingCode: 'rA', buyingPrice: '1,000', selling_price: 1500 },
    { id: 'p3', productCode: '1084', name: 'Dup code', barcode: 'x' },
    { id: 'p4', name: 'No code' },
  ]),
  jrStockMoves: [{ productId: 'p1', qty: -3, type: 'out' }, { productId: 'p1', qty: 5 }, { productId: 'p1', qty: 2, type: 'damage' }, { productId: 'zz', qty: 1 }],
  jrCustomers: [
    { id: 'c1', name: 'Karim', phone: '+8801712345678', currentDue: 1500 },
    { id: 'c2', name: 'Rina', phone: '12345', currentDue: '2,000.50', address: 'Dhaka' },
    { id: 'c3', name: 'Paid up', mobile: '01812345678', currentDue: 0 },
    { id: 'c4', name: '', currentDue: 5 },
    { id: 'c5', name: 'Minus', currentDue: -40 },
  ],
};
const r = L.convertLegacy(file(data));
t('converts', r.ok);
t('detect: wrong type refused', !L.convertLegacy({ type: 'X', version: '3.2', data: {} }).ok);
t('detect: wrong version refused', !L.convertLegacy({ type: 'FULL_BACKUP', version: '2.0', data: {} }).ok);
t('detect: junk refused', !L.convertLegacy(null).ok && !L.convertLegacy('abc').ok);
t('JSON-string and array keys both read', r.payload.products.length === 2 && r.payload.customers.length === 4);
const p1 = r.payload.products[0], p2 = r.payload.products[1];
t('product code and barcode kept exactly', p1.product_code === '1084' && p1.barcode === '1084-sLL' && p1.cost_code === 'sLL');
t('missing barcode falls back to the product code', p2.barcode === '1083');
t('prices parsed incl. commas', p1.purchase_cost === 450 && p2.purchase_cost === 1000 && p2.selling_price === 1500);
t('stock = opening + signed moves (out negated, damage negated)', L.productStock(p1) === 10 - 3 + 5 - 2);
t('moves of unknown product ignored', r.preview.stockUnits === 10 + 0);
t('repeated product code skipped with a message', r.issues.some(i => i.includes('Dup code')));
t('product without code skipped', r.issues.some(i => i.includes('No code')));
t('next product code = max + 1', r.payload.next_code === 1085);
const c = r.payload.customers;
t('+880 mobile normalised', c[0].mobile === '01712345678');
t('bad mobile -> null and kept in the note', c[1].mobile === null && c[1].note.includes('12345'));
t('current due becomes the opening due', c[0].due === 1500 && c[1].due === 2000.5);
t('zero and negative due -> no due', c[2].due === 0 && c[3].due === 0);
t('customer without name skipped', !c.some(x => x.legacy_id === 'c4') && r.issues.some(i => i.includes('no name')));
t('preview totals', r.preview.customersWithDue === 2 && r.preview.dueTotal === 3500.5 && r.preview.customers === 4);
t('mobile helper', L.cleanMobile('01712-345678') === '01712345678' && L.cleanMobile('8801712345678') === '01712345678' && L.cleanMobile('1712345678') === '01712345678' && L.cleanMobile('0112345678') === null);
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
