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
t('row only has columns of the table', Object.keys(good.row).sort().join() === 'benefits,button_text,headline,is_active,photos,product_id,review_photos,reviews,slug,subheadline,tiktok_pixel,video_path,video_url');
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

// step 2: video link, reviews, copy
t('YouTube links', ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 'https://m.youtube.com/shorts/dQw4w9WgXcQ'].every(u => L.parseVideo(u) && L.parseVideo(u).embed === 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0'));
t('Facebook links', L.parseVideo('https://www.facebook.com/reel/1234567')?.kind === 'facebook' && L.parseVideo('https://fb.watch/abcd/')?.kind === 'facebook');
t('other / unsafe links refused', ['http://youtu.be/dQw4w9WgXcQ', 'https://evil.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtube.com/watch?v=short', 'https://facebook.com', 'abc', ''].every(u => L.parseVideo(u) === null));
const rv = L.parseReviews('রহিম | খুব ভালো | ৫\nKarim | ok\n\n');
t('reviews parse (Bangla stars too)', rv.errors.length === 0 && rv.list.length === 2 && rv.list[0].stars === 5 && !('stars' in rv.list[1]));
t('review mistakes are reported', L.parseReviews('only a name').errors.length === 1 && L.parseReviews('a | b | 9').errors.length === 1 && L.parseReviews('a | ' + 'x'.repeat(301)).errors.length === 1 && L.parseReviews(Array.from({ length: 11 }, (_, i) => 'n' + i + ' | c').join('\n')).errors.length === 1);
t('reviews round trip', L.parseReviews(L.reviewsToText(rv.list)).list.length === 2 && L.reviewsToText(undefined) === '');
const ex = L.buildRow('x', { ...ok, video_url: 'https://youtu.be/dQw4w9WgXcQ', reviews_text: 'A | good | 4', review_photos: ['p/s.jpg'] });
t('video, reviews and screenshots saved', ex.ok && ex.row.video_url === 'https://youtu.be/dQw4w9WgXcQ' && ex.row.reviews[0].stars === 4 && ex.row.review_photos.length === 1);
t('bad video / review / 7 screenshots refused', !L.buildRow('x', { ...ok, video_url: 'https://evil.com/x' }).ok && !L.buildRow('x', { ...ok, reviews_text: 'oops' }).ok && !L.buildRow('x', { ...ok, review_photos: Array.from({ length: 7 }, (_, i) => 'p' + i) }).ok);
t('no video / reviews is fine', good.ok && good.row.video_url === null && good.row.reviews.length === 0 && good.row.review_photos.length === 0);
const cf = L.copyForm({ slug: 'red-panjabi', headline: 'H', photos: ['a'], is_active: true, video_url: 'https://youtu.be/dQw4w9WgXcQ', reviews: [{ name: 'A', text: 'B' }] });
t('copy keeps the content, new address, switched off', cf.slug === 'red-panjabi-copy' && cf.is_active === false && cf.headline === 'H' && cf.photos[0] === 'a' && cf.video_url && cf.reviews_text === 'A | B' && L.isSlug(L.copySlug('x'.repeat(60))));

const sql2 = fs.readFileSync(new URL('../../supabase/updates/026_landing_extras.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
const pub2 = sql2.slice(sql2.indexOf('function public.shop_landing'));
t('026: public function still never reads cost, sales or customers', !/cost_code|purchase_cost|unit_cost|public\.sales|public\.customers|stock_movements/.test(pub2));
t('026: new fields are checked and sent to the page', /landing_video_ok/.test(sql2) && /landing_reviews_ok/.test(sql2) && /'reviews', l\.reviews/.test(sql2) && /to anon, authenticated/.test(sql2));
t('026: setup SQL contains the same extras', /26\. LANDING PAGE EXTRAS/.test(fs.readFileSync(new URL('../../supabase/setup/JR_POS_SETUP.sql', import.meta.url), 'utf8')));

// video upload + landing Pixel
const pid = '11111111-1111-4111-8111-111111111111', fid = '22222222-2222-4222-8222-222222222222';
const vp = L.videoPathFor(pid, fid, 'video/mp4');
t('video path', vp === pid + '/' + fid + '.mp4' && L.isVideoPath(vp) && !L.isVideoPath('../x.mp4') && !L.isVideoPath(pid + '/' + fid + '.exe') && !L.isVideoPath(null));
t('video file checks', L.checkVideoFile({ type: 'video/mp4', size: 5e6 }) === '' && L.checkVideoFile({ type: 'video/quicktime', size: 5e6 }) === '' && L.checkVideoFile({ type: 'application/pdf', size: 5 }) !== '' && L.checkVideoFile({ type: 'video/mp4', size: 26 * 1048576 }) !== '' && L.checkVideoFile(null) !== '');
t('video url', L.videoUrl('https://x.supabase.co/', vp) === 'https://x.supabase.co/storage/v1/object/public/landing-videos/' + vp);
t('uploaded video saved, bad path refused', L.buildRow('x', { ...ok, video_path: vp }).row.video_path === vp && !L.buildRow('x', { ...ok, video_path: '../../x' }).ok && good.row.video_path === null);
const sql3 = fs.readFileSync(new URL('../../supabase/updates/027_landing_video_upload.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
t('027: public bucket, video types only, owner-only changes, 25 MB', /'landing-videos', 'landing-videos', true, 26214400/.test(sql3) && /video\/mp4.*video\/webm.*video\/quicktime/.test(sql3) && /public\.is_owner\(\)/.test(sql3) && /'video_path', l\.video_path/.test(sql3));
t('027: public function never reads cost, sales or customers', !/cost_code|purchase_cost|unit_cost|public\.sales|public\.customers|stock_movements/.test(sql3.slice(sql3.indexOf('function public.shop_landing'))));
t('027: setup SQL contains it', /27\. LANDING PAGE VIDEO UPLOAD/.test(fs.readFileSync(new URL('../../supabase/setup/JR_POS_SETUP.sql', import.meta.url), 'utf8')));
const landingJs = fs.readFileSync(new URL('../../public/js/shop/landing.js', import.meta.url), 'utf8');
const pixelJs = fs.readFileSync(new URL('../../public/js/shop/pixel.js', import.meta.url), 'utf8');
t('Pixel ID of the shop and landing pages', /PIXEL_ID = '2244874232760505'/.test(pixelJs));
t('landing page uses the shop Pixel', /from '\.\/pixel\.js'/.test(landingJs) && /startPixel\(\)/.test(landingJs));
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
