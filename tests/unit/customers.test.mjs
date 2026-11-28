// Run: node tests/unit/customers.test.mjs   (no dependencies)
import * as C from '../../public/js/modules/customers-logic.js';
import * as R from '../../public/js/core/reminders.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const q = v => decodeURIComponent(C.buildCustomersQuery(v));
const v = (o = {}, mode = 'add') => C.validateCustomer({ name: ' Rahim   Uddin ', mobile: '+8801712-345678', address: '', note: '', opening_due: '', status: 'active', ...o }, { mode });

t('valid customer', v().ok);
t('name cleaned', v().values.name === 'Rahim Uddin');
t('mobile normalised to 01XXXXXXXXX', v().values.mobile === '01712345678');
t('mobile optional', v({ mobile: '' }).ok && v({ mobile: '' }).values.mobile === null);
t('bad mobile rejected', v({ mobile: '12345' }).errors.mobile);
t('name required', v({ name: ' ' }).errors.name);
t('name too long', v({ name: 'x'.repeat(81) }).errors.name);
t('opening due parsed', v({ opening_due: '1,500.50' }).values.opening_due === 1500.5);
t('opening due empty = 0', v().values.opening_due === 0);
t('opening due bad', v({ opening_due: 'abc' }).errors.opening_due);
t('opening due negative rejected', v({ opening_due: '-5' }).errors.opening_due);
t('opening due ignored when editing', v({ opening_due: 'zzz' }, 'edit').ok && v({ opening_due: '500' }, 'edit').values.opening_due === 0);
t('bad status', v({ status: 'x' }).errors.status);
t('note too long', v({ note: 'x'.repeat(301) }).errors.note);

t('query targets customer_list, name A-Z, 25 per page', q({}).startsWith('/rest/v1/customer_list?') && q({}).includes('order=name.asc,id.asc') && /limit=25&offset=0$/.test(q({})));
t('select has no sale cost data', !/cost|profit/i.test(C.CUSTOMER_SELECT));
t('with due filter', q({ show: 'due' }).includes('due=gt.0'));
t('active / inactive filters', q({ show: 'active' }).includes('status=eq.active') && q({ show: 'inactive' }).includes('status=eq.inactive'));
t('name search', q({ q: 'rahim' }).includes('or=(name.ilike.*rahim*,mobile.ilike.*rahim*)'));
t('phone search with +880', q({ q: '+8801712' }).includes('mobile.ilike.*01712*'));
t('phone search without leading 0', q({ q: '1712345' }).includes('mobile.ilike.*01712345*'));
t('short digits are treated as a name', q({ q: '12' }).includes('name.ilike.*12*'));
t('search characters are made safe', !/or=.*,.*,.*,.*,/.test(q({ q: 'a,b)(c' })));
t('sort options', Object.keys(C.SORTS).every(k => q({ sort: k }).includes('order=' + C.SORTS[k].order)));
t('recent buyers puts never-bought last', C.SORTS.recent.order.endsWith('nullslast'));
t('page size 50, page 2', /limit=50&offset=50$/.test(q({ pageSize: 50, page: 2 })));

t('has due', C.hasDue({ due: '120.00' }) && !C.hasDue({ due: 0 }) && !C.hasDue({ due: -5 }));
t('can remind needs due AND a valid mobile', C.canRemind({ due: 100, mobile: '01712345678' }) && !C.canRemind({ due: 100, mobile: null }) && !C.canRemind({ due: 0, mobile: '01712345678' }) && !C.canRemind({ due: 100, mobile: '123' }));
const led = C.ledgerRows([{ entry_type: 'opening', amount: '500.00' }, { entry_type: 'collection', amount: '-200.00' }, { entry_type: 'sale', amount: '850.00' }]);
t('ledger labels', led.map(e => e.label).join() === 'Opening due,Payment received,Sale on credit');
t('ledger debit/credit split', led[0].debit === 500 && led[0].credit === null && led[1].credit === 200 && led[1].debit === null);

// reminders
const tpl = 'Hi {customer}, invoice {invoice} due ৳{due} at {shop}. {due}';
t('template fills every token, even repeated', R.fillTemplate(tpl, { customer: 'Rahim', invoice: 'INV-1', due: '1,200', shop: 'Jr fashion' }) === 'Hi Rahim, invoice INV-1 due ৳1,200 at Jr fashion. 1,200');
t('missing values become empty, not "undefined"', !/undefined/.test(R.fillTemplate(tpl, {})));
t('invoices list', R.invoicesText(['A', 'B']) === 'A, B' && R.invoicesText(['A', 'B', 'C', 'D']) === 'A, B, C …' && R.invoicesText([]) === '');
t('due text has no taka sign', R.dueText(1200) === '1,200' && R.dueText(1250.5) === '1,250.50');
const msg = 'আপনার ৳500 বাকি';
const wa = R.reminderLink('whatsapp', '01712345678', msg);
t('whatsapp link uses 8801… and encodes the text', wa === 'https://wa.me/8801712345678?text=' + encodeURIComponent(msg) && !/ /.test(wa));
const sms = R.reminderLink('sms', '+8801712345678', msg);
t('sms link', sms === 'sms:01712345678?body=' + encodeURIComponent(msg));
t('no link for a bad number', R.reminderLink('whatsapp', '123', 'x') === null);
t('new lines survive encoding', decodeURIComponent(R.reminderLink('whatsapp', '01712345678', 'a\nb').split('text=')[1]) === 'a\nb');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
