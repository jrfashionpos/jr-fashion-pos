// Run: node tests/unit/stock.test.mjs   (no dependencies)
import * as S from '../../public/js/modules/stock-logic.js';
import * as P from '../../public/js/modules/products-logic.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const today = '2026-11-22';
const U = '123e4567-e89b-42d3-a456-426614174000';

t('qty ok', S.parseQty('12').value === 12 && S.parseQty('1,200').value === 1200);
t('qty zero rejected by default', S.parseQty('0').error === 'zero');
t('qty zero allowed for counts', S.parseQty('0', { allowZero: true }).value === 0);
t('qty decimal rejected', !S.parseQty('2.5').ok);
t('qty negative rejected', !S.parseQty('-3').ok);
t('qty empty rejected', S.parseQty('').error === 'required');
t('qty huge rejected', S.parseQty('99999999').error === 'big');
t('note composed from reason + note', S.composeNote('Damaged', 'torn sleeve') === 'Damaged — torn sleeve' && S.composeNote('Found stock', '') === 'Found stock');
t('Dhaka date is +6h (late UTC evening = next day)', S.todayDhaka(new Date('2026-11-21T20:30:00Z')) === '2026-11-22');
t('Dhaka date normal', S.todayDhaka(new Date('2026-11-22T05:00:00Z')) === '2026-11-22');

const inV = (o = {}) => S.validateStockIn({ qty: '10', reason: 'New stock received', reference: '', note: '', date: '', ...o }, { today });
t('stock in valid', inV().ok && inV().values.qty === 10);
t('stock in date empty -> null (now)', inV().values.date === null);
t('stock in date today -> null', inV({ date: today }).values.date === null);
t('stock in past date kept', inV({ date: '2026-11-01' }).values.date === '2026-11-01');
t('stock in future date rejected', inV({ date: '2026-12-01' }).errors.date);
t('stock in garbage date rejected', inV({ date: '2026-13-45' }).errors.date);
t('stock in needs a reason', inV({ reason: '' }).errors.reason);
t('stock in qty 0 rejected', inV({ qty: '0' }).errors.qty);
t('stock in reference too long', inV({ reference: 'x'.repeat(61) }).errors.reference);
t('stock in note stored with reason', inV({ note: 'box 3' }).values.note === 'New stock received — box 3');

const adj = (o, cur = 8) => S.validateAdjust({ counted: '5', reason: 'Stock count', ...o }, { current: cur, today });
t('adjust down computes diff', adj({}).values.diff === -3);
t('adjust up computes diff', adj({ counted: '11' }).values.diff === 3);
t('adjust equal -> nothing to adjust', adj({ counted: '8' }).errors.counted);
t('adjust to zero allowed', adj({ counted: '0' }).values.diff === -8);
t('adjust needs reason', adj({ reason: '' }).errors.reason);
t('adjust blank count rejected', adj({ counted: '' }).errors.counted);

const dmg = (o, cur = 8) => S.validateDamage({ qty: '2', reason: 'Damaged', ...o }, { current: cur, today });
t('damage valid', dmg({}).ok && dmg({}).values.qty === 2);
t('damage cannot exceed stock', dmg({ qty: '9' }).errors.qty === 'Only 8 in stock.');
t('damage on empty stock', dmg({ qty: '1' }, 0).errors.qty === 'There is no stock to remove.');
t('damage on negative stock', dmg({ qty: '1' }, -2).errors.qty);
t('damage needs reason', dmg({ reason: '' }).errors.reason);
t('damage exact remaining ok', dmg({ qty: '8' }).ok);

t('split in', JSON.stringify(S.splitQty(5)) === '{"in":5,"out":null}');
t('split out', JSON.stringify(S.splitQty('-3')) === '{"in":null,"out":3}');

const q = (v) => decodeURIComponent(S.buildHistoryQuery(v));
t('history targets stock_history, newest first', q({}).startsWith('/rest/v1/stock_history?') && q({}).includes('order=created_at.desc,id.desc'));
t('history default 50 per page', /limit=50&offset=0$/.test(q({})));
t('history page 2 of 25 -> offset 25', /limit=25&offset=25$/.test(q({ page: 2, pageSize: 25 })));
t('history product filter', q({ productId: U }).includes('product_id=eq.' + U));
t('history bad product id ignored (no injection)', !/product_id=eq/.test(q({ productId: 'x&a=1' })));
t('history type filter', q({ type: 'damage' }).includes('movement_type=eq.damage'));
t('history new stock_in type known', q({ type: 'stock_in' }).includes('movement_type=eq.stock_in'));
t('history unknown type ignored', !/movement_type=eq/.test(q({ type: 'drop table' })));
t('history dates Dhaka, to exclusive', q({ from: '2026-11-01', to: '2026-11-30' }).includes('gte.2026-11-01T00:00:00+06:00') && q({ from: '2026-11-01', to: '2026-11-30' }).includes('lt.2026-12-01T00:00:00+06:00'));
t('history select includes balance', S.HISTORY_SELECT.includes('balance'));

t('products list has negative-stock filter', decodeURIComponent(P.buildQuery({ show: 'negative' })).includes('stock=lt.0'));
t('negative option listed', P.SHOW.negative === 'Negative stock');
t('stock_in label', P.MOVEMENT_LABELS.stock_in === 'Stock in');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
