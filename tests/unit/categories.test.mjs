// Run: node tests/unit/categories.test.mjs   (no dependencies)
import * as C from '../../public/js/modules/categories-logic.js';
import { safeFilename, toMatrix } from '../../public/js/core/export.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const ex = [{ id: '1', name: 'Shirt' }, { id: '2', name: 'Panjabi' }];

t('valid + collapses spaces', C.validateCategory({ name: '  Baby   Wear ' }, ex).values.name === 'Baby Wear');
t('name required', C.validateCategory({ name: '  ' }, ex).errors.name);
t('name too long', C.validateCategory({ name: 'x'.repeat(61) }, ex).errors.name);
t('duplicate (case-insensitive)', C.validateCategory({ name: 'shirt' }, ex).errors.name);
t('editing itself is not a duplicate', C.validateCategory({ name: 'Shirt' }, ex, '1').ok);
t('renaming to another one is a duplicate', !C.validateCategory({ name: 'Panjabi' }, ex, '1').ok);
t('description optional -> null', C.validateCategory({ name: 'A' }, ex).values.description === null);
t('description too long', C.validateCategory({ name: 'A', description: 'x'.repeat(201) }, ex).errors.description);
t('bad status rejected', C.validateCategory({ name: 'A', status: 'gone' }, ex).errors.status);

const list = [
  { id: 'a', name: 'zip', status: 'active', description: null, products: [{ count: 3 }] },
  { id: 'b', name: 'Belt', status: 'inactive', description: 'leather items', products: [{ count: 0 }] },
  { id: 'c', name: 'Apron', status: 'active', description: '', products: [] }];
t('sorted by name, case-insensitive', C.filterCategories(list).map(c => c.name).join() === 'Apron,Belt,zip');
t('search by name', C.filterCategories(list, { q: 'ZI' }).length === 1);
t('search by description', C.filterCategories(list, { q: 'leather' })[0].id === 'b');
t('status filter', C.filterCategories(list, { status: 'inactive' }).length === 1);
t('product count read', C.productCount(list[0]) === 3 && C.productCount(list[2]) === 0 && C.productCount({}) === 0);
t('duplicate DB error text', /already exists/.test(C.friendlyDbError({ data: { code: '23505' } })));
t('network error text', /Cannot reach/.test(C.friendlyDbError({ networkError: true })));
t('filter summary', C.filterSummary({ q: 'x', status: 'active' }) === 'Status: Active  ·  Search: "x"' && C.filterSummary({}) === '');

t('pdf filename sanitised', safeFilename('Sales / Report: May', '2026-11-22') === 'Sales-Report-May-2026-11-22');
t('pdf filename fallback', safeFilename('///', null) === 'export');
const m = toMatrix([{ key: 'a' }, { key: 'b', format: v => v + '!' }, { key: 'c' }], [{ a: 1, b: 'x', c: null }]);
t('matrix formats and blanks nulls', JSON.stringify(m) === '[["1","x!",""]]');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
