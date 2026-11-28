// Run: node tests/unit/dues.test.mjs   (no dependencies)
import * as D from '../../public/js/modules/dues-logic.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const U = '123e4567-e89b-42d3-a456-426614174000';
const TODAY = '2026-11-24';

// money parsing (paisa, no float errors)
t('toPaisa whole / decimals / commas / symbol', D.toPaisa('200') === 20000 && D.toPaisa('1,250.5') === 125050 && D.toPaisa('৳ 99.99') === 9999 && D.toPaisa('0.1') === 10);
t('toPaisa rejects junk', ['', 'abc', '1.234', '-5', '1e3', '1..2', null, undefined].every(x => D.toPaisa(x) === null));
t('0.1 + 0.2 style sums are exact', D.sumPaisa(['0.1', '0.2', 10.3]) === 1060);
t('fromPaisa', D.fromPaisa(125050) === 1250.5);

// validatePayment
const ok = (v, ctx = { due: 500, today: TODAY }) => D.validatePayment({ method: 'cash', date: TODAY, ...v }, ctx);
let r = ok({ amount: '200' });
t('valid payment', r.ok && r.value.amount === 200 && r.value.method === 'cash' && r.value.pay_date === TODAY && r.value.reference === null && r.value.note === null);
t('full due accepted', ok({ amount: '500' }).ok);
t('one paisa over the due is refused', !ok({ amount: '500.01' }).ok && ok({ amount: '500.01' }).field === 'amount');
t('over-due message shows the due', ok({ amount: '900' }).error.includes('৳ 500'));
t('empty / zero / negative / 3 decimals / text refused', ['', '0', '0.00', '-1', '1.005', 'ten'].every(a => !ok({ amount: a }).ok));
t('no due -> cannot pay', !ok({ amount: '1' }, { due: 0, today: TODAY }).ok && !ok({ amount: '1' }, { due: -20, today: TODAY }).ok);
t('unknown method refused', !ok({ amount: '10', method: 'crypto' }).ok && ok({ amount: '10', method: 'bkash' }).ok);
t('every method in the list is accepted', D.METHODS.every(m => ok({ amount: '10', method: m }).ok));
t('future date refused, today and past accepted', !ok({ amount: '10', date: '2026-11-25' }).ok && ok({ amount: '10', date: '2026-11-01' }).ok);
t('bad date format refused', !ok({ amount: '10', date: '24/11/2026' }).ok);
t('missing date falls back to today', D.validatePayment({ amount: '10', method: 'cash' }, { due: 50, today: TODAY }).value.pay_date === TODAY);
t('reference / note trimmed, empty -> null', ok({ amount: '10', reference: '  TX9 ', note: ' ' }).value.reference === 'TX9' && ok({ amount: '10', note: ' ' }).value.note === null);
t('reference and note length limits', !ok({ amount: '10', reference: 'x'.repeat(61) }).ok && !ok({ amount: '10', note: 'x'.repeat(201) }).ok && ok({ amount: '10', note: 'x'.repeat(200) }).ok);
t('float-trap due (0.1+0.2 = 0.3) can be paid exactly', D.validatePayment({ amount: '0.3', method: 'cash', date: TODAY }, { due: 0.1 + 0.2, today: TODAY }).ok);

// payload for post_due_payment
const pl = D.paymentPayload('customer', U, r.value, 'k-1').p;
t('payload fields', pl.party_type === 'customer' && pl.party_id === U && pl.amount === 200 && pl.idempotency_key === 'k-1' && pl.method === 'cash' && pl.pay_date === TODAY);

// dues list queries
let q = D.buildDuesQuery('customer', {});
t('customer query: view, due > 0, default sort, paging', q.startsWith('/rest/v1/customer_list?') && q.includes('due=gt.0') && q.includes('order=due.desc,id.asc') && q.includes('limit=25') && q.includes('offset=0'));
t('customer query includes last_reminder', q.includes('last_reminder'));
q = D.buildDuesQuery('supplier', { q: 'Karim', sort: 'name_asc', page: 3, pageSize: 50 });
t('supplier query: view, search, sort, page 3', q.startsWith('/rest/v1/supplier_list?') && q.includes('name.ilike.*Karim*') && q.includes('mobile.ilike.*Karim*') && q.includes('order=name.asc') && q.includes('offset=100') && !q.includes('last_reminder'));
t('search cannot inject filter syntax', !decodeURIComponent(D.buildDuesQuery('customer', { q: 'a),due.lt.0,(b' })).includes('due.lt.0,'));
t('LIKE wildcard underscore is escaped', D.buildDuesQuery('customer', { q: 'a_b' }).includes('a%5C_b') || decodeURIComponent(D.buildDuesQuery('customer', { q: 'a_b' })).includes('a\\_b'));
t('bad page / size fall back', D.buildDuesQuery('customer', { page: -4, pageSize: 7 }).includes('limit=25') && D.buildDuesQuery('customer', { page: 'x' }).includes('offset=0'));
t('unknown sort falls back; remind sort only for customers', D.buildDuesQuery('customer', { sort: 'evil' }).includes('order=due.desc') && D.buildDuesQuery('customer', { sort: 'remind_old' }).includes('last_reminder.asc.nullsfirst') && D.buildDuesQuery('supplier', { sort: 'remind_old' }).includes('order=due.desc'));
t('export size 1000 allowed', D.buildDuesQuery('customer', { pageSize: 1000 }).includes('limit=1000'));
t('totals queries', D.buildTotalsQuery('customer').startsWith('/rest/v1/customer_list?select=due&due=gt.0') && D.buildTotalsQuery('supplier').startsWith('/rest/v1/supplier_list?'));

// payments list query
q = D.buildPaymentsQuery({}, TODAY);
t('payments query defaults', q.startsWith('/rest/v1/due_payments?') && q.includes('order=pay_date.desc,created_at.desc,id.asc') && !q.includes('party_type=') && !q.includes('status=eq'));
q = D.buildPaymentsQuery({ party: 'supplier', status: 'voided', preset: 'today', q: 'PAY-00' }, TODAY);
t('payments filters', q.includes('party_type=eq.supplier') && q.includes('status=eq.voided') && q.includes('pay_date=gte.2026-11-24') && q.includes('pay_date=lte.2026-11-24') && q.includes('receipt_no.ilike.*PAY-00*'));
q = D.buildPaymentsQuery({ preset: 'custom', from: '2026-11-01', to: '2026-11-10' }, TODAY);
t('custom dates', q.includes('pay_date=gte.2026-11-01') && q.includes('pay_date=lte.2026-11-10'));
t('bad custom dates ignored', !D.buildPaymentsQuery({ preset: 'custom', from: 'x', to: "1;drop" }, TODAY).includes('pay_date='));
t('unknown party / status ignored', !D.buildPaymentsQuery({ party: 'x', status: 'y' }, TODAY).includes('party_type='));
t('payments summary text', D.paymentsSummary({ party: 'customer', status: 'all', preset: 'all', q: 'ab' }, TODAY) === 'Received from customers  ·  Search: "ab"');

// receipt rows
const rec = { receipt_no: 'RCV-0007', party_type: 'customer', party_name: 'Rahim', amount: '1250.50', method: 'bkash', reference: 'TX1', note: null, pay_date: '2026-11-24', due_before: '2000.00', due_after: '749.50', status: 'completed' };
let rows = D.receiptRows(rec, { shopName: 'JR' });
const get = k => (rows.find(x => x.k === k) || {}).v;
t('receipt: customer wording and amounts', get('Received from') === 'Rahim' && get('Amount received') === '৳ 1,250.50' && get('Method') === 'bKash' && get('Due before') === '৳ 2,000' && get('Due after') === '৳ 749.50' && get('Reference') === 'TX1');
t('receipt: no note row when empty, no status row when completed', get('Note') === undefined && get('Status') === undefined);
rows = D.receiptRows({ ...rec, party_type: 'supplier', status: 'voided', void_reason: 'Wrong entry', note: 'cheque' });
t('receipt: supplier wording, cancelled status with reason, note', get('Paid to') === 'Rahim' && get('Payable after') !== undefined && get('Status') === 'CANCELLED — Wrong entry' && get('Note') === 'cheque');
t('receipt never mentions cost or profit', !JSON.stringify(rows).toLowerCase().match(/cost|profit/));

t('hasDue', D.hasDue({ due: '0.01' }) && !D.hasDue({ due: 0 }) && !D.hasDue({ due: -5 }) && !D.hasDue(null));
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
