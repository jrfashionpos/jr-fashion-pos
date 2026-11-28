// Run: node tests/unit/suppliers.test.mjs   (no dependencies)
import * as S from '../../public/js/modules/suppliers-logic.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const q = v => decodeURIComponent(S.buildSuppliersQuery(v));
const v = (o = {}, mode = 'add') => S.validateSupplier({ name: ' Karim   Traders ', phone: '01711-223344', address: '', note: '', opening_payable: '', status: 'active', ...o }, { mode });

t('valid supplier', v().ok);
t('name cleaned', v().values.name === 'Karim Traders');
t('phone kept as typed (suppliers can have landlines)', v().values.phone === '01711-223344');
t('landline and +880 accepted', v({ phone: '02 9876543' }).ok && v({ phone: '+8801711223344' }).ok);
t('letters in phone rejected', v({ phone: 'call me' }).errors.phone);
t('phone optional', v({ phone: '' }).values.phone === null);
t('name required', v({ name: '' }).errors.name);
t('opening payable parsed', v({ opening_payable: '25,000' }).values.opening_payable === 25000);
t('opening payable bad', v({ opening_payable: 'x' }).errors.opening_payable);
t('opening payable negative', v({ opening_payable: '-1' }).errors.opening_payable);
t('opening payable ignored in edit', v({ opening_payable: 'zzz' }, 'edit').ok);
t('bad status', v({ status: 'x' }).errors.status);

t('query targets supplier_list, name A-Z, 25 per page', q({}).startsWith('/rest/v1/supplier_list?') && q({}).includes('order=name.asc,id.asc') && /limit=25&offset=0$/.test(q({})));
t('select has the payable and paid columns', S.SUPPLIER_SELECT.includes('due') && S.SUPPLIER_SELECT.includes('paid') && S.SUPPLIER_SELECT.includes('total_purchase'));
t('with payable filter', q({ show: 'due' }).includes('due=gt.0'));
t('active / inactive', q({ show: 'inactive' }).includes('status=eq.inactive'));
t('search name or phone', q({ q: 'karim' }).includes('or=(name.ilike.*karim*,mobile.ilike.*karim*)'));
t('search made safe', !/or=.*,.*,.*,.*,/.test(q({ q: 'a,b)(c' })));
t('sort options', Object.keys(S.SORTS).every(k => q({ sort: k }).includes('order=' + S.SORTS[k].order)));
t('paging', /limit=100&offset=200$/.test(q({ pageSize: 100, page: 3 })));
t('has due', S.hasDue({ due: '10.00' }) && !S.hasDue({ due: 0 }) && !S.hasDue({ due: -3 }));
const led = S.ledgerRows([{ entry_type: 'opening', amount: '5000' }, { entry_type: 'payment', amount: '-2000' }, { entry_type: 'purchase', amount: '800' }]);
t('ledger labels', led.map(e => e.label).join() === 'Opening payable,Payment made,Purchase on credit');
t('ledger debit/credit', led[0].debit === 5000 && led[1].credit === 2000 && led[1].debit === null);
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
