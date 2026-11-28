// Run: node tests/unit/products.test.mjs   (no dependencies)
import * as L from '../../public/js/modules/products-logic.js';
import { request } from '../../public/js/core/supabase-client.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const q = (v, o) => decodeURIComponent(L.buildQuery(v, o));
const U = '123e4567-e89b-42d3-a456-426614174000';

t('base query targets the list view', L.buildQuery().startsWith('/rest/v1/product_list?select='));
t('select has no cost columns', !/cost/.test(L.SELECT));
t('default: newest, 25 per page, offset 0', /order=created_at\.desc,id\.asc/.test(q()) && /limit=25&offset=0$/.test(q()));
t('page 3 of 50 -> offset 100', /limit=50&offset=100$/.test(q({ page: 3, pageSize: 50 })));
t('bad page size falls back to 25', /limit=25/.test(q({ pageSize: 7 })));
t('export page size 1000 allowed', /limit=1000&offset=1000$/.test(q({ pageSize: 1000, page: 2 })));
t('page < 1 treated as 1', /offset=0$/.test(q({ page: -4 })));

t('show active', q({ show: 'active' }).includes('status=eq.active'));
t('show inactive', q({ show: 'inactive' }).includes('status=eq.inactive'));
t('show low', q({ show: 'low' }).includes('is_low=eq.true'));
t('show out', q({ show: 'out' }).includes('is_out=eq.true'));
t('show all adds no filter', !/status=eq|is_low=eq|is_out=eq/.test(q()));
t('category none', q({ category: 'none' }).includes('category_id=is.null'));
t('category uuid', q({ category: U }).includes('category_id=eq.' + U));
t('category garbage ignored (no injection)', !q({ category: 'x&y=1' }).includes('y=1') && !/category_id=(eq|is)/.test(q({ category: 'x&y=1' })));

t('date from uses Dhaka midnight', q({ from: '2026-11-01' }).includes('created_at=gte.2026-11-01T00:00:00+06:00'));
t('date to is exclusive next day', q({ to: '2026-11-30' }).includes('created_at=lt.2026-12-01T00:00:00+06:00'));
t('date to rolls year', q({ to: '2026-12-31' }).includes('lt.2027-01-01'));
t('bad date ignored', !/created_at=(gte|lt)/.test(q({ from: 'abc', to: '2026-1-1' })));
t('addDays leap day', L.addDays('2028-02-28', 1) === '2028-02-29');

t('search builds or-filter on name, code, barcode', q({ q: 'shirt' }).includes('or=(name.ilike.*shirt*,product_code.ilike.*shirt*,barcode.ilike.*shirt*)'));
t('search keeps scanner barcode chars', q({ q: '1085-sLL' }).includes('*1085-sLL*'));
t('search strips filter-breaking characters', !/or=.*[,()*].*[,()*]\*/.test('') && L.sanitizeSearch('a,b)(c*d%e"f\\g:h') === 'a b c d e f g h');
t('search escapes underscore wildcard', L.buildQuery({ q: 'a_b' }).includes(encodeURIComponent('a\\_b')));
t('blank search adds no or-filter', !/or=/.test(q({ q: ' ,, ' })));
t('search encoded in URL (no raw spaces)', !/ /.test(L.buildQuery({ q: 'blue shirt' })));

for (const k of Object.keys(L.SORTS)) t('sort option works: ' + k, q({ sort: k }).includes('order=' + L.SORTS[k].order));
t('unknown sort -> newest', q({ sort: 'zzz' }).includes('order=created_at.desc'));
t('code sort is numeric (code_no)', L.SORTS.code_asc.order.startsWith('code_no'));

t('content-range total', L.parseContentRange('0-24/312') === 312);
t('content-range empty', L.parseContentRange('*/0') === 0);
t('content-range unknown total', L.parseContentRange('0-24/*') === null);
t('content-range missing', L.parseContentRange(null) === null);
t('page info middle', JSON.stringify(L.pageInfo(312, 2, 25)) === '{"pages":13,"page":2,"from":26,"to":50}');
t('page info last partial', L.pageInfo(312, 13, 25).to === 312);
t('page info empty', L.pageInfo(0, 1, 25).from === 0 && L.pageInfo(0, 1, 25).pages === 1);
t('page info clamps high page', L.pageInfo(10, 9, 25).page === 1);

t('stock badge out', L.stockBadge({ is_out: true, is_low: false }) === 'out');
t('stock badge low', L.stockBadge({ is_out: false, is_low: true }) === 'low');
t('stock badge ok', L.stockBadge({ is_out: false, is_low: false }) === 'ok');
t('qty format', L.fmtQty(12) === '12' && L.fmtQty('2.500') === '2.5' && L.fmtQty('x') === '—');
const rs = [{ barcode: '1085-sLL', product_code: '1085' }, { barcode: '1086-sLe', product_code: '1086' }];
t('exact match by barcode (case-insensitive)', L.exactMatch(rs, '1085-SLL') === rs[0]);
t('exact match by product code', L.exactMatch(rs, '1086') === rs[1]);
t('partial text is not an exact match', L.exactMatch(rs, '108') === null && L.exactMatch(rs, '') === null);

// request() exposes Content-Range
globalThis.localStorage = { getItem: () => null };
const r = await request('/x', { cfg: { url: 'https://x.co', key: 'k' }, fetchImpl: async () => ({ ok: true, status: 206, json: async () => [], headers: { get: h => (h === 'content-range' ? '0-24/312' : null) } }) });
t('request() returns the range header', r.range === '0-24/312');
const r2 = await request('/x', { cfg: { url: 'https://x.co', key: 'k' }, fetchImpl: async () => ({ ok: true, status: 200, json: async () => [] }) });
t('request() works when headers are absent', r2.ok && r2.range === null);
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
