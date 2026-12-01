/*
FILE: public/js/shop/testimonials.js
PURPOSE: Customer reviews and videos on the customer pages (shop home and landing pages). One place to read them:
         shop_testimonials() (028_shop_reviews.sql), managed in the admin menu "Customer Reviews".
         All text is put on the page as text (never as HTML). A Facebook link is shown only if it is a real facebook.com link.
*/
import { getConfig } from '../core/config.js';
import { el } from '../core/ui.js';
import { photoUrl } from '../modules/online-logic.js';
import * as L from '../modules/landing-logic.js';
import { isFacebookUrl } from '../modules/reviews-logic.js';

const photo = path => photoUrl(getConfig().url, path);

/** call = the page's public rpc caller. Never fails: nothing found -> empty lists. */
export async function loadTestimonials(call) {
  try {
    const r = await call('shop_testimonials');
    const d = r.ok && r.data ? r.data : {};
    return { reviews: Array.isArray(d.reviews) ? d.reviews : [], videos: Array.isArray(d.videos) ? d.videos : [] };
  } catch { return { reviews: [], videos: [] }; }
}

export function reviewsSection(reviews) {
  if (!reviews.length) return null;
  const stars = n => el('span', { class: 'lp-stars', role: 'img', 'aria-label': n + ' স্টার' }, '★'.repeat(n) + '☆'.repeat(5 - n));
  const who = r => isFacebookUrl(r.facebook_url)
    ? el('a', { href: r.facebook_url, target: '_blank', rel: 'noopener noreferrer nofollow' }, r.name + ' (Facebook)') : r.name;
  return el('section', { class: 'lp-reviews' }, el('h2', {}, 'কাস্টমারদের মতামত'),
    reviews.map(r => el('blockquote', { class: 'lp-review' },
      Number(r.stars) >= 1 && Number(r.stars) <= 5 ? stars(Number(r.stars)) : null,
      r.text ? el('p', {}, r.text) : null,
      r.screenshot ? el('a', { class: 'lp-shot', href: photo(r.screenshot), target: '_blank', rel: 'noopener', 'aria-label': 'কাস্টমারের মেসেজ বড় করে দেখুন' },
        el('img', { src: photo(r.screenshot), alt: 'কাস্টমারের মেসেজ', loading: 'lazy' })) : null,
      el('footer', {}, '— ', who(r)))));
}

export function videosSection(videos) {
  const items = videos.map(v => {
    let player = null;
    if (v.video_path && L.isVideoPath(v.video_path)) {
      player = el('video', { class: 'lp-video-file', controls: true, playsinline: true, preload: 'metadata', src: L.videoUrl(getConfig().url, v.video_path) });
    } else {
      const e = L.parseVideo(v.video_url);
      if (e) player = el('div', { class: 'lp-video-frame' }, el('iframe', { src: e.embed, title: v.title || 'ভিডিও', loading: 'lazy', allowfullscreen: 'true',
        allow: 'fullscreen; picture-in-picture; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin' }));
    }
    return player ? el('div', { class: 'lp-video-item' }, v.title ? el('h3', {}, v.title) : null, player) : null;
  }).filter(Boolean);
  return items.length ? el('section', { class: 'lp-video' }, el('h2', {}, 'ভিডিও দেখুন'), items) : null;
}
