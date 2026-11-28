// Run: node tests/unit/returns.test.mjs   (no dependencies)
import * as R from '../../public/js/modules/returns-logic.js';
import * as I from '../../public/js/core/invoice.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const U = '123e4567-e89b-42d3-a456-426614174000';

// ---- exact rational maths (matches the database: round(line_total * sale_total / items_net * qty / sold, 2)) ----
const v = o => R.lineValueMinor({ lineTotalMinor: 170000, saleTotalMinor: 170000, itemsNetMinor: 170000, soldQty: 2, qty: 1, ...o });
t('no invoice discount: one of two = half the line', v() === 85000);
t('all returned = the whole line', v({ qty: 2 }) === 170000);
t('invoice discount is shared: sale total 10% under the lines', v({ saleTotalMinor: 153000 }) === 76500);
t('rounds to the nearest paisa (half up)', R.lineValueMinor({ lineTotalMinor: 10000, saleTotalMinor: 10000, itemsNetMinor: 30000, soldQty: 1, qty: 1 }) === 3333);
t('half paisa rounds up', R.lineValueMinor({ lineTotalMinor: 1, saleTotalMinor: 1, itemsNetMinor: 2, soldQty: 1, qty: 1 }) === 1);
t('big numbers stay exact (299999999.67 paisa rounds to 300000000)', R.lineValueMinor({ lineTotalMinor: 900000000, saleTotalMinor: 899999999, itemsNetMinor: 900000000, soldQty: 3, qty: 1 }) === 300000000);
t('zero / bad inputs give 0', R.lineValueMinor({ lineTotalMinor: 100, saleTotalMinor: 100, itemsNetMinor: 0, soldQty: 1, qty: 1 }) === 0 && v({ qty: 0 }) === 0 && v({ soldQty: 0 }) === 0);

// ---- a sale: Shirt 2 x 850 (disc 50) = 1650, Cap 1 x 300 = 300; items net 1950; invoice discount 150 -> total 1800 ----
const sale = { id: U, invoice_no: 'INV-0007', created_at: '2026-11-21T12:46:15Z', customer_id: 'c1', customer_name: 'Rahim', total: 1800, due: 800 };
const rows = [
  { id: 'i2', line_no: 2, product_id: 'p2', product_name: 'Cap', qty: 1, returned: 0, returnable: 1, unit_price: 300, discount: 0, line_total: 300 },
  { id: 'i1', line_no: 1, product_id: 'p1', product_name: 'Shirt', qty: 2, returned: 0, returnable: 2, unit_price: 850, discount: 50, line_total: 1650 }];
let ret = R.startReturn(sale, rows);
t('lines come in the order sold', ret.lines.map(l => l.name).join() === 'Shirt,Cap');
t('money kept in paisa', ret.lines[0].line_total === 165000 && ret.sale.totalMinor === 180000 && ret.sale.dueMinor === 80000);
t('items net', R.itemsNet(ret) === 195000);
ret.lines[0].qty = 1;
t('one shirt = 1650/2 * 1800/1950 = 761.54', R.lineValue(ret, ret.lines[0]) === 76154);
t('nothing chosen yet -> value 0 for the cap', R.lineValue(ret, ret.lines[1]) === 0);
ret.lines[1].qty = 1;
t('total value of chosen lines', R.totalValue(ret) === 76154 + 27692);
R.setQty(ret.lines[0], '9');
t('quantity is capped at what is returnable', ret.lines[0].qty === 2);
t('bad quantity text keeps the old value', R.setQty(ret.lines[0], 'x') === 2 && R.setQty(ret.lines[0], '1.5') === 2 && R.setQty(ret.lines[0], '-1') === 2);
R.setQty(ret.lines[0], '0'); R.setQty(ret.lines[1], '0');
t('chosen() ignores zero lines', R.chosen(ret).length === 0);

// whole sale returned = exactly the sale total (the maths shares the discount without losing paisa here)
ret.lines[0].qty = 2; ret.lines[1].qty = 1;
t('returning everything = the sale total', R.totalValue(ret) === 180000);

// ---- settlement ----
ret = R.startReturn(sale, rows); ret.customerDue = 1200; ret.priorAdjusted = 0;
ret.lines[0].qty = 1;                      // value 761.54
t('suggestion: min(value, due left on this sale, customer due)', R.suggestAdjustment(ret) === 76154);
ret.priorAdjusted = 750;                    // 750 of the 800 sale due already taken off by earlier returns
t('suggestion respects what is left of THIS sale\'s due', R.suggestAdjustment(ret) === 5000);
ret.priorAdjusted = 0; ret.customerDue = 300;
t('suggestion respects the customer\'s current due', R.suggestAdjustment(ret) === 30000);
const walkin = R.startReturn({ ...sale, customer_id: null }, rows); walkin.lines[0].qty = 1;
t('walk-in sale: nothing to reduce', R.suggestAdjustment(walkin) === 0);
ret.customerDue = 1200; ret.adjustment = '300';
let st = R.settlement(ret);
t('settlement: refund = value - due reduction', st.value === 76154 && st.adj === 30000 && st.refund === 46154);
ret.adjustment = '';
t('empty adjustment = 0', R.settlement(ret).adj === 0 && R.settlement(ret).refund === 76154);
ret.adjustment = 'abc';
t('bad adjustment flagged', R.settlement(ret).adjustmentInvalid === true);

// ---- validation ----
const ok = () => { const r = R.startReturn(sale, rows); r.customerDue = 1200; r.lines[0].qty = 1; r.reason = 'Wrong size'; r.method = 'cash'; return r; };
t('valid return', R.validateReturn(ok(), { today: '2026-11-22' }).ok);
t('needs a sale', !R.validateReturn(R.newReturn()).ok);
let r = ok(); r.lines[0].qty = 0;
t('needs at least one item', R.validateReturn(r).errors.some(e => /at least one item/.test(e)));
r = ok(); r.reason = '';
t('needs a reason', R.validateReturn(r).errors.some(e => /reason/i.test(e)));
r = ok(); r.lines[0].qty = 5;
t('over-quantity is an error (the UI caps it, the check still holds)', R.validateReturn(r).errors.some(e => /only 2/.test(e)));
r = ok(); r.adjustment = '99999';
t('due reduction more than the value', R.validateReturn(r).errors.some(e => /more than the return value/.test(e)));
r = ok(); r.customerDue = 100; r.adjustment = '500';
t('due reduction more than the customer\'s due', R.validateReturn(r).errors.some(e => /current due/.test(e)));
r = R.startReturn({ ...sale, customer_id: null }, rows); r.lines[0].qty = 1; r.reason = 'Wrong size'; r.adjustment = '100';
t('walk-in cannot reduce a due', R.validateReturn(r).errors.some(e => /sale to a customer/.test(e)));
r = ok(); r.date = '2026-12-01';
t('future date rejected', R.validateReturn(r, { today: '2026-11-22' }).errors.some(e => /future/.test(e)));
r = ok(); r.lines[0].condition = 'broken';
t('unknown condition rejected', !R.validateReturn(r).ok);
r = ok(); r.method = 'gold'; r.adjustment = '0';
t('bad refund method rejected when money goes back', !R.validateReturn(r).ok);

// ---- payload ----
r = ok(); r.lines[0].condition = 'damaged'; r.adjustment = '300'; r.note = ' torn '; r.date = '2026-11-20'; r.method = 'bkash';
const pl = R.buildPayload(r, 'key-1');
t('payload header', pl.idempotency_key === 'key-1' && pl.sale_id === U && pl.return_date === '2026-11-20' && pl.reason === 'Wrong size' && pl.note === 'torn');
t('payload settlement in taka', pl.due_adjustment === 300 && pl.refund_method === 'bkash');
t('payload items', JSON.stringify(pl.items) === '[{"sale_item_id":"i1","qty":1,"condition":"damaged"}]');
r = ok(); r.adjustment = '761.54';
t('no refund method when nothing is refunded', R.buildPayload(r, 'k').refund_method === null);
r = ok(); r.reason = 'Other'; r.note = 'gift';
t('"Other" carries the note into the reason', R.buildPayload(r, 'k').reason === 'Other: gift');

// ---- list query ----
const q = (x, today = '2026-11-22') => decodeURIComponent(R.buildReturnsQuery(x, today));
t('list targets return_list, newest first, 25 per page', q({}).startsWith('/rest/v1/return_list?') && q({}).includes('order=created_at.desc,id.asc') && /limit=25&offset=0$/.test(q({})));
t('search covers return no, invoice, customer', q({ q: 'rahim' }).includes('or=(return_no.ilike.*rahim*,invoice_no.ilike.*rahim*,customer_name.ilike.*rahim*)'));
t('date preset uses return_date', q({ preset: 'today' }).includes('return_date=gte.2026-11-22') && q({ preset: 'week' }).includes('return_date=gte.2026-11-16'));
t('status and damaged filters', q({ status: 'voided' }).includes('status=eq.voided') && q({ damaged: true }).includes('has_damaged=eq.true'));
t('bad dates ignored', !/return_date=(gte|lte)/.test(q({ preset: 'custom', from: 'x&a=1', to: '2026-1-1' })));
t('paging', /limit=50&offset=100$/.test(q({ pageSize: 50, page: 3 })));
t('filter summary', R.filterSummary({ preset: 'today', status: 'voided', damaged: true, q: 'x' }, '2026-11-22') === 'Today (2026-11-22 to 2026-11-22)  ·  Cancelled  ·  With damaged items  ·  Search: "x"');

// ---- receipt model: never any cost ----
const row = { id: U, return_no: 'RET-0002', invoice_no: 'INV-0007', created_at: '2026-11-21T12:46:15Z', customer_name: 'Rahim', total: 761.54, due_adjustment: 300, refund_amount: 461.54, refund_method: 'bkash', reason: 'Wrong size', status: 'completed' };
const items = [{ product_name: 'Shirt', qty: 1, unit_price: 850, line_value: 761.54, condition: 'damaged', line_no: 1, unit_cost: 400 }];
const view = I.returnView(row, items, { shop_name: 'Jr fashion' });
t('receipt model', view.returnNo === 'RET-0002' && view.total === 761.54 && view.dueAdjustment === 300 && view.refund === 461.54 && view.refundMethod === 'bKash' && view.lines[0].damaged === true);
t('receipt model carries no cost', !/cost|400/.test(JSON.stringify(view)));
t('receipt queries ask for no cost', !/cost|profit/i.test(I.RETURN_FIELDS) && !/cost|profit/i.test(I.returnItemsUrl(U)));
t('cancelled return flagged', I.returnView({ ...row, status: 'voided', void_reason: 'mistake' }, items).voided === true);
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
