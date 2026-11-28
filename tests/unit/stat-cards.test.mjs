// Run: node tests/unit/stat-cards.test.mjs   (no dependencies)
import * as S from '../../public/js/core/stat-cards-logic.js';
import fs from 'node:fs';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
t('money format (lakh grouping, whole and paisa)', S.formatCard('money', 163090) === '৳ 1,63,090' && S.formatCard('money', '2000.5') === '৳ 2,000.50');
t('count / qty format', S.formatCard('count', 102) === '102' && S.formatCard('qty', '569.000') === '569' && S.formatCard('qty', 2.5) === '2.5');
t('missing / junk -> dash', ['', null, undefined, 'abc'].every(v => S.formatCard('money', v) === '—'));
t('zero shows 0', S.formatCard('money', 0) === '৳ 0' && S.formatCard('count', 0) === '0');
t('every page has cards', ['products', 'stock', 'customers', 'purchases', 'suppliers', 'returns', 'sales'].every(p => S.CARD_SETS[p].length >= 4));
t('stock page = products cards', S.CARD_SETS.stock === S.CARD_SETS.products);
t('buildCards fills labels and text', S.buildCards('customers', { customers_total: 102, customers_with_due: 93, due_now: 163090, due_collected: 0 }).map(c => c.text).join('|') === '102|93|৳ 1,63,090|৳ 0');
t('buildCards without stats -> dashes', S.buildCards('purchases', null).every(c => c.text === '—'));
t('unknown page -> no cards', S.buildCards('nope', {}).length === 0);
// every key a card asks for is produced by the SQL function for that page
const sql = fs.readFileSync(new URL('../../supabase/setup/JR_POS_SETUP.sql', import.meta.url), 'utf8');
const fn = sql.slice(sql.indexOf('function public.list_page_stats'));
const part = p => { const a = fn.indexOf(p === 'products' ? "p_page in ('products', 'stock')" : `p_page = '${p}'`); const rest = fn.slice(a + 10); const e = rest.search(/\belsif\b|\belse\b\s+raise/); return fn.slice(a, a + 10 + (e < 0 ? rest.length : e)); };
for (const p of ['products', 'customers', 'purchases', 'returns', 'suppliers', 'sales']) t(`SQL provides every ${p} card key`, S.CARD_SETS[p].every(c => part(p).includes(`'${c.key}'`)));
t('setup SQL version is 1.20.0', sql.includes("('schema_version', '1.20.0')"));
t('list_page_stats is defined once in the setup SQL', sql.split('create or replace function public.list_page_stats(').length === 2);
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
