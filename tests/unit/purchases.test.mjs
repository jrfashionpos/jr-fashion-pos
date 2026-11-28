// Run: node tests/unit/purchases.test.mjs   (no dependencies)
import * as P from '../../public/js/modules/purchase-logic.js';
import * as L from '../../public/js/modules/purchases-logic.js';
import { DEFAULT_COST_MAP } from '../../public/js/modules/settings-logic.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const prod = (id, name = 'Item ' + id) => ({ id, name, product_code: '10' + id, stock: 4 });
const cost = (taka, code = 'sLL') => ({ cost_minor: P.toMinor(taka), cost_code: code });
const U = '123e4567-e89b-42d3-a456-426614174000';

let p = P.newPurchase();
P.addProduct(p, prod(1), cost(450, 'AsL'));
t('add product defaults to its current cost', p.lines[0].unit_cost === 45000 && p.lines[0].current_cost === 45000 && p.lines[0].current_code === 'AsL' && p.lines[0].qty === 1);
P.addProduct(p, prod(1), cost(450));
t('same product again = qty + 1', p.lines.length === 1 && p.lines[0].qty === 2);
t('line total', P.lineTotal(p.lines[0]) === 90000);
t('set qty valid / invalid', P.setQty(p.lines[0], '10') === 10 && P.setQty(p.lines[0], '0') === 10 && P.setQty(p.lines[0], '1.5') === 10);
t('set cost', P.setCost(p.lines[0], '460.50') && p.lines[0].unit_cost === 46050 && !P.setCost(p.lines[0], 'x') && !P.setCost(p.lines[0], '-1'));
t('zero cost allowed (free sample)', P.setCost(p.lines[0], '0') && p.lines[0].unit_cost === 0);

// update-cost rules
p = P.newPurchase(); const l = P.addProduct(p, prod(2), cost(450));
t('cannot update cost when it is the same', !P.canUpdateCost(l));
P.setCost(l, '480'); t('whole taka and different -> can update', P.canUpdateCost(l));
l.update_cost = true; P.setCost(l, '480.50');
t('decimal cost cannot become the product cost (and the tick is cleared)', !P.canUpdateCost(l) && l.update_cost === false);
t('encode 450 with the default mapping = AsL', P.encodeCost(450, DEFAULT_COST_MAP) === 'AsL');
t('encode 0 = L', P.encodeCost(0, DEFAULT_COST_MAP) === 'L');
t('encode decimal / negative = null', P.encodeCost(450.5, DEFAULT_COST_MAP) === null && P.encodeCost(-1, DEFAULT_COST_MAP) === null);
t('encode with an incomplete mapping = null', P.encodeCost(99, { R: 2 }) === null);
t('encode round trips with the old default (500 = sLL)', P.encodeCost(500, DEFAULT_COST_MAP) === 'sLL');

// totals / discount / payments
p = P.newPurchase(); P.addProduct(p, prod(1), cost(100)); P.addProduct(p, prod(2), cost(250));
p.lines[0].qty = 10; p.lines[1].qty = 4;
let tt = P.totals(p);
t('subtotal', tt.subtotal === 100000 + 100000);
p.discount = { mode: 'amount', value: '500' };
t('discount amount', P.totals(p).disc === 50000 && P.totals(p).total === 150000);
p.discount = { mode: 'percent', value: '10' };
t('discount percent', P.totals(p).disc === 20000);
p.discount = { mode: 'amount', value: '9999999' };
t('discount more than subtotal rejected', !P.validatePurchase({ ...p, supplier: { id: 's' } }).ok);
p.discount = { mode: 'amount', value: '' };
t('add payment', P.addPayment(p, 'cash', '1000').ok && P.totals(p).paid === 100000 && P.totals(p).due === 100000);
t('bad payment rejected', !P.addPayment(p, 'cash', '0').ok && !P.addPayment(p, 'gold', '5').ok);
t('no supplier = invalid', P.validatePurchase(p).errors.some(e => /supplier/i.test(e)));
p.supplier = { id: 's1', name: 'Karim' };
t('valid with supplier, partial payment leaves due', P.validatePurchase(p).ok && P.totals(p).due === 100000);
P.addPayment(p, 'bkash', '1500');
t('overpaying is blocked (no change on purchases)', P.totals(p).overpaid === 50000 && !P.validatePurchase(p).ok);
t('empty purchase invalid', !P.validatePurchase({ ...P.newPurchase(), supplier: { id: 's' } }).ok);

// payload
p = P.newPurchase(); p.supplier = { id: 'sup-1' }; p.reference = ' INV-77 '; p.date = '2026-11-20';
const a = P.addProduct(p, prod(7), cost(450, 'AsL')); a.qty = 3; P.setCost(a, '500'); a.update_cost = true;
const b = P.addProduct(p, prod(8), cost(100)); P.setCost(b, '120.50'); b.update_cost = true;
P.addPayment(p, 'cash', '500', 'slip');
const pl = P.buildPayload(p, 'key-9', 'note');
t('payload header', pl.idempotency_key === 'key-9' && pl.supplier_id === 'sup-1' && pl.reference === 'INV-77' && pl.purchase_date === '2026-11-20' && pl.note === 'note');
t('payload items in taka', pl.items[0].unit_cost === 500 && pl.items[0].qty === 3 && pl.items[1].unit_cost === 120.5);
t('update_cost sent only when it is allowed', pl.items[0].update_cost === true && pl.items[1].update_cost === false);
t('payload payments', JSON.stringify(pl.payments) === '[{"method":"cash","amount":500,"reference":"slip"}]');

// list query
const q = (v, today = '2026-11-22') => decodeURIComponent(L.buildPurchasesQuery(v, today));
t('list targets purchases, newest first, 25 per page', q({}).startsWith('/rest/v1/purchases?') && q({}).includes('order=created_at.desc,id.asc') && /limit=25&offset=0$/.test(q({})));
t('list search covers number, supplier, reference', q({ q: 'karim' }).includes('or=(purchase_no.ilike.*karim*,supplier_name.ilike.*karim*,reference.ilike.*karim*)'));
t('today preset uses purchase_date', q({ preset: 'today' }).includes('purchase_date=gte.2026-11-22') && q({ preset: 'today' }).includes('purchase_date=lte.2026-11-22'));
t('payment filters', q({ pay: 'unpaid' }).includes('paid=eq.0') && q({ pay: 'paid' }).includes('due=eq.0') && q({ pay: 'partial' }).includes('paid=gt.0'));
t('payment filter adds status received once', (q({ pay: 'paid' }).match(/status=eq/g) || []).length === 1);
t('status cancelled', q({ status: 'voided' }).includes('status=eq.voided'));
t('supplier filter', q({ supplier: U }).includes('supplier_id=eq.' + U) && !/supplier_id=eq/.test(q({ supplier: 'x&a=1' })));
t('method joins payments', q({ method: 'cash' }).includes('purchase_payments!inner(method)') && !/purchase_payments/.test(q({ method: 'zzz' })));
t('list query asks for no cost-of-goods columns', !/profit/i.test(L.PURCHASE_SELECT));
t('state helper reused', L.payState({ status: 'completed', due: 0, paid: 5 }) === 'paid');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
