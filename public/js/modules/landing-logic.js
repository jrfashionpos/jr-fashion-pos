/*
FILE: public/js/modules/landing-logic.js
PURPOSE: Pure rules of the Landing Pages feature: page address (slug), benefit lines, photo choice, row to save,
         link, offer countdown and the order sent from a landing page. The database checks the same rules again
         (025_landing_pages.sql). Unit-tested (tests/unit/landing.test.mjs).
*/
export const MAX_PHOTOS = 8;
export const MAX_BENEFITS = 8;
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
  if (form.is_active && !form.photos.length) errors.push('Choose at least one photo before turning the page on.');
  if (errors.length) return { ok: false, errors };
  return { ok: true, row: { product_id: productId, slug, headline, subheadline: subheadline || null, benefits,
    photos: form.photos, button_text: button || null, tiktok_pixel: pixel || null, is_active: !!form.is_active } };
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
