// Run: node tests/unit/landing.test.mjs   (no dependencies)
import * as L from '../../public/js/modules/landing-logic.js';
import fs from 'node:fs';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };

t('slugify English name', L.slugify('Red Panjabi!!') === 'red-panjabi');
t('slugify Bangla-only name uses the fallback', L.slugify('লাল পাঞ্জাবি', 'product-1085') === 'product-1085');
t('slugify no fallback gives empty', L.slugify('লাল') === '');
t('slug rules', L.isSlug('red-panjabi') && !L.isSlug('Red') && !L.isSlug('a--b') && !L.isSlug('-ab') && !L.isSlug('ab') && !L.isSlug('x'.repeat(61)));
t('benefits: one per line, no repeats or blanks', JSON.stringify(L.parseBenefits(' A \n\nB\nA\n  C  d ')) === JSON.stringify(['A', 'B', 'C d']));

t('tap adds, tap again removes, first tapped stays main', JSON.stringify(L.togglePhoto(L.togglePhoto([], 'a'), 'b')) === '["a","b"]' && JSON.stringify(L.togglePhoto(['a', 'b'], 'a')) === '["b"]');
t('photo limit', L.togglePhoto(Array.from({ length: 8 }, (_, i) => 'p' + i), 'x').length === 8);
t('make first', JSON.stringify(L.makeFirst(['a', 'b', 'c'], 'c')) === '["c","a","b"]');

const ok = { headline: ' Eid  Panjabi ', subheadline: '', benefits_text: 'Soft\nCool', photos: ['p/1.jpg'], button_text: '', tiktok_pixel: '', slug: 'Eid-Panjabi', is_active: true };
const good = L.buildRow('11111111-1111-4111-8111-111111111111', ok);
t('valid form builds a row', good.ok && good.row.headline === 'Eid Panjabi' && good.row.slug === 'eid-panjabi' && good.row.benefits.length === 2 && good.row.subheadline === null && good.row.button_text === null);
t('row only has columns of the table', Object.keys(good.row).sort().join() === 'benefits,button_text,headline,is_active,photos,product_id,slug,subheadline,tiktok_pixel');
t('headline required', !L.buildRow('x', { ...ok, headline: '  ' }).ok);
t('bad slug refused', !L.buildRow('x', { ...ok, slug: 'লাল' }).ok);
t('9 benefits refused', !L.buildRow('x', { ...ok, benefits_text: Array.from({ length: 9 }, (_, i) => 'b' + i).join('\n') }).ok);
t('cannot turn on without a photo', !L.buildRow('x', { ...ok, photos: [] }).ok && L.buildRow('x', { ...ok, photos: [], is_active: false }).ok);
t('TikTok ID checked', !L.buildRow('x', { ...ok, tiktok_pixel: 'a b!' }).ok && L.buildRow('x', { ...ok, tiktok_pixel: 'CABC123DEF456' }).ok);
t('form round trip', L.formFrom({ headline: 'H', benefits: ['a', 'b'], photos: ['p'], is_active: true, slug: 'abc' }).benefits_text === 'a\nb');

t('link', L.landingUrl('https://jr-fashion.pages.dev/', 'red-panjabi') === 'https://jr-fashion.pages.dev/lp.html?s=red-panjabi');
t('slug from address', L.slugFromLocation('?s=Red-Panjabi') === 'red-panjabi' && L.slugFromLocation('', '/lp/red-panjabi/') === 'red-panjabi' && L.slugFromLocation('?s=%E0%A4%A') === '' && L.slugFromLocation('?s=../x') === '');

const noon = Date.parse('2026-12-10T12:00:00+06:00');
const c = L.countdown('2026-12-11', noon);
t('countdown to the end of the offer day (Dhaka)', c && !c.done && c.days === 1 && c.hours === 11 && c.minutes === 59 && c.seconds === 59);
t('countdown finished / missing', L.countdown('2026-12-09', noon).done === true && L.countdown(null) === null && L.countdown('soon') === null);

const p = L.orderPayload({ slug: 'a-b', requestId: 'r', form: { name: 'N', mobile: '017', district: 'ঢাকা', address: 'A', note: '' }, product: { id: 'pid' }, size: 'L', qty: 2, expectedTotal: 1790, photo: 'x.jpg' });
t('order payload', p.landing === 'a-b' && p.items.length === 1 && p.items[0].product_id === 'pid' && p.items[0].qty === 2 && p.expected_total === 1790);

// SQL: customers never get cost, stock numbers, sales or customers; owner-only table access; backup knows the tables
const sql = fs.readFileSync(new URL('../../supabase/updates/025_landing_pages.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
const publicPart = sql.slice(sql.indexOf('function public.shop_landing'), sql.indexOf('function public.landing_stats'));
t('public landing functions never read cost, sales or customers', !/cost_code|purchase_cost|unit_cost|public\.sales|public\.customers|stock_movements/.test(publicPart));
t('landing_stats is owner only', /landing_stats\(\)[\s\S]*is_owner\(\)/.test(sql) && /revoke all on function public\.landing_stats\(\)\s+from public, anon/.test(sql));
t('anon cannot touch the tables', /revoke all on public\.%I from anon/.test(sql) && !/grant[^;]*landing_pages[^;]*to anon/.test(sql));
t('orders go through place_order()', /public\.place_order\(p - 'landing'\)/.test(sql));
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
