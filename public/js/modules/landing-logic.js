/*
FILE: public/js/modules/landing-logic.js
PURPOSE: Pure rules of the Landing Pages feature: page address (slug), benefit lines, photo choice, row to save,
         link, offer countdown, the order sent from a landing page, video link, customer reviews and page copy.
         The database checks the same rules again (025_landing_pages.sql, 026_landing_extras.sql). Unit-tested (tests/unit/landing.test.mjs).
*/
export const MAX_PHOTOS = 8;
export const MAX_BENEFITS = 8;
export const MAX_REVIEWS = 10;
export const MAX_REVIEW_PHOTOS = 6;
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
export const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
export const DEFAULT_BUTTON = 'এখনই অর্ডার করুন';
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** "Red Panjabi!" -> "red-panjabi". Bangla-only names give '' (use fallback). */
export function slugify(text, fallback = '') {
  const s = String(text || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return s.length >= 3 ? s : (fallback ? slugify(fallback) : '');
}
export const isSlug = s => typeof s === 'string' && s.length >= 3 && s.length <= 60 && SLUG.test(s);

/** one benefit per line, empty lines and repeats removed */
export const parseBenefits = text => [...new Set(String(text || '').split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean))];

/** tap a photo: add it (up to the limit) or remove it. The first chosen photo is the main one. */
export function togglePhoto(list, path, max = MAX_PHOTOS) {
  if (list.includes(path)) return list.filter(p => p !== path);
  return list.length >= max ? list : [...list, path];
}
export const makeFirst = (list, path) => list.includes(path) ? [path, ...list.filter(p => p !== path)] : list;

/** saved row (or nothing) -> what the form edits */
export function formFrom(row) {
  const r = row || {};
  return { headline: r.headline || '', subheadline: r.subheadline || '', benefits_text: (r.benefits || []).join('\n'),
    photos: [...(r.photos || [])], button_text: r.button_text || '', tiktok_pixel: r.tiktok_pixel || '',
    video_url: r.video_url || '', video_path: r.video_path || '', reviews_text: reviewsToText(r.reviews), review_photos: [...(r.review_photos || [])],
    slug: r.slug || '', is_active: !!r.is_active };
}

/** -> {ok:true, row} or {ok:false, errors[]} */
export function buildRow(productId, form) {
  const errors = [];
  const headline = String(form.headline || '').replace(/\s+/g, ' ').trim();
  const subheadline = String(form.subheadline || '').replace(/\s+/g, ' ').trim();
  const benefits = parseBenefits(form.benefits_text);
  const button = String(form.button_text || '').replace(/\s+/g, ' ').trim();
  const pixel = String(form.tiktok_pixel || '').trim();
  const slug = String(form.slug || '').trim().toLowerCase();
  const video = String(form.video_url || '').trim();
  const videoPath = String(form.video_path || '').trim();
  const reviewPhotos = form.review_photos || [];
  const rv = parseReviews(form.reviews_text);
  if (!productId) errors.push('Choose a product.');
  if (!headline) errors.push('Headline: write a short headline.');
  else if (headline.length > 120) errors.push('Headline: use at most 120 characters.');
  if (subheadline.length > 200) errors.push('Sub-headline: use at most 200 characters.');
  if (benefits.length > MAX_BENEFITS) errors.push(`Benefits: use at most ${MAX_BENEFITS} lines.`);
  if (benefits.some(b => b.length > 100)) errors.push('Benefits: each line at most 100 characters.');
  if (button.length > 30) errors.push('Button text: use at most 30 characters.');
  if (pixel && !/^[A-Za-z0-9]{8,40}$/.test(pixel)) errors.push('TikTok Pixel ID: letters and numbers only (8 to 40), or leave it empty.');
  if (!isSlug(slug)) errors.push('Page address: use 3 to 60 small English letters, numbers and single hyphens, for example red-panjabi.');
  if (form.photos.length > MAX_PHOTOS) errors.push(`Use at most ${MAX_PHOTOS} photos.`);
  if (video && (video.length > 300 || !parseVideo(video))) errors.push('Video link: paste a YouTube or Facebook video link that starts with https://, or leave it empty.');
  if (videoPath && !isVideoPath(videoPath)) errors.push('Uploaded video: not valid. Remove it and upload again.');
  errors.push(...rv.errors);
  if (reviewPhotos.length > MAX_REVIEW_PHOTOS) errors.push(`Use at most ${MAX_REVIEW_PHOTOS} review screenshots.`);
  if (form.is_active && !form.photos.length) errors.push('Choose at least one photo before turning the page on.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, row: { product_id: productId, slug, headline, subheadline: subheadline || null, benefits,
    photos: form.photos, button_text: button || null, tiktok_pixel: pixel || null, is_active: !!form.is_active,
    video_url: video || null, video_path: videoPath || null, reviews: rv.list, review_photos: reviewPhotos } };
}

/** the address to share in ads: https://shop.pages.dev/lp.html?s=red-panjabi */
export const landingUrl = (origin, slug) => `${String(origin).replace(/\/+$/, '')}/lp.html?s=${encodeURIComponent(slug)}`;

/** slug from the page address: ?s=red-panjabi, or /lp/red-panjabi */
export function slugFromLocation(search, pathname = '') {
  const q = new URLSearchParams(search || '').get('s');
  const raw = q || (String(pathname).match(/\/lp\/([^/]+)\/?$/) || [])[1] || '';
  let s = ''; try { s = decodeURIComponent(raw); } catch { s = ''; }
  s = s.trim().toLowerCase();
  return isSlug(s) ? s : '';
}

/** offer end day (YYYY-MM-DD, Dhaka) -> time left until the end of that day */
export function countdown(endsDay, nowMs = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(endsDay || ''))) return null;
  const end = Date.parse(endsDay + 'T23:59:59+06:00');
  if (!Number.isFinite(end)) return null;
  const left = Math.floor((end - nowMs) / 1000);
  if (left <= 0) return { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  return { done: false, days: Math.floor(left / 86400), hours: Math.floor(left % 86400 / 3600), minutes: Math.floor(left % 3600 / 60), seconds: left % 60 };
}

/** the order sent from a landing page (the database checks everything again) */
export function orderPayload({ slug, requestId, form, product, size, qty, expectedTotal, photo }) {
  return { landing: slug, request_id: requestId, name: form.name, mobile: form.mobile, district: form.district,
    address: form.address, note: form.note, expected_total: expectedTotal,
    items: [{ product_id: product.id, size: size || null, photo: photo || null, qty }] };
}

/* ---------- video link (YouTube or Facebook) ---------- */
const ytVideo = id => ({ kind: 'youtube', embed: 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0' });
/** pasted link -> {kind, embed} for an <iframe>, or null when it is not a YouTube / Facebook video link */
export function parseVideo(text) {
  const raw = String(text || '').trim();
  let u; try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|web)\./, '');
  const idOk = v => /^[A-Za-z0-9_-]{11}$/.test(v || '');
  if (host === 'youtu.be') { const id = u.pathname.slice(1).split('/')[0]; return idOk(id) ? ytVideo(id) : null; }
  if (host === 'youtube.com') {
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/);
    const id = u.pathname === '/watch' ? u.searchParams.get('v') : (m && m[1]);
    return idOk(id) ? ytVideo(id) : null;
  }
  if ((host === 'facebook.com' || host === 'fb.watch') && u.pathname.length > 1) {
    return { kind: 'facebook', embed: 'https://www.facebook.com/plugins/video.php?show_text=false&href=' + encodeURIComponent(raw) };
  }
  return null;
}

/* ---------- customer reviews: one per line, "Name | Comment | 5" (stars are optional) ---------- */
const bnDigits = t => String(t).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
export function parseReviews(text) {
  const list = [], errors = [];
  String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach((line, i) => {
    const parts = line.split('|').map(x => x.replace(/\s+/g, ' ').trim());
    const [name, comment, stars] = parts, at = `Review line ${i + 1}: `;
    if (parts.length < 2 || parts.length > 3 || !name || !comment) { errors.push(at + 'write it as  Name | Comment  (stars are optional: Name | Comment | 5).'); return; }
    if (name.length > 60) { errors.push(at + 'name is longer than 60 characters.'); return; }
    if (comment.length > 300) { errors.push(at + 'comment is longer than 300 characters.'); return; }
    const n = stars ? bnDigits(stars) : '';
    if (stars && !/^[1-5]$/.test(n)) { errors.push(at + 'stars must be a number from 1 to 5.'); return; }
    list.push(n ? { name, text: comment, stars: Number(n) } : { name, text: comment });
  });
  if (list.length > MAX_REVIEWS) errors.push(`Use at most ${MAX_REVIEWS} written reviews.`);
  return { list, errors };
}
export const reviewsToText = list => (Array.isArray(list) ? list : []).map(r => [r.name, r.text, r.stars].filter(v => v !== undefined && v !== null && v !== '').join(' | ')).join('\n');

/* ---------- copy a page: same content, new address, switched off until the owner checks it ---------- */
export const copySlug = slug => String(slug || '').slice(0, 55).replace(/-+$/, '') + '-copy';
export const copyForm = row => ({ ...formFrom(row), slug: copySlug(row && row.slug), is_active: false });

/* ---------- video file uploaded from the phone (bucket "landing-videos") ---------- */
const UUID_RE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const VIDEO_PATH = new RegExp('^' + UUID_RE + '/' + UUID_RE + '\\.(mp4|webm|mov)$');
export const isVideoPath = p => typeof p === 'string' && VIDEO_PATH.test(p);
/** '' when the file can be uploaded, otherwise the reason */
export function checkVideoFile(file) {
  if (!file) return 'Choose a video file.';
  if (!VIDEO_TYPES[file.type]) return 'Only mp4, webm or mov videos can be uploaded.';
  if (file.size > MAX_VIDEO_BYTES) return 'This video is ' + (file.size / 1048576).toFixed(1) + ' MB. The limit is 25 MB: make it shorter (about 30 seconds) or paste a YouTube / Facebook link.';
  if (file.size <= 0) return 'This video file is empty.';
  return '';
}
export const videoPathFor = (productId, fileId, type) => productId + '/' + fileId + '.' + VIDEO_TYPES[type];
export const videoUrl = (base, path) => String(base).replace(/\/+$/, '') + '/storage/v1/object/public/landing-videos/' + path;
