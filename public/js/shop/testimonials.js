/*
FILE: public/js/shop/testimonials.js
PURPOSE: Customer reviews and videos on the customer pages (shop home: reviews as a card slider, videos as their own home section; landing pages: reviews list). One place to read them:
         shop_testimonials() (028_shop_reviews.sql), managed in the admin menu "Customer Reviews".
         All text is put on the page as text (never as HTML). A Facebook link is shown only if it is a real facebook.com link.
*/
import { getConfig } from '../core/config.js';
import { el } from '../core/ui.js';
import { photoUrl } from '../modules/online-logic.js';
import * as L from '../modules/landing-logic.js';
import { isFacebookUrl } from '../modules/reviews-logic.js';
import { trackCustomerVideo } from './media-focus.js';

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

/** Shop home: the reviews as a row of cards (photo or message screenshot with the customer's name on it; a review with only
    text becomes a text card). Swipe sideways; it also moves by itself until the customer touches it. */
export function momentsSection(reviews) {
  if (!reviews.length) return null;
  const card = r => {
    const n = Number(r.stars);
    const stars = n >= 1 && n <= 5 ? el('span', { class: 'lp-stars', role: 'img', 'aria-label': n + ' স্টার' }, '★'.repeat(n) + '☆'.repeat(5 - n)) : null;
    const who = isFacebookUrl(r.facebook_url)
      ? el('a', { href: r.facebook_url, target: '_blank', rel: 'noopener noreferrer nofollow' }, r.name) : el('span', {}, r.name);
    const chip = el('span', { class: 'rv-chip' }, el('i', { 'aria-hidden': 'true' }), who);
    if (!r.screenshot) return el('article', { class: 'rv-card rv-text' }, stars, r.text ? el('p', {}, r.text) : null, chip);
    return el('article', { class: 'rv-card' },
      el('a', { class: 'rv-pic', href: photo(r.screenshot), target: '_blank', rel: 'noopener', 'aria-label': r.name + ' - বড় করে দেখুন' },
        el('img', { src: photo(r.screenshot), alt: '', loading: 'lazy', decoding: 'async' })),
      el('div', { class: 'rv-cap' }, stars, r.text ? el('p', {}, r.text) : null, chip));
  };
  const track = el('div', { class: 'rv-track' }, reviews.map(card));
  const box = el('section', { class: 'rv-moments', 'aria-label': 'কাস্টমারদের মতামত' },
    el('h2', {}, 'কাস্টমারদের মতামত'), el('p', { class: 'rv-sub' }, 'আমাদের কাস্টমাররা কী বলছেন'), track);
  let stopped = reviews.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches, visible = false;
  ['pointerdown', 'touchstart', 'wheel', 'focusin'].forEach(name => track.addEventListener(name, () => { stopped = true; }, { passive: true }));
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(e => { visible = e[0].isIntersecting; }, { threshold: 0.3 }) : null;
  if (io) io.observe(box); else visible = true;
  const timer = setInterval(() => {
    if (!box.isConnected) { clearInterval(timer); if (io) io.disconnect(); return; }
    if (stopped || !visible || document.hidden) return;
    const a = track.children[0], b = track.children[1], pitch = b ? b.offsetLeft - a.offsetLeft : track.clientWidth;
    if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 4) track.scrollTo({ left: 0, behavior: 'smooth' });
    else track.scrollBy({ left: pitch, behavior: 'smooth' });
  }, 3500);
  return box;
}

export function videosSection(videos) {
  const items = videos.map(v => {
    let player = null;
    if (v.video_path && L.isVideoPath(v.video_path)) {
      player = trackCustomerVideo(el('video', { class: 'lp-video-file', controls: true, playsinline: true, preload: 'metadata', src: L.videoUrl(getConfig().url, v.video_path) }));
    } else {
      const e = L.parseVideo(v.video_url);
      if (e) player = el('div', { class: 'lp-video-frame' }, el('iframe', { src: e.embed, title: v.title || 'ভিডিও', loading: 'lazy', allowfullscreen: 'true',
        allow: 'fullscreen; picture-in-picture; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin' }));
    }
    return player ? el('div', { class: 'lp-video-item' }, v.title ? el('h3', {}, v.title) : null, player) : null;
  }).filter(Boolean);
  return items.length ? el('section', { class: 'lp-video s-videos', 'aria-label': 'ভিডিও' }, el('h2', {}, 'ভিডিও দেখুন'), items) : null;
}
