// Run: node tests/unit/pos.test.mjs   (no dependencies)
import * as P from '../../public/js/modules/pos-logic.js';
import { normalizeBdMobile, isValidBdMobile, whatsappNumber } from '../../public/js/core/phone.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const prod = (id, price, stock = 10, name = 'Item ' + id) => ({ id, name, product_code: '10' + id, barcode: '10' + id + '-sLL', selling_price: price, stock });
const cartWith = (...ps) => { const c = P.newCart(); ps.forEach(p => P.addProduct(c, p)); return c; };

t('toMinor avoids float errors (0.1 + 0.2 style)', P.toMinor(0.29) === 29 && P.toMinor(19.99) === 1999 && P.toMinor('1250.5') === 125050);
t('money display', P.money(85000) === '850' && P.money(85050) === '850.50');
let c = cartWith(prod(1, 850));
t('add product', c.lines.length === 1 && c.lines[0].qty === 1 && c.lines[0].unit_price === 85000);
P.addProduct(c, prod(1, 850));
t('scan same product again = qty + 1 (one line)', c.lines.length === 1 && c.lines[0].qty === 2);
t('line gross and net', P.lineGross(c.lines[0]) === 170000 && P.lineNet(c.lines[0]) === 170000);
t('set qty valid', P.setQty(c.lines[0], '5') === 5);
t('set qty invalid keeps old', P.setQty(c.lines[0], '0') === 5 && P.setQty(c.lines[0], '2.5') === 5 && P.setQty(c.lines[0], 'x') === 5);
t('set price', P.setPrice(c.lines[0], '800.50') && c.lines[0].unit_price === 80050 && !P.setPrice(c.lines[0], '-1'));
t('line discount set/clear', P.setLineDiscount(c.lines[0], '100') && c.lines[0].discount === 10000 && P.setLineDiscount(c.lines[0], '') && c.lines[0].discount === 0 && !P.setLineDiscount(c.lines[0], 'abc'));

c = cartWith(prod(1, 850), prod(2, 1200.5));
c.lines[0].qty = 2; c.lines[0].discount = P.toMinor(50);
let tt = P.totals(c);
t('totals: gross, item discount, net', tt.gross === 170000 + 120050 && tt.lineDisc === 5000 && tt.net === 170000 + 120050 - 5000);
c.discount = { mode: 'amount', value: '100' };
t('invoice discount amount', P.totals(c).invDisc === 10000 && P.totals(c).total === tt.net - 10000);
c.discount = { mode: 'percent', value: '10' };
t('invoice discount percent of net', P.totals(c).invDisc === Math.round(tt.net * 0.10));
c.discount = { mode: 'percent', value: '101' };
t('percent over 100 is an error', P.totals(c).discountError && !P.validateSale(c).ok);
c.discount = { mode: 'amount', value: '99999' };
t('discount bigger than total rejected', !P.validateSale(c).ok);
c.discount = { mode: 'amount', value: '' };

// payments
c = cartWith(prod(1, 850)); c.discount = { mode: 'amount', value: '' };
t('add payment ok', P.addPayment(c, 'cash', '500').ok && c.payments[0].amount === 50000);
t('add payment rejects bad/zero/method', !P.addPayment(c, 'cash', '0').ok && !P.addPayment(c, 'cash', 'x').ok && !P.addPayment(c, 'gold', '5').ok);
tt = P.totals(c);
t('partial payment leaves due', tt.paid === 50000 && tt.due === 35000 && tt.change === 0);
t('due without customer blocked', P.validateSale(c).errors.some(e => /customer/i.test(e)));
c.customer = { id: 'c1', name: 'Rahim' };
t('due with customer allowed', P.validateSale(c).ok);
P.addPayment(c, 'bkash', '350');
t('exact payment: no due, no change', P.totals(c).due === 0 && P.totals(c).change === 0 && P.validateSale(c).ok);
c.customer = null; c.payments = [];
P.addPayment(c, 'cash', '1000');
tt = P.totals(c);
t('cash overpayment becomes change', tt.change === 15000 && tt.paid === 85000 && tt.due === 0 && P.validateSale(c).ok);
c.payments = []; P.addPayment(c, 'bkash', '1000');
t('overpaying by bKash is blocked', P.totals(c).change === 15000 && !P.validateSale(c).ok);
c.payments = []; P.addPayment(c, 'bkash', '800'); P.addPayment(c, 'cash', '100');
t('mixed payments: change only from cash', P.totals(c).change === 5000 && P.totals(c).cash === 10000 && P.validateSale(c).ok);
P.removePayment(c, 0);
t('remove payment', c.payments.length === 1);

// stock rules
c = cartWith(prod(1, 100, 2)); c.lines[0].qty = 3; P.addPayment(c, 'cash', '300');
t('not enough stock blocked', !P.validateSale(c).ok && /Not enough stock/.test(P.validateSale(c).errors[0]));
t('allowed when negative stock is enabled', P.validateSale(c, { allowNegative: true }).ok);
c = cartWith(prod(1, 100, 5)); c.lines.push({ ...c.lines[0] }); c.lines[0].qty = 3; c.lines[1].qty = 3; P.addPayment(c, 'cash', '600');
t('same product on two lines is checked together', !P.validateSale(c).ok);
t('empty cart rejected', !P.validateSale(P.newCart()).ok);
c = cartWith(prod(1, 100, 5)); c.lines[0].discount = 10000; P.addPayment(c, 'cash', '1');
t('100% discounted sale (total 0) rejected', P.totals(c).total === 0 && !P.validateSale(c).ok);

// payload
c = cartWith(prod(7, 850), prod(8, 99.5)); c.lines[0].qty = 2; c.lines[0].discount = 5000; c.customer = { id: 'cust-1' }; c.discount = { mode: 'amount', value: '10' };
P.addPayment(c, 'cash', '500', 'slip 1');
const pl = P.buildPayload(c, 'key-1', 'gift');
t('payload items in taka', String(pl.items[0].product_id) === '7' && pl.items[0].qty === 2 && pl.items[0].unit_price === 850 && pl.items[0].discount === 50 && pl.items[1].unit_price === 99.5);
t('payload totals fields', pl.idempotency_key === 'key-1' && pl.customer_id === 'cust-1' && pl.discount === 10 && pl.note === 'gift');
t('payload payments', JSON.stringify(pl.payments) === '[{"method":"cash","amount":500,"reference":"slip 1"}]');
c.customer = null;
t('walk-in payload has null customer', P.buildPayload(c, 'k').customer_id === null);
t('keys are unique', P.newKey() !== P.newKey());

// phone
t('phone plain', normalizeBdMobile('01712345678') === '01712345678');
t('phone +880', normalizeBdMobile('+8801712345678') === '01712345678');
t('phone 880', normalizeBdMobile('8801712345678') === '01712345678');
t('phone with spaces/dash', normalizeBdMobile('01712-345 678') === '01712345678');
t('phone missing 0', normalizeBdMobile('1712345678') === '01712345678');
t('phone invalid', normalizeBdMobile('0171234') === null && normalizeBdMobile('02123456789') === null && !isValidBdMobile('abc') && normalizeBdMobile('') === null);
t('whatsapp number', whatsappNumber('01712345678') === '8801712345678' && whatsappNumber('x') === null);
{
const map = (await import('../../public/js/modules/settings-logic.js')).DEFAULT_COST_MAP;
const letters = (await import('../../public/js/modules/settings-logic.js')).mapToLetters(map);
const good = { name: ' Shirt ', cost_code: letters[1] + letters[0], qty: '2', selling_price: '500' };
const r = P.validateManualItem(good, map);
t('manual item valid', r.ok && r.values.name === 'Shirt' && r.values.opening_stock === 2 && r.values.selling_price === 500);
const bad = P.validateManualItem({ name: '', cost_code: '', qty: '0', selling_price: '0' }, map);
t('manual item rejects empty/zero', !bad.ok && ['name', 'cost_code', 'qty', 'selling_price'].every(k => bad.errors[k]));
t('manual item needs quantity', !P.validateManualItem({ ...good, qty: '' }, map).ok);
}
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
