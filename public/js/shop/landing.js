/*
FILE: public/js/shop/landing.js
PURPOSE: The customer landing page (public/lp.html?s=<slug>): photos, headline, price, offer countdown, benefits,
         and the order form (cash on delivery) on the same page. Reads ONLY through shop_landing / shop_info and
         orders ONLY through place_landing_order() (025_landing_pages.sql), which uses the normal place_order().
         All text is put on the page as text (never as HTML). Also shows the video (YouTube / Facebook embed) and customer reviews. Facebook Pixel as in the shop (pixel.js); TikTok Pixel only
         when the owner typed its ID on that landing page.
*/
import { getConfig } from '../core/config.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken, getSession } from '../core/auth.js';
import { el } from '../core/ui.js';
import { photoUrl } from '../modules/online-logic.js';
import * as S from './shop-logic.js';
import * as C from './cart-logic.js';
import * as L from '../modules/landing-logic.js';
import { rememberOrder } from './track.js';
import { startPixel, track, cartData } from './pixel.js';

const root = document.getElementById('lp');
const url = path => photoUrl(getConfig().url, path);
const bn = n => Number(n).toLocaleString('bn-BD');

/** Public call. A signed-in owner sends the sign-in too, so a draft page can be previewed. */
async function call(name, args = {}) {
  const token = getSession() ? await getAccessToken() : null;
  const send = t => request('/rest/v1/rpc/' + name, { method: 'POST', body: args, token: t });
  let r = await send(token);
  if (token && r.status === 401) r = await send(null);
  return r;
}

const note = (text, retry) => el('div', { class: 's-note' }, el('p', {}, text),
  retry ? el('button', { class: 's-btn', type: 'button', onclick: retry }, 'আবার চেষ্টা করুন') : null);
const row = (label, value, cls) => el('p', { class: 's-row' + (cls ? ' ' + cls : '') }, el('span', {}, label), el('strong', {}, value));
const message = list => list.length ? el('div', { class: 's-alert', role: 'alert' }, list.map(t => el('p', {}, t))) : null;
const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));

/* ---------- TikTok Pixel (only when this page has an ID) ---------- */
function startTikTok(id) {
  if (!/^[A-Za-z0-9]{8,40}$/.test(id || '') || window.ttq) return;
  const t = 'ttq', q = window[t] = window[t] || [];
  window.TiktokAnalyticsObject = t;
  q.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie'];
  q.setAndDefer = (o, m) => { o[m] = (...a) => o.push([m, ...a]); };
  q.methods.forEach(m => q.setAndDefer(q, m));
  q.instance = n => { const e = (q._i && q._i[n]) || []; q.methods.forEach(m => q.setAndDefer(e, m)); return e; };
  q.load = (key, opts) => {
    const src = 'https://analytics.tiktok.com/i18n/pixel/events.js';
    q._i = q._i || {}; q._i[key] = []; q._i[key]._u = src;
    q._t = q._t || {}; q._t[key] = +new Date(); q._o = q._o || {}; q._o[key] = opts || {};
    const s = document.createElement('script'); s.async = true; s.src = src + '?sdkid=' + key + '&lib=' + t;
    document.head.append(s);
  };
  q.load(id); q.page();
}
const tt = (event, data = {}) => { try { window.ttq?.track(event, data); } catch { /* tracking must never stop an order */ } };

/* ---------- photo gallery (swipe, counter, thumbnails) ---------- */
function gallery(photos, alt, onShow) {
  const thumbs = [];
  const counter = el('span', { class: 'lp-counter' }, photos.length > 1 ? '1 / ' + photos.length : '');
  const track = el('div', { class: 'lp-track' }, photos.map((p, i) => el('img', { class: 'lp-slide', src: url(p), alt: alt + ' - ছবি ' + (i + 1),
    loading: i ? 'lazy' : 'eager', draggable: 'false' })));
  track.addEventListener('scroll', () => {
    const i = Math.min(photos.length - 1, Math.max(0, Math.round(track.scrollLeft / (track.clientWidth || 1))));
    counter.textContent = photos.length > 1 ? (i + 1) + ' / ' + photos.length : '';
    thumbs.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    onShow(i);
  }, { passive: true });
  if (photos.length > 1) photos.forEach((p, i) => thumbs.push(el('button', { class: 'lp-thumb', type: 'button', 'aria-label': 'ছবি ' + (i + 1),
    'aria-pressed': String(i === 0), onclick: () => track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' }) }, el('img', { src: url(p), alt: '' }))));
  return el('section', { class: 'lp-gallery', 'aria-label': 'পণ্যের ছবি' }, el('div', { class: 'lp-frame' }, track, counter),
    thumbs.length ? el('div', { class: 'lp-thumbs' }, thumbs) : null);
}

/* ---------- video (YouTube / Facebook link made by the owner) ---------- */
function videoBox(lp) {
  if (lp.video_path && L.isVideoPath(lp.video_path)) {       // video uploaded by the owner
    return el('section', { class: 'lp-video' }, el('h2', {}, 'ভিডিও দেখুন'),
      el('video', { class: 'lp-video-file', controls: true, playsinline: true, preload: 'metadata', src: L.videoUrl(getConfig().url, lp.video_path) }));
  }
  const v = L.parseVideo(lp.video_url);
  if (!v) return null;
  return el('section', { class: 'lp-video' }, el('h2', {}, 'ভিডিও দেখুন'),
    el('div', { class: 'lp-video-frame' }, el('iframe', { src: v.embed, title: 'পণ্যের ভিডিও', loading: 'lazy', allowfullscreen: 'true',
      allow: 'fullscreen; picture-in-picture; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin' })));
}

/* ---------- customer reviews: written lines + screenshots ---------- */
function reviewBox(reviews, photos) {
  const list = Array.isArray(reviews) ? reviews : [], shots = Array.isArray(photos) ? photos : [];
  if (!list.length && !shots.length) return null;
  const stars = n => el('span', { class: 'lp-stars', role: 'img', 'aria-label': n + ' স্টার' }, '★'.repeat(n) + '☆'.repeat(5 - n));
  return el('section', { class: 'lp-reviews' }, el('h2', {}, 'কাস্টমারদের মতামত'),
    list.map(r => el('blockquote', { class: 'lp-review' }, Number(r.stars) >= 1 && Number(r.stars) <= 5 ? stars(Number(r.stars)) : null,
      el('p', {}, r.text), el('footer', {}, '— ' + r.name))),
    shots.length ? el('div', { class: 'lp-shots' }, shots.map((s, i) => el('a', { href: url(s), target: '_blank', rel: 'noopener', 'aria-label': 'কাস্টমারের মেসেজ ' + (i + 1) + ' বড় করে দেখুন' },
      el('img', { src: url(s), alt: 'কাস্টমারের মেসেজ ' + (i + 1), loading: 'lazy' }))) ) : null);
}

/* ---------- offer countdown ---------- */
function offerTimer(ends) {
  if (!L.countdown(ends)) return null;
  const box = el('div', { class: 'lp-timer', role: 'timer' });
  const draw = () => {
    const c = L.countdown(ends);
    if (!c || c.done) { box.remove(); return false; }
    const cell = (n, label) => el('span', { class: 'lp-cell' }, el('strong', {}, bn(String(n).padStart(2, '0'))), el('small', {}, label));
    box.replaceChildren(el('span', { class: 'lp-timer-title' }, 'অফার শেষ হতে বাকি'), cell(c.days, 'দিন'), cell(c.hours, 'ঘণ্টা'), cell(c.minutes, 'মিনিট'), cell(c.seconds, 'সেকেন্ড'));
    return true;
  };
  draw();
  const timer = setInterval(() => { if (!draw()) clearInterval(timer); }, 1000);
  return box;
}

/* ---------- the page ---------- */
function show(lp, info) {
  const p = lp.product, price = Number(p.price), old = Number(p.old_price);
  const hasOffer = old > price, percent = S.discountPercent(old, price);
  const canBuy = p.in_stock && C.canOrder(info);
  let size = null, qty = 1, current = 0, requestId = null, started = false, typed = {};
  const wa = S.waLink(info.whatsapp, S.orderText({ name: p.name, price, link: location.href })), tel = S.telLink(info.phone);

  document.title = lp.headline + ' - ' + (info.name || '');
  startPixel(); startTikTok(lp.tiktok_pixel);

  /* order card */
  const sizeBox = el('div', { class: 's-chips' }), qtyBox = el('div', { class: 's-qty' }), summary = el('div', { class: 's-box' });
  const errors = el('div', {}), button = el('button', { class: 's-btn s-primary lp-submit', type: 'submit' }, 'অর্ডার কনফার্ম করুন');
  const district = el('select', { class: 's-input', id: 'lp_district' }, el('option', { value: '' }, 'জেলা বেছে নিন'),
    [...C.DISTRICTS].sort((a, b) => a === 'ঢাকা' ? -1 : b === 'ঢাকা' ? 1 : a.localeCompare(b, 'bn')).map(d => el('option', { value: d }, d)));
  const field = (key, label, attrs = {}, tag = 'input') => {
    const input = el(tag, { class: 's-input', id: 'lp_' + key, ...attrs });
    input.addEventListener('input', () => { typed[key] = input.value; });
    return el('div', { class: 's-field' }, el('label', { for: 'lp_' + key }, label), input);
  };
  const cartLine = () => [{ price, qty }];
  const drawSizes = () => sizeBox.replaceChildren(...p.sizes.map(x => el('button', { class: 's-chip', type: 'button', 'aria-pressed': String(x === size),
    onclick: () => { size = x; requestId = null; drawSizes(); } }, x)));
  const drawQty = () => qtyBox.replaceChildren(
    el('button', { type: 'button', 'aria-label': 'কমান', disabled: qty <= 1, onclick: () => { qty--; requestId = null; drawQty(); drawSummary(); } }, '−'),
    el('span', {}, qty + ' পিস'),
    el('button', { type: 'button', 'aria-label': 'বাড়ান', disabled: qty >= C.MAX_QTY, onclick: () => { qty++; requestId = null; drawQty(); drawSummary(); } }, '+'));
  const drawSummary = () => {
    const charge = C.chargeFor(info, district.value);
    summary.replaceChildren(row(p.name + (size ? ' (' + size + ')' : '') + ' × ' + qty, S.money(price * qty)),
      row('ডেলিভারি চার্জ', charge === null ? 'জেলা বেছে নিন' : S.money(charge)),
      row('মোট', charge === null ? '—' : S.money(C.total(cartLine(), charge)), 's-total'),
      el('p', {}, 'পেমেন্ট: ক্যাশ অন ডেলিভারি (পণ্য হাতে পেয়ে টাকা দিন)'));
  };
  district.addEventListener('change', () => { typed.district = district.value; requestId = null; drawSummary(); });

  const form = el('form', { class: 's-form', novalidate: true, id: 'lp-order' },
    p.sizes.length ? el('div', { class: 's-field' }, el('label', {}, 'সাইজ বেছে নিন'), sizeBox) : null,
    el('div', { class: 's-field' }, el('label', {}, 'কয় পিস'), qtyBox),
    field('name', 'আপনার নাম', { autocomplete: 'name', maxlength: 80 }),
    field('mobile', 'মোবাইল নম্বর', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', maxlength: 20, placeholder: '01XXXXXXXXX' }),
    el('div', { class: 's-field' }, el('label', { for: 'lp_district' }, 'জেলা'), district),
    field('address', 'পুরো ঠিকানা (বাসা, রাস্তা, এলাকা, থানা)', { rows: 3, maxlength: 300, autocomplete: 'street-address' }, 'textarea'),
    field('note', 'কিছু বলার থাকলে (না লিখলেও চলবে)', { rows: 2, maxlength: 300 }, 'textarea'),
    summary, errors, button);
  form.addEventListener('focusin', () => {            // the customer started filling the form
    if (started) return; started = true;
    track('InitiateCheckout', cartData([{ id: p.id, qty }], price * qty)); tt('InitiateCheckout', { value: price * qty, currency: 'BDT' });
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (button.disabled) return;
    const show = list => { errors.replaceChildren(message(list)); errors.scrollIntoView({ block: 'nearest' }); };
    if (p.sizes.length && !size) { show(['সাইজ বেছে নিন।']); return; }
    const res = C.checkForm({ ...typed, district: district.value });
    if (!res.ok) { show(res.errors); return; }
    const charge = C.chargeFor(info, res.data.district);
    requestId = requestId || uuid();
    button.disabled = true; button.textContent = 'পাঠানো হচ্ছে...';
    const r = await call('place_landing_order', { p: L.orderPayload({ slug: lp.slug, requestId, form: res.data, product: p, size, qty,
      expectedTotal: C.total(cartLine(), charge), photo: lp.photos[current] }) });
    button.disabled = false; button.textContent = 'অর্ডার কনফার্ম করুন';
    if (r.ok && r.data && r.data.order_no) {
      track('Purchase', cartData([{ id: p.id, qty }], r.data.total), { eventID: 'ON-' + r.data.order_no });
      tt('CompletePayment', { value: Number(r.data.total), currency: 'BDT', content_id: p.id });
      rememberOrder(r.data.order_no, res.data.mobile);
      done(r.data, res.data.mobile); return;
    }
    if (r.networkError) { show(['ইন্টারনেট সমস্যা হয়েছে। আবার বোতামটি চাপুন; একই অর্ডার দুইবার হবে না।']); return; }
    show([r.data && r.data.code === 'P0001' ? r.error : 'অর্ডার পাঠানো যায়নি। একটু পরে চেষ্টা করুন বা দোকানে ফোন করুন।']);
  });

  function done(order, mobile) {
    orderCard.replaceChildren(el('div', { class: 's-note s-done' }, el('span', { class: 's-tick', 'aria-hidden': 'true' }, '✓'),
      el('h2', { class: 's-title' }, 'আপনার অর্ডার পাওয়া গেছে'), el('p', {}, 'অর্ডার নম্বর'), el('p', { class: 's-orderno' }, 'ON-' + order.order_no),
      el('p', {}, 'মোট: ' + S.money(order.total) + ' (ক্যাশ অন ডেলিভারি)'),
      el('p', {}, 'কনফার্ম করতে আমরা ' + mobile + ' নম্বরে যোগাযোগ করব। অর্ডার নম্বরটি লিখে রাখুন।'),
      el('div', { class: 's-order' }, el('a', { class: 's-btn s-primary', href: '/#/track' }, 'অর্ডার ট্র্যাক করুন'), el('a', { class: 's-btn', href: '/' }, 'আরও পণ্য দেখুন'))));
    cta.remove(); orderCard.scrollIntoView({ block: 'start' });
  }

  const contacts = [wa ? el('a', { class: 's-btn s-wa', href: wa, target: '_blank', rel: 'noopener' }, 'WhatsApp-এ অর্ডার করুন') : null,
    tel ? el('a', { class: 's-btn', href: tel }, 'ফোনে অর্ডার করুন') : null].filter(Boolean);
  const orderCard = el('section', { class: 'lp-order', id: 'order' }, el('h2', { class: 's-title' }, 'অর্ডার করতে ফর্মটি পূরণ করুন'),
    !p.in_stock ? el('p', { class: 's-out' }, 'এই পণ্যের স্টক এখন শেষ।')
      : canBuy ? form
      : el('p', {}, 'অনলাইন অর্ডার এখনো চালু হয়নি। নিচের বোতামে যোগাযোগ করুন।'),
    !canBuy ? el('div', { class: 's-order' }, contacts) : null);

  /* sticky button: shown until the order card is on screen */
  const cta = canBuy ? el('div', { class: 'lp-cta' }, el('div', {}, el('strong', {}, S.money(price)), hasOffer ? el('del', { class: 's-was' }, S.money(old)) : null),
    el('a', { class: 's-btn s-primary', href: '#order', onclick: e => { e.preventDefault(); orderCard.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, lp.button_text || L.DEFAULT_BUTTON)) : null;
  if (cta && 'IntersectionObserver' in window) new IntersectionObserver(entries => cta.classList.toggle('is-hidden', entries[0].isIntersecting)).observe(orderCard);

  const preview = [!lp.active ? 'Preview: এই পেজটি এখনো চালু করা হয়নি। শুধু আপনি (সাইন-ইন অবস্থায়) দেখতে পাচ্ছেন।' : null,
    info.visible && !info.open ? 'Preview: দোকান এখন বন্ধ আছে, তাই এই পেজ থেকে অর্ডার নেওয়া যাবে না।' : null].filter(Boolean);
  const timer = offerTimer(p.ends);
  root.replaceChildren(...[...preview.map(t => el('p', { class: 's-preview' }, t)),
    el('header', { class: 'lp-brand' }, info.logo ? el('img', { src: url(info.logo), alt: '' }) : null, el('a', { href: '/' }, info.name || 'Shop')),
    el('main', { class: 'lp-main' },
      gallery(lp.photos, p.name, i => { current = i; }),
      el('section', { class: 'lp-head' }, el('h1', {}, lp.headline), lp.subheadline ? el('p', { class: 'lp-sub' }, lp.subheadline) : null,
        el('p', { class: 'lp-price' }, el('strong', {}, S.money(price)), hasOffer ? el('del', { class: 's-was' }, S.money(old)) : null,
          hasOffer ? el('span', { class: 's-off' }, percent ? bn(percent) + '% ছাড়' : 'অফার') : null),
        el('p', { class: p.in_stock ? 's-in' : 's-out' }, p.in_stock ? 'স্টকে আছে' : 'স্টক শেষ'), timer),
      lp.benefits.length ? el('ul', { class: 'lp-benefits' }, lp.benefits.map(b => el('li', {}, b))) : null,
      videoBox(lp),
      reviewBox(lp.reviews, lp.review_photos),
      orderCard,
      p.description ? el('section', { class: 'lp-text' }, el('h2', {}, 'পণ্যের বিবরণ'), el('p', { class: 's-pre' }, p.description)) : null,
      C.canOrder(info) ? el('ul', { class: 's-perks' }, el('li', {}, el('strong', {}, 'ক্যাশ অন ডেলিভারি'), 'পণ্য হাতে পেয়ে টাকা দিন'),
        el('li', {}, el('strong', {}, 'ডেলিভারি চার্জ'), 'ঢাকা ' + S.money(info.delivery_inside) + ', বাইরে ' + S.money(info.delivery_outside))) : null,
      el('details', {}, el('summary', {}, 'ফেরত নীতি'), el('p', { class: 's-pre' }, info.return_policy || S.DEFAULT_RETURN_POLICY)),
      canBuy ? el('div', { class: 's-order lp-contact' }, contacts) : null),
    el('footer', { class: 'lp-foot' }, el('strong', {}, info.name || ''), info.address ? el('p', {}, info.address) : null,
      el('a', { href: '/' }, 'আমাদের সব পণ্য দেখুন')),
    cta].filter(Boolean));
  drawSizes(); drawQty(); drawSummary();

  track('PageView');
  track('ViewContent', { content_type: 'product', content_ids: [p.id], content_name: p.name, value: price, currency: 'BDT' });
  tt('ViewContent', { content_id: p.id, content_name: p.name, value: price, currency: 'BDT' });
}

export async function startLanding() {
  const slug = L.slugFromLocation(location.search, location.pathname);
  root.replaceChildren(note('লোড হচ্ছে...'));
  if (!getConfig()) { root.replaceChildren(note('এই পেজটি এখন খোলা যাচ্ছে না।')); return; }
  if (!slug) { root.replaceChildren(note('এই অফারটি পাওয়া যায়নি।'), el('a', { class: 's-btn', href: '/' }, 'সব পণ্য দেখুন')); return; }
  const [lr, ir] = await Promise.all([call('shop_landing', { p_slug: slug }), call('shop_info')]);
  if (!lr.ok || !ir.ok || !ir.data) { root.replaceChildren(note('পেজ খোলা যাচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।', startLanding)); return; }
  if (!lr.data) { root.replaceChildren(note('এই অফারটি এখন চালু নেই।'), el('a', { class: 's-btn', href: '/' }, 'সব পণ্য দেখুন')); return; }
  show(lr.data, ir.data);
}
