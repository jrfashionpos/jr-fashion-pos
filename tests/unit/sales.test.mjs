// Run: node tests/unit/sales.test.mjs   (no dependencies)
import * as S from '../../public/js/modules/sales-logic.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const TODAY = '2026-11-22';
const q = (v, today = TODAY) => decodeURIComponent(S.buildSalesQuery(v, today));
const U = '123e4567-e89b-42d3-a456-426614174000';

t('query never asks for cost or profit', !/cost|profit/i.test(S.SALES_SELECT) && !/cost|profit/i.test(q({})));
t('targets sales, newest first, 25 per page', q({}).startsWith('/rest/v1/sales?') && q({}).includes('order=created_at.desc,id.asc') && /limit=25&offset=0$/.test(q({})));
t('page 3 of 50 -> offset 100', /limit=50&offset=100$/.test(q({ page: 3, pageSize: 50 })));
t('export page size 1000 allowed', /limit=1000/.test(q({ pageSize: 1000 })));

t('today range', JSON.stringify(S.presetRange('today', TODAY)) === '{"from":"2026-11-22","to":"2026-11-22"}');
t('yesterday range', S.presetRange('yesterday', TODAY).from === '2026-11-21' && S.presetRange('yesterday', TODAY).to === '2026-11-21');
t('last 7 days = today and 6 days before', S.presetRange('week', TODAY).from === '2026-11-16');
t('last 30 days', S.presetRange('days30', TODAY).from === '2026-10-24');
t('this month starts on the 1st', S.presetRange('month', TODAY).from === '2026-11-01' && S.presetRange('month', TODAY).to === TODAY);
t('yesterday across a month start', S.presetRange('yesterday', '2026-12-01').from === '2026-11-30');
t('all dates -> no range', S.presetRange('all', TODAY) === null && !/sale_date=(gte|lte)/.test(q({})));
t('preset adds sale_date filters', q({ preset: 'today' }).includes('sale_date=gte.2026-11-22') && q({ preset: 'today' }).includes('sale_date=lte.2026-11-22'));
t('custom dates', q({ preset: 'custom', from: '2026-11-01', to: '2026-11-15' }).includes('sale_date=gte.2026-11-01') && q({ preset: 'custom', from: '2026-11-01', to: '2026-11-15' }).includes('sale_date=lte.2026-11-15'));
t('custom with only "from"', q({ preset: 'custom', from: '2026-11-01' }).includes('gte.2026-11-01') && !/sale_date=lte/.test(q({ preset: 'custom', from: '2026-11-01' })));
t('bad custom date ignored', !/sale_date=(gte|lte)/.test(q({ preset: 'custom', from: 'x&y=1', to: '2026-1-1' })));

t('status completed', q({ status: 'completed' }).includes('status=eq.completed'));
t('status cancelled', q({ status: 'voided' }).includes('status=eq.voided'));
t('paid in full', q({ pay: 'paid' }).includes('due=eq.0') && q({ pay: 'paid' }).includes('status=eq.completed'));
t('partly paid', q({ pay: 'partial' }).includes('paid=gt.0') && q({ pay: 'partial' }).includes('due=gt.0'));
t('not paid', q({ pay: 'unpaid' }).includes('paid=eq.0') && q({ pay: 'unpaid' }).includes('due=gt.0'));
t('payment filter does not double the status filter', (q({ pay: 'paid', status: 'completed' }).match(/status=eq/g) || []).length === 1);
t('payment method joins payments', q({ method: 'bkash' }).includes('sale_payments!inner(method)') && q({ method: 'bkash' }).includes('sale_payments.method=eq.bkash'));
t('unknown method ignored (no injection)', !/sale_payments/.test(q({ method: 'x&a=1' })));
t('customer uuid', q({ customer: U }).includes('customer_id=eq.' + U));
t('walk-in customers', q({ customer: 'walkin' }).includes('customer_id=is.null'));
t('bad customer ignored', !/customer_id=(eq|is)/.test(q({ customer: 'zzz' })));
t('search invoice or customer', q({ q: 'rahim' }).includes('or=(invoice_no.ilike.*rahim*,customer_name.ilike.*rahim*)'));
t('search strips filter characters', !/or=.*,.*,.*,/.test(q({ q: 'a,b)(c' }).replace('or=(invoice_no.ilike.*a b c*,customer_name.ilike.*a b c*)', '')));
t('sort options', Object.keys(S.SORTS).every(k => q({ sort: k }).includes('order=' + S.SORTS[k].order)));

t('state: cancelled', S.payState({ status: 'voided', due: 0, paid: 100 }) === 'cancelled');
t('state: paid', S.payState({ status: 'completed', due: 0, paid: 100 }) === 'paid');
t('state: partial', S.payState({ status: 'completed', due: 50, paid: 50 }) === 'partial');
t('state: unpaid', S.payState({ status: 'completed', due: 100, paid: 0 }) === 'unpaid');
t('state works with text numbers from the database', S.payState({ status: 'completed', due: '0.00', paid: '850.00' }) === 'paid');

t('cancel reason required', !S.validateVoid('').ok && !S.validateVoid('ab').ok);
t('cancel reason cleaned', S.validateVoid('  wrong   item ').value === 'wrong item');
t('cancel reason too long', !S.validateVoid('x'.repeat(201)).ok);
t('filter summary', S.filterSummary({ preset: 'today', pay: 'unpaid', q: 'x' }, TODAY) === 'Today (2026-11-22 to 2026-11-22)  ·  Not paid (all due)  ·  Search: "x"');
t('empty filter summary', S.filterSummary({ preset: 'all', pay: 'all', status: 'all' }, TODAY) === '');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
