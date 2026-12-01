/*
FILE: public/js/modules/reviews-logic.js
PURPOSE: Pure rules of the Customer Reviews page (admin): a review (name, optional Facebook link, text, stars, screenshot)
         and a shop video (title, uploaded file or YouTube / Facebook link). The database checks the same rules again
         (028_shop_reviews.sql). Unit-tested (tests/unit/landing.test.mjs).
*/
import { parseVideo, isVideoPath } from './landing-logic.js';

export const MAX_NAME = 60, MAX_TEXT = 400, MAX_TITLE = 80;
const FB = /^https:\/\/((www|m|web)\.)?(facebook\.com|fb\.com)\/\S+$/i;
const bnDigits = t => String(t).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim();

/** "facebook.com/rahim" -> "https://facebook.com/rahim"; anything else is left as typed */
export const normalizeFacebook = v => { const s = String(v ?? '').trim(); return /^(www\.|m\.|web\.)?(facebook\.com|fb\.com)\//i.test(s) ? 'https://' + s : s; };
export const isFacebookUrl = v => typeof v === 'string' && v.length <= 300 && FB.test(v);
export const snippet = (text, n = 90) => { const s = clean(text); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

export function reviewForm(r) {
  const x = r || {};
  return { customer_name: x.customer_name || '', facebook_url: x.facebook_url || '', review_text: x.review_text || '',
    stars: x.stars ? String(x.stars) : '', screenshot: x.screenshot || '', is_visible: x.is_visible !== false, sort_order: String(x.sort_order ?? 0) };
}

/** -> {ok:true, row} or {ok:false, errors[]} */
export function buildReview(form) {
  const errors = [];
  const name = clean(form.customer_name), text = clean(form.review_text), shot = String(form.screenshot || '').trim();
  const fb = normalizeFacebook(form.facebook_url), stars = bnDigits(clean(form.stars)), order = bnDigits(clean(form.sort_order || '0'));
  if (!name) errors.push('Customer name: write the name to show.');
  else if (name.length > MAX_NAME) errors.push(`Customer name: use at most ${MAX_NAME} characters.`);
  if (fb && !isFacebookUrl(fb)) errors.push('Facebook link: paste the profile link that starts with https://facebook.com/ , or leave it empty.');
  if (text.length > MAX_TEXT) errors.push(`Review: use at most ${MAX_TEXT} characters.`);
  if (!text && !shot) errors.push('Write the review, or add a screenshot (or both).');
  if (stars && !/^[1-5]$/.test(stars)) errors.push('Stars: choose 1 to 5, or leave empty.');
  if (!/^-?\d{1,3}$/.test(order)) errors.push('Order: use a number such as 0, 1, 2 (smaller shows first).');
  if (errors.length) return { ok: false, errors };
  return { ok: true, row: { customer_name: name, facebook_url: fb || null, review_text: text || null, stars: stars ? Number(stars) : null,
    screenshot: shot || null, is_visible: !!form.is_visible, sort_order: Number(order) } };
}

export function videoForm(v) {
  const x = v || {};
  return { title: x.title || '', video_url: x.video_url || '', video_path: x.video_path || '', is_visible: x.is_visible !== false, sort_order: String(x.sort_order ?? 0) };
}

export function buildVideo(form) {
  const errors = [];
  const title = clean(form.title), url = String(form.video_url || '').trim(), path = String(form.video_path || '').trim(), order = bnDigits(clean(form.sort_order || '0'));
  if (title.length > MAX_TITLE) errors.push(`Title: use at most ${MAX_TITLE} characters.`);
  if (url && (url.length > 300 || !parseVideo(url))) errors.push('Video link: paste a YouTube or Facebook video link that starts with https://, or leave it empty.');
  if (path && !isVideoPath(path)) errors.push('Uploaded video: not valid. Remove it and upload again.');
  if (!url && !path) errors.push('Upload a video or paste a YouTube / Facebook link.');
  if (!/^-?\d{1,3}$/.test(order)) errors.push('Order: use a number such as 0, 1, 2 (smaller shows first).');
  if (errors.length) return { ok: false, errors };
  return { ok: true, row: { title: title || null, video_url: url || null, video_path: path || null, is_visible: !!form.is_visible, sort_order: Number(order) } };
}
