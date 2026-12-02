/*
FILE: public/js/shop/shop.js
PURPOSE: The customer online shop (public/index.html): home, search, categories, product page with gallery,
         footer. Reads ONLY through shop_info / shop_products / shop_product / shop_testimonials / shop_slides; cart and ordering: checkout.js.
         All text is put on the page as text (never as HTML).
*/
import { getConfig } from '../core/config.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken, getSession } from '../core/auth.js';
import { el } from '../core/ui.js';
import { photoUrl } from '../modules/online-logic.js';
import { videoUrl } from '../modules/landing-logic.js';
import * as S from './shop-logic.js';
import * as C from './cart-logic.js';
import { getCart, saveCart, showCart, showCheckout, showDone } from './checkout.js';
import { showTrack } from './track.js';
import { startPixel, track, cartData } from './pixel.js';
import { loadTestimonials, momentsSection, videosSection } from './testimonials.js';
import { isCustomerVideoPlaying, onMediaFocusChange } from './media-focus.js';

const PAGE = 24;
const root = document.getElementById('shop');
const url = path => photoUrl(getConfig().url, path);

/** Public call. A signed-in owner sends the sign-in too, so a closed shop can be previewed. */
async function call(name, args = {}) {
  const token = getSession() ? await getAccessToken() : null;
  const send = t => request('/rest/v1/rpc/' + name, { method: 'POST', body: args, token: t });
  let r = await send(token);
  if (token && r.status === 401) r = await send(null);
  return r;
}

const note = (text, retry) => el('div', { class: 's-note' }, el('p', {}, text),
  retry ? el('button', { class: 's-btn', type: 'button', onclick: retry }, 'আবার চেষ্টা করুন') : null);
const adminLink = () => el('a', { class: 's-admin', href: 'admin/' }, 'Admin');

let info, view, searchBox, seq = 0, searchTimer;

function header() {
  searchBox = el('input', { class: 's-search', type: 'search', placeholder: 'পণ্য খুঁজুন...', 'aria-label': 'পণ্য খুঁজুন', maxlength: 60 });
  searchBox.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => {
    const q = searchBox.value.trim(), next = q ? '#/s/' + encodeURIComponent(q) : '#/';
    if (S.parseRoute(location.hash).search || !q) { history.replaceState(null, '', next); render(); }   // typing does not fill the Back history
    else location.hash = next;
  }, 350); });
  return el('header', { class: 's-head' }, el('div', { class: 's-wrap' },
    el('div', { class: 's-top' },
      el('a', { class: 's-brand', href: '#/' }, info.logo ? el('img', { src: url(info.logo), alt: '' }) : null, el('span', {}, info.name || 'Shop')),
      el('nav', { class: 's-actions' }, el('a', { class: 's-trackbtn', href: '#/track' }, 'অর্ডার ট্র্যাক'),
        info.visible && C.canOrder(info) ? el('a', { class: 's-cart', href: '#/cart' }, 'কার্ট', el('span', { class: 's-count', 'data-cart-count': true }, C.count(getCart()))) : null)),
    info.visible ? searchBox : null));
}

const ICONS = {
  track: 'M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  phone: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  wa: 'M3 21l1.700-5A9 9 0 1 1 8 19.300zM9 8c0 4 3 7 7 7l1-2-3-1-1 1c-1.500-.5-2.500-1.500-3-3l1-1-1-3z',
  fb: 'M15 3h-2a4 4 0 0 0-4 4v3H6v4h3v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z' };
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICONS[name]); svg.append(path);
  return svg;
}
const contact = (name, title, text, href, outside) => el('a', { class: 's-contact is-' + name, href, target: outside ? '_blank' : false, rel: outside ? 'noopener' : false },
  el('span', { class: 's-icon' }, icon(name)), el('span', {}, el('strong', {}, title), el('small', {}, text)));

function footer() {
  const tel = S.telLink(info.phone), wa = S.waLink(info.whatsapp), fb = S.safeLink(info.facebook);
  return el('footer', { class: 's-foot' }, el('div', { class: 's-wrap' },
    el('strong', {}, info.name || ''),
    info.address ? el('p', {}, info.address) : null,
    el('nav', { class: 's-contacts', 'aria-label': 'যোগাযোগ' },
      contact('track', 'অর্ডার ট্র্যাক', 'অর্ডারের অবস্থা দেখুন', '#/track'),
      tel ? contact('phone', 'ফোন করুন', info.phone, tel) : null,
      wa ? contact('wa', 'WhatsApp', 'মেসেজ পাঠান', wa, true) : null,
      fb ? contact('fb', 'Facebook', 'আমাদের পেজ দেখুন', fb, true) : null),
    info.visible ? el('details', {}, el('summary', {}, 'ফেরত নীতি'), el('p', { class: 's-pre' }, info.return_policy || S.DEFAULT_RETURN_POLICY)) : null,
    window.Capacitor || matchMedia('(display-mode: standalone)').matches ? null
      : el('button', { class: 's-btn s-primary', type: 'button', onclick: () => window.jrInstall && window.jrInstall() }, '📲 অ্যাপ ইনস্টল করুন'),
    adminLink()));
}

const picture = (path, alt, cls) => path ? el('img', { class: cls, src: url(path), alt, loading: 'lazy' }) : el('span', { class: cls });

let offers = { banner: null, items: [] }, oldPrice = new Map();
async function loadOffers() {
  const r = await call('shop_offers');
  offers = r.ok && r.data ? r.data : { banner: null, items: [] };
  oldPrice = new Map((offers.items || []).map(x => [x.id, x.old_price]));
}
const was = p => oldPrice.has(p.id) && Number(oldPrice.get(p.id)) > Number(p.price) ? el('del', { class: 's-was' }, S.money(oldPrice.get(p.id))) : null;
const endDay = d => new Date(d + 'T12:00:00+06:00').toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long' });

/** '১৩% ছাড়', or 'অফার' when it is under 1% */
function offText(p) {
  const n = S.discountPercent(oldPrice.get(p.id), p.price);
  return n ? n.toLocaleString('bn-BD') + '% ছাড়' : 'অফার';
}
/** running offers as a slider; each slide opens its product */
function drawOffers(box) {
  const list = (offers.items || []).filter(x => x.in_stock).slice(0, 12);
  box.replaceChildren(...(list.length ? [el('h2', { class: 's-title' }, 'চলমান অফার'), heroSlider(list, 'চলমান অফার', 's-hero s-hero-offer')] : []));
}

const productCard = p => el('a', { class: 's-card' + (p.in_stock ? '' : ' is-out'), href: '#/p/' + p.id },
  picture(p.photo, p.name, 's-card-pic'),
  el('span', { class: 's-card-text' }, el('span', { class: 's-name' }, p.name), el('span', { class: 's-price' }, S.money(p.price), ' ', was(p)),
    !p.in_stock ? el('span', { class: 's-badge' }, 'স্টক শেষ') : was(p) ? el('span', { class: 's-badge s-badge-offer' }, offText(p)) : null));

const SECTIONS = [['new', 'নিউ অ্যারাইভাল'], ['best', 'বেস্ট সেলার'], ['popular', 'পপুলার পণ্য']];
/** Top slider of products the owner ticked. Swipe, dots, moves by itself until the customer touches it. */
function heroSlider(items, label = 'বাছাই করা পণ্য', cls = 's-hero') {
  const track = el('div', { class: 's-hero-track' }, items.map(p => el('a', { class: 's-slide', href: '#/p/' + p.id },
    el('span', { class: 's-slide-text' }, was(p) ? el('span', { class: 's-off' }, offText(p)) : null, el('strong', {}, p.name),
      el('span', { class: 's-slide-price' }, S.money(p.price), ' ', was(p)),
      p.ends ? el('small', {}, endDay(p.ends) + ' পর্যন্ত') : null,
      el('span', { class: 's-slide-btn' }, 'অর্ডার করুন')),
    picture(p.photo, p.name, 's-slide-pic'))));
  let now = 0, stopped = items.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = i => track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
  const dots = items.length < 2 ? [] : items.map((p, i) => el('button', { type: 'button', 'aria-label': 'স্লাইড ' + (i + 1),
    'aria-current': i === 0 ? 'true' : false, onclick: () => { stopped = true; go(i); } }));
  track.addEventListener('scroll', () => {
    now = Math.round(track.scrollLeft / (track.clientWidth || 1));
    dots.forEach((d, i) => i === now ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'));
  }, { passive: true });
  const box = el('section', { class: cls, 'aria-label': label }, track, el('div', { class: 's-dots' }, dots));
  ['pointerdown', 'touchstart', 'focusin', 'wheel'].forEach(name => box.addEventListener(name, () => { stopped = true; }, { passive: true }));
  const timer = setInterval(() => {
    if (!box.isConnected || stopped) { clearInterval(timer); return; }
    if (!document.hidden) go((now + 1) % items.length);
  }, 4500);
  return box;
}

/** Photo / video slider (menu "Shop Slider"): only the picture or the video, no text. Videos play muted; the sound button
    (and, with a mouse, the volume bar) is for the customer. Swipe, dots and moving by itself work like the product slider. */
function mediaSlider(slides) {
  const base = getConfig().url, n = slides.length;
  let now = 0, shownAt = Date.now(), visible = false, muted = true, volume = 1;
  let stopped = n < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const videos = slides.map(() => null);
  // each slide takes the shape of its own picture / video (between 3:4 tall and 16:9 wide), so the whole picture shows
  const shape = (node, w, h) => { if (w && h) node.style.aspectRatio = String(Math.min(1.78, Math.max(0.75, w / h))); };
  const nodes = slides.map((s, i) => {
    let media;
    if (s.video_path) {
      media = el('video', { class: 's-media-el', src: videoUrl(base, s.video_path), muted: true, playsinline: true, preload: i === 0 ? 'auto' : 'metadata', 'aria-hidden': 'true', tabindex: '-1' });
      media.muted = true; videos[i] = media;
    } else media = el('img', { class: 's-media-el', src: url(s.photo), alt: '', decoding: 'async' });
    const node = s.product_id ? el('a', { class: 's-slide', href: '#/p/' + s.product_id, 'aria-label': 'পণ্য দেখুন' }, media) : el('div', { class: 's-slide' }, media);
    if (s.video_path) media.addEventListener('loadedmetadata', () => shape(node, media.videoWidth, media.videoHeight));
    else { media.addEventListener('load', () => shape(node, media.naturalWidth, media.naturalHeight)); if (media.complete) shape(node, media.naturalWidth, media.naturalHeight); }
    return node;
  });
  const track = el('div', { class: 's-hero-track' }, nodes);
  const go = i => track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
  const dots = n < 2 ? [] : slides.map((s, i) => el('button', { type: 'button', 'aria-label': 'স্লাইড ' + (i + 1),
    'aria-current': i === 0 ? 'true' : false, onclick: () => { stopped = true; go(i); } }));

  const btn = el('button', { type: 'button' });
  const vol = el('input', { class: 's-vol', type: 'range', min: '0', max: '1', step: '0.05', value: '1', 'aria-label': 'ভলিউম' });
  const sound = el('div', { class: 's-sound', hidden: !videos[0] }, vol, btn);
  const applySound = () => {
    videos.forEach(v => { if (v) { v.muted = muted; v.volume = volume; } });
    btn.textContent = muted ? '🔇' : '🔊';
    btn.setAttribute('aria-label', muted ? 'সাউন্ড চালু করুন' : 'সাউন্ড বন্ধ করুন');
    vol.value = muted ? 0 : volume;
  };
  btn.addEventListener('click', () => { muted = !muted; if (!muted && !volume) volume = 1; applySound(); });
  vol.addEventListener('input', () => { volume = Number(vol.value); muted = volume === 0; applySound(); });

  // the slider is as tall as the slide on screen (it follows the picture's shape; a resize or a loaded picture updates it)
  const fit = () => { const h = nodes[now].offsetHeight; if (h) track.style.height = h + 'px'; };
  const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null;
  if (ro) nodes.forEach(node => ro.observe(node));

  // only the slide on screen plays; off screen or another tab -> paused
  const sync = () => videos.forEach((v, k) => { if (!v) return; if (visible && k === now && !document.hidden && !isCustomerVideoPlaying()) v.play().catch(() => {}); else v.pause(); });   // a video the customer started (Videos section) wins
  const show = i => {
    now = i; shownAt = Date.now();
    dots.forEach((d, k) => k === i ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'));
    sound.hidden = !videos[i];
    if (videos[i]) videos[i].currentTime = 0;
    fit(); sync();
  };
  track.addEventListener('scroll', () => {
    const i = Math.round(track.scrollLeft / (track.clientWidth || 1));
    if (i !== now && i >= 0 && i < n) show(i);
  }, { passive: true });
  videos.forEach((v, k) => {
    if (!v) return;
    const next = () => { if (k !== now) return; if (stopped) { v.currentTime = 0; v.play().catch(() => {}); } else go((now + 1) % n); };
    v.addEventListener('ended', next);
    v.addEventListener('error', () => { if (!stopped && n > 1) next(); });      // a video that cannot load is skipped
  });

  const box = el('section', { class: 's-hero s-media', 'aria-label': 'স্লাইডার' }, el('div', { class: 's-media-stage' }, track, sound), el('div', { class: 's-dots' }, dots));
  ['pointerdown', 'touchstart', 'focusin', 'wheel'].forEach(name => track.addEventListener(name, () => { stopped = true; }, { passive: true }));
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(e => { visible = e[0].isIntersecting; sync(); }, { threshold: 0.4 }) : null;
  if (io) io.observe(box); else setTimeout(() => { visible = true; sync(); }, 0);
  document.addEventListener('visibilitychange', sync);
  const offFocus = onMediaFocusChange(sync);
  const timer = setInterval(() => {
    if (!box.isConnected) {                                                      // the customer left the home page
      clearInterval(timer); offFocus(); document.removeEventListener('visibilitychange', sync); if (io) io.disconnect(); if (ro) ro.disconnect(); videos.forEach(v => v && v.pause()); return;
    }
    if (stopped || document.hidden || !visible || videos[now]) return;           // a video slide moves on when the video ends
    if (Date.now() - shownAt >= 4500) go((now + 1) % n);
  }, 500);
  applySound();
  return box;
}

/** Swipe rows on the home page. Empty or unavailable -> nothing is shown. */
/** Banner: own photo or the chosen product's photo; with a product it opens that product. */
async function fillBanner(box, my) {
  const r = await call('shop_banner');
  const p = r.ok ? r.data : null;
  if (my !== seq || !p) return;
  box.replaceChildren(info.banner
    ? el('a', { class: 's-banner-link', href: '#/p/' + p.id }, el('img', { class: 's-banner', src: url(info.banner), alt: p.name }))
    : heroSlider([p], 'ব্যানার'));
}

async function fillSections(boxes, my) {
  const [r, sl] = await Promise.all([call('shop_sections'), call('shop_slides')]);   // shop_slides missing -> product slider as before
  if (my !== seq) return;
  const slides = sl.ok && Array.isArray(sl.data) ? sl.data : [];
  if (slides.length) boxes.slider.replaceChildren(mediaSlider(slides));
  if (!r.ok || !r.data) return;
  if (!slides.length && r.data.slider?.length) boxes.slider.replaceChildren(heroSlider(r.data.slider));
  for (const [key, title] of SECTIONS) {
    if (r.data[key]?.length) boxes[key].replaceChildren(el('section', {}, el('h2', { class: 's-title' }, title), el('div', { class: 's-rail' }, r.data[key].map(productCard))));
  }
}

async function showHome(route, my) {
  const home = !route.search && !route.category;
  const grid = el('div', { class: 's-grid' }), more = el('div', { class: 's-more' });
  const cats = info.categories || [];
  const saved = home ? await call('shop_layout') : null;   // not available -> default order
  if (my !== seq) return;
  const trust = home ? el('div', { class: 's-trust' }) : null;      // customer reviews (Customer Reviews menu), end of the home page; videos are their own home section
  const boxes = Object.fromEntries(S.HOME_SECTIONS.map(key => [key, el('div', {})]));
  const chip = (label, href, on) => el('a', { class: 's-chip', href, 'aria-current': on ? 'true' : false }, label);
  const chips = cats.length ? el('nav', { class: 's-chips', 'aria-label': 'ক্যাটাগরি' }, chip('সব', '#/', !route.category && !route.search),
    cats.map(c => chip(c, '#/c/' + encodeURIComponent(c), route.category === c))) : null;
  if (chips) boxes.categories.append(chips);
  if (info.banner) boxes.banner.append(el('img', { class: 's-banner', src: url(info.banner), alt: info.name || '' }));
  if (C.canOrder(info)) boxes.perks.append(el('ul', { class: 's-perks' },
    el('li', {}, el('strong', {}, 'ক্যাশ অন ডেলিভারি'), 'পণ্য হাতে পেয়ে টাকা দিন'),
    el('li', {}, el('strong', {}, 'ডেলিভারি চার্জ'), 'ঢাকা ' + S.money(info.delivery_inside) + ', বাইরে ' + S.money(info.delivery_outside))));
  const layout = S.homeLayout(saved?.ok ? saved.data : null).filter(x => x.on);
  const on = key => layout.some(x => x.key === key);
  view.replaceChildren(...[
    ...(home ? layout.map(x => boxes[x.key]) : [chips]),     // category and search pages always keep the categories
    el('h1', { class: 's-title s-all' }, route.search ? 'খোঁজার ফলাফল' : route.category || 'সব পণ্য'),
    grid, more, trust].filter(Boolean));
  const ready = loadOffers().then(() => { if (my === seq && home && on('offers')) drawOffers(boxes.offers); });
  const active = view.querySelector('.s-chip[aria-current="true"]');
  if (active) active.parentNode.scrollLeft = active.offsetLeft - active.parentNode.offsetLeft - 16;
  let shown = 0;
  async function load() {
    const waiting = Array.from({ length: 4 }, () => el('span', { class: 's-skeleton', 'aria-hidden': 'true' }));
    grid.append(...waiting);
    more.replaceChildren(el('p', { role: 'status' }, 'লোড হচ্ছে...'));
    await ready;
    const r = await call('shop_products', { p_search: route.search || null, p_category: route.category || null, p_offset: shown, p_limit: PAGE });
    if (my !== seq) return;
    waiting.forEach(n => n.remove());
    if (!r.ok || !r.data) { more.replaceChildren(note('পণ্য লোড করা যায়নি। ইন্টারনেট দেখে নিন।', load)); return; }
    shown += r.data.items.length;
    grid.append(...r.data.items.map(productCard));
    if (!shown) more.replaceChildren(note('কোনো পণ্য পাওয়া যায়নি।'));
    else more.replaceChildren(...(r.data.items.length && shown < r.data.total ? [el('button', { class: 's-btn', type: 'button', onclick: load }, 'আরও দেখুন')] : []));
  }
  if (home) ready.then(() => {
    if (on('banner')) fillBanner(boxes.banner, my);
    fillSections(boxes, my);
  });
  if (home) loadTestimonials(call).then(d => { if (my === seq) { trust.replaceChildren(...[momentsSection(d.reviews)].filter(Boolean)); const v = videosSection(d.videos); if (v && on('videos')) boxes.videos.replaceChildren(v); } });
  await load();
}

async function showProduct(id, my) {
  view.replaceChildren(note('লোড হচ্ছে...'));
  const [r] = await Promise.all([call('shop_product', { p_id: id }), loadOffers()]);
  if (my !== seq) return;
  if (!r.ok) { view.replaceChildren(note('পণ্যটি লোড করা যায়নি।', render)); return; }
  const p = r.data;
  if (!p) { view.replaceChildren(note('পণ্যটি এখন পাওয়া যাচ্ছে না।'), el('a', { class: 's-btn', href: '#/' }, 'সব পণ্য দেখুন')); return; }
  document.title = p.name + ' - ' + (info.name || '');

  let photo = 0, size = null, qty = 1, added = false;
  const big = el('div', { class: 's-big' }), thumbs = el('div', { class: 's-thumbs' }), sizes = el('div', { class: 's-chips' }), order = el('div', { class: 's-order' });
  function drawPhoto() {
    big.replaceChildren(...[picture(p.photos[photo], p.name + ' - ছবি ' + (photo + 1), 's-big-pic'),
      p.photos.length > 1 ? el('span', { class: 's-counter' }, (photo + 1) + ' / ' + p.photos.length) : null].filter(Boolean));
    thumbs.replaceChildren(...(p.photos.length > 1 ? p.photos.map((path, i) => el('button', { class: 's-thumb', type: 'button', 'aria-pressed': String(i === photo), 'aria-label': 'ছবি ' + (i + 1),
      onclick: () => { photo = i; added = false; drawPhoto(); drawOrder(); } }, picture(path, '', 's-thumb-pic'))) : []));
  }
  let touch = null;      // swipe left / right on the big photo
  big.addEventListener('touchstart', e => { touch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  big.addEventListener('touchend', e => {
    if (!touch || p.photos.length < 2) return;
    const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1];
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
    photo = (photo + (dx < 0 ? 1 : -1) + p.photos.length) % p.photos.length; added = false; drawPhoto(); drawOrder();
  }, { passive: true });
  function drawSizes() {
    sizes.replaceChildren(...p.sizes.map(x => el('button', { class: 's-chip', type: 'button', 'aria-pressed': String(x === size), onclick: () => { size = x; added = false; drawSizes(); drawOrder(); } }, x)));
  }
  function drawOrder() {
    if (!p.in_stock) { order.replaceChildren(el('p', { class: 's-out' }, 'এই পণ্যের স্টক এখন শেষ।')); return; }
    if (p.sizes.length && !size) { order.replaceChildren(el('p', {}, 'অর্ডার করতে আগে সাইজ বেছে নিন।')); return; }
    const text = S.orderText({ name: p.name, price: p.price, size, photoNo: p.photos.length > 1 ? photo + 1 : null, link: location.href });
    const wa = S.waLink(info.whatsapp, text), tel = S.telLink(info.phone);
    const shop = C.canOrder(info);
    const add = () => {
      const res = C.addLine(getCart(), { id: p.id, name: p.name, price: Number(p.price), photo: p.photos[photo], size, qty });
      if (res.ok) { saveCart(res.cart); const line = [{ id: p.id, qty }]; track('AddToCart', { ...cartData(line, Number(p.price) * qty), content_name: p.name }); }
      return res.ok;
    };
    const step = d => { qty = Math.min(C.MAX_QTY, Math.max(1, qty + d)); added = false; drawOrder(); };
    const buy = !shop ? [] : [
      el('div', { class: 's-qty' }, el('button', { type: 'button', 'aria-label': 'কমান', disabled: qty <= 1, onclick: () => step(-1) }, '−'),
        el('span', {}, qty + ' পিস'), el('button', { type: 'button', 'aria-label': 'বাড়ান', disabled: qty >= C.MAX_QTY, onclick: () => step(1) }, '+')),
      el('button', { class: 's-btn s-primary', type: 'button', onclick: () => { if (add()) location.hash = '#/checkout'; else location.hash = '#/cart'; } }, 'এখনই অর্ডার করুন'),
      el('button', { class: 's-btn', type: 'button', onclick: () => { added = add() ? 'ok' : 'full'; drawOrder(); } }, 'কার্টে যোগ করুন'),
      added ? el('p', { role: 'status' }, added === 'ok' ? 'কার্টে যোগ হয়েছে। ' : 'কার্ট ভরে গেছে। ', el('a', { href: '#/cart' }, 'কার্ট দেখুন')) : null];
    order.replaceChildren(...[...buy, wa ? el('a', { class: 's-btn s-wa', href: wa, target: '_blank', rel: 'noopener' }, 'WhatsApp-এ অর্ডার করুন') : null,
      tel ? el('a', { class: 's-btn' + (wa || shop ? '' : ' s-primary'), href: tel }, 'ফোনে অর্ডার করুন') : null,
      !shop && !wa && !tel ? el('p', {}, 'অর্ডারের ব্যবস্থা শিগগিরই চালু হবে।') : null].filter(Boolean));
  }
  view.replaceChildren(el('a', { class: 's-back', href: '#/' }, '← সব পণ্য'),
    el('div', { class: 's-product' }, el('div', {}, big, thumbs),
      el('div', {}, el('h1', { class: 's-title' }, p.name), el('p', { class: 's-price s-price-big' }, S.money(p.price), ' ', was(p), was(p) ? el('span', { class: 's-off' }, offText(p)) : null),
        el('p', { class: p.in_stock ? 's-in' : 's-out' }, p.in_stock ? 'স্টকে আছে' : 'স্টক শেষ'),
        p.sizes.length ? el('div', {}, el('h2', {}, 'সাইজ'), sizes) : null, order,
        p.description ? el('div', {}, el('h2', {}, 'বিবরণ'), el('p', { class: 's-pre' }, p.description)) : null)));
  drawPhoto(); drawSizes(); drawOrder();
  track('ViewContent', { content_type: 'product', content_ids: [p.id], content_name: p.name, value: Number(p.price), currency: 'BDT' });
  window.scrollTo(0, 0);
}

function render() {
  const my = ++seq, route = S.parseRoute(location.hash);
  if (!info.visible && route.page !== 'track') { view.replaceChildren(note('আমাদের অনলাইন শপ শিগগিরই আসছে।')); return; }
  document.title = info.name || 'Shop';
  if (searchBox && document.activeElement !== searchBox) searchBox.value = route.search || '';
  if (route.page !== 'home') window.scrollTo(0, 0);
  track('PageView');
  if (route.search) track('Search', { search_string: route.search });
  const ctx = { view, call, url, info, isCurrent: () => my === seq, reloadInfo };
  if (route.page === 'product') showProduct(route.id, my);
  else if (route.page === 'cart') showCart(ctx);
  else if (route.page === 'checkout') showCheckout(ctx);
  else if (route.page === 'done') showDone(ctx);
  else if (route.page === 'track') showTrack(ctx);
  else showHome(route, my);
}

async function reloadInfo() {
  const r = await call('shop_info');
  if (r.ok && r.data) Object.assign(info, r.data);
}

export async function startShop() {
  root.replaceChildren(note('লোড হচ্ছে...'));
  const r = await call('shop_info');
  if (!r.ok || !r.data) { root.replaceChildren(note('দোকান খোলা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।', startShop), adminLink()); return; }
  info = r.data; document.title = info.name || 'Shop';
  view = el('main', { class: 's-wrap s-main' });
  root.replaceChildren(...[info.visible && !info.open ? el('p', { class: 's-preview' }, 'Preview: the shop is CLOSED. Only you (signed in) can see the products.') : null,
    header(), view, footer()].filter(Boolean));
  startPixel();
  window.addEventListener('hashchange', render);
  render();
}
