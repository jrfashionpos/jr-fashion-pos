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
t('row only has columns of the table', Object.keys(good.row).sort().join() === 'benefits,button_text,headline,is_active,photos,product_id,show_reviews,slug,subheadline,tiktok_pixel,video_path,video_url');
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
t('a new page shows reviews by default, a saved page keeps its choice', L.formFrom({}).show_reviews === true && L.formFrom({ id: 'x', show_reviews: false }).show_reviews === false && L.formFrom({ id: 'x', show_reviews: true }).show_reviews === true);
const withRv = L.buildRow('x', { ...ok, show_reviews: true, video_url: 'https://youtu.be/dQw4w9WgXcQ' }), noRv = L.buildRow('x', { ...ok, show_reviews: false });
t('with reviews / without reviews and video link are saved', withRv.ok && withRv.row.show_reviews === true && withRv.row.video_url === 'https://youtu.be/dQw4w9WgXcQ' && noRv.ok && noRv.row.show_reviews === false && good.row.video_url === null);
t('bad video link refused', !L.buildRow('x', { ...ok, video_url: 'https://evil.com/x' }).ok);
const cf = L.copyForm({ id: 'x', slug: 'red-panjabi', headline: 'H', photos: ['a'], is_active: true, show_reviews: false, video_url: 'https://youtu.be/dQw4w9WgXcQ' });
t('copy keeps the content and the reviews choice, new address, switched off', cf.slug === 'red-panjabi-copy' && cf.is_active === false && cf.headline === 'H' && cf.photos[0] === 'a' && cf.video_url && cf.show_reviews === false && L.isSlug(L.copySlug('x'.repeat(60))));
const sqlOf = n => fs.readFileSync(new URL('../../supabase/updates/' + n, import.meta.url), 'utf8').replace(/--.*$/gm, '');
const setupSql = fs.readFileSync(new URL('../../supabase/setup/JR_POS_SETUP.sql', import.meta.url), 'utf8');
const NO_PRIVATE = /cost_code|purchase_cost|unit_cost|public\.sales|public\.customers|stock_movements/;
const sql2 = sqlOf('026_landing_extras.sql');
t('026: video link is checked and sent to the page', /landing_video_ok/.test(sql2) && /'video_url', l\.video_url/.test(sql2) && /to anon, authenticated/.test(sql2) && !NO_PRIVATE.test(sql2.slice(sql2.indexOf('function public.shop_landing'))));
t('026: setup SQL contains it', /26\. LANDING PAGE EXTRAS/.test(setupSql));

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

// Customer Reviews (one place: shop home + landing pages)
const R = await import('../../public/js/modules/reviews-logic.js');
const r1 = R.buildReview({ customer_name: '  রহিম  উদ্দিন ', facebook_url: 'facebook.com/rahim.uddin', review_text: 'খুব ভালো', stars: '৫', screenshot: '', is_visible: true, sort_order: '0' });
t('review: name, Facebook link, text, stars (Bangla digits too)', r1.ok && r1.row.customer_name === 'রহিম উদ্দিন' && r1.row.facebook_url === 'https://facebook.com/rahim.uddin' && r1.row.stars === 5 && r1.row.screenshot === null);
t('review: screenshot only is fine, nothing at all is not', R.buildReview({ customer_name: 'A', screenshot: 'reviews/abc.jpg', sort_order: '1', is_visible: true }).ok && !R.buildReview({ customer_name: 'A', sort_order: '0' }).ok);
t('review: name needed, long text, bad stars, bad order refused', !R.buildReview({ customer_name: '', review_text: 'x', sort_order: '0' }).ok && !R.buildReview({ customer_name: 'A', review_text: 'x'.repeat(401), sort_order: '0' }).ok
  && !R.buildReview({ customer_name: 'A', review_text: 'x', stars: '9', sort_order: '0' }).ok && !R.buildReview({ customer_name: 'A', review_text: 'x', sort_order: 'abc' }).ok);
t('review: only real Facebook links', !R.buildReview({ customer_name: 'A', review_text: 'x', facebook_url: 'https://evil.com/fb', sort_order: '0' }).ok && R.isFacebookUrl('https://www.facebook.com/x') && R.isFacebookUrl('https://fb.com/x') && !R.isFacebookUrl('http://facebook.com/x') && !R.isFacebookUrl('javascript:alert(1)') && !R.isFacebookUrl(null));
t('review: hidden review keeps its switch', R.buildReview({ customer_name: 'A', review_text: 'x', is_visible: false, sort_order: '0' }).row.is_visible === false && R.reviewForm(null).is_visible === true);
const v1 = R.buildVideo({ title: ' T ', video_url: 'https://youtu.be/dQw4w9WgXcQ', video_path: '', is_visible: true, sort_order: '2' });
t('shop video: link or uploaded file, one of them needed', v1.ok && v1.row.title === 'T' && v1.row.video_path === null && R.buildVideo({ video_path: vp, sort_order: '0', is_visible: true }).ok && !R.buildVideo({ sort_order: '0' }).ok && !R.buildVideo({ video_url: 'https://evil.com/x', sort_order: '0' }).ok && !R.buildVideo({ video_path: '../x.mp4', sort_order: '0' }).ok);
const sql4 = sqlOf('028_shop_reviews.sql');
t('028: reviews and videos are owner-only tables with checks', /shop_reviews/.test(sql4) && /shop_videos/.test(sql4) && /enable row level security/.test(sql4) && /revoke all on public\.%I from anon/.test(sql4) && /shop_review_has_content/.test(sql4) && /shop_video_has_source/.test(sql4));
const pub4 = sql4.slice(sql4.indexOf('function public.shop_testimonials'), sql4.indexOf('alter table public.landing_pages add column if not exists show_reviews'));
t('028: customers get only visible reviews and videos, no private data', /where is_visible/.test(pub4) && /to anon, authenticated/.test(pub4) && !NO_PRIVATE.test(pub4) && !/is_visible'/.test(pub4));
t('028: landing page switch + backup restore include the new tables', /show_reviews boolean not null default false/.test(sql4) && /'show_reviews', l\.show_reviews/.test(sql4) && /'shop_reviews','shop_videos'/.test(sql4));
t('028: setup SQL contains it', /create table if not exists public\.shop_reviews/.test(setupSql) && /function public\.shop_testimonials/.test(setupSql));
const shopJs = fs.readFileSync(new URL('../../public/js/shop/shop.js', import.meta.url), 'utf8');
t('shop home and landing pages show the reviews', /loadTestimonials/.test(shopJs) && /momentsSection/.test(shopJs) && /videosSection/.test(shopJs) && /loadTestimonials/.test(landingJs) && /show_reviews/.test(landingJs));
const rvPage = fs.readFileSync(new URL('../../public/js/modules/reviews.js', import.meta.url), 'utf8');
t('Customer Reviews page boots with its menu key', /boot\('reviews'\)/.test(rvPage));
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
