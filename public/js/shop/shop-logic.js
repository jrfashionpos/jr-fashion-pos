/*
FILE: public/js/shop/shop-logic.js
PURPOSE: Pure rules of the customer shop (and its settings): who sees the POS, page address, phone and
         WhatsApp links, order message, settings validation. Unit-tested.
*/
export const DEFAULT_RETURN_POLICY = 'পণ্য ফেরত বা বদলাতে হলে রশিদ (invoice) সাথে আনতে হবে, পণ্য অক্ষত থাকতে হবে এবং কেনার ১ সপ্তাহের মধ্যে আনতে হবে।';

/** true = this visit is the shop owner's Android app, which must open the POS (not the shop). */
export function opensPos({ search = '', capacitor, androidBridge, userAgent = '', signedIn = false } = {}) {
  if (new URLSearchParams(search).has('shop')) return false;      // "View shop" button
  if (capacitor || androidBridge) return true;
  return signedIn && /; wv\)/.test(userAgent);                   // backup check; Facebook's browser has no sign-in
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeDecode = s => { try { return decodeURIComponent(s); } catch { return ''; } };
/** '#/p/<id>' | '#/c/<category>' | '#/s/<words>' | '#/cart' | '#/checkout' | '#/done' | '#/track' | anything else = home */
export function parseRoute(hash) {
  const [, kind, ...rest] = String(hash || '').split('/');
  const value = safeDecode(rest.join('/'));
  if (['cart', 'checkout', 'done', 'track'].includes(kind) && !rest.length) return { page: kind };
  if (kind === 'p' && UUID.test(value)) return { page: 'product', id: value };
  if (kind === 'c' && value) return { page: 'home', category: value };
  if (kind === 's' && value.trim()) return { page: 'home', search: value.slice(0, 60) };
  return { page: 'home' };
}

const digits = v => String(v || '').replace(/[^0-9+]/g, '');
export const telLink = v => digits(v).length >= 6 ? 'tel:' + digits(v) : null;
/** Bangladeshi 01XXXXXXXXX -> 8801XXXXXXXXX */
export function waLink(number, text) {
  let n = digits(number).replace(/\+/g, '');
  if (/^01\d{9}$/.test(n)) n = '88' + n;
  if (n.length < 8) return null;
  return 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '');
}
export const safeLink = v => /^https:\/\/[^\s]+$/i.test(String(v || '')) ? String(v) : null;

export const money = v => '৳ ' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function orderText({ name, price, size, photoNo, link }) {
  return ['আমি এই পণ্যটি অর্ডার করতে চাই:', name, 'দাম: ' + money(price), size ? 'সাইজ: ' + size : null,
    photoNo ? 'ছবি নম্বর: ' + photoNo : null, link].filter(Boolean).join('\n');
}

const PHONE = /^\+?[0-9 -]{6,20}$/;
/** Shop Settings form -> {ok, row} or {ok:false, errors} (same rules as the database) */
export function settingsRow(f) {
  const text = k => String(f[k] || '').trim() || null;
  const row = { id: 1, is_open: !!f.is_open, shop_name: text('shop_name'), logo: f.logo || null, banner: f.banner || null,
    phone: text('phone'), whatsapp: text('whatsapp'), address: text('address'), facebook: text('facebook'), return_policy: text('return_policy') };
  row.banner_product = f.banner_product || null;
  row.home_sections = homeLayout(f.home_sections);
  Object.assign(row, { offer_title: text('offer_title'), offer_text: text('offer_text'), offer_photo: f.offer_photo || null, offer_ends: f.offer_ends || null });
  const errors = [];
  if (row.offer_title && row.offer_title.length > 60) errors.push('Offer title: use at most 60 characters.');
  if (row.offer_text && row.offer_text.length > 200) errors.push('Offer text: use at most 200 characters.');
  for (const [k, label] of [['delivery_inside', 'Delivery charge (Dhaka district)'], ['delivery_outside', 'Delivery charge (outside Dhaka)']]) {
    const v = String(f[k] ?? '').trim();
    row[k] = v === '' ? null : Number(v);
    if (row[k] !== null && !(/^\d{1,5}(\.\d{1,2})?$/.test(v) && row[k] <= 10000)) errors.push(label + ': enter an amount from 0 to 10000.');
  }
  if (row.shop_name && row.shop_name.length > 60) errors.push('Shop name: use at most 60 characters.');
  if (row.phone && !PHONE.test(row.phone)) errors.push('Phone: use numbers only (one number), for example 01712345678.');
  if (row.whatsapp && !PHONE.test(row.whatsapp)) errors.push('WhatsApp: use numbers only, for example 01712345678.');
  if (row.address && row.address.length > 300) errors.push('Address: use at most 300 characters.');
  if (row.facebook && !(safeLink(row.facebook) && row.facebook.length <= 200)) errors.push('Facebook link must start with https://');
  if (row.return_policy && row.return_policy.length > 1500) errors.push('Return policy: use at most 1500 characters.');
  return errors.length ? { ok: false, errors } : { ok: true, row };
}

/** whole percent saved, rounded down so it is never overstated; 0 = no offer */
export function discountPercent(oldPrice, price) {
  const a = Number(oldPrice), b = Number(price);
  return a > 0 && b >= 0 && b < a ? Math.floor((a - b) * 100 / a + 1e-9) : 0;
}

/** shop home sections in their default order ("all products" is always last and always shown) */
export const HOME_SECTIONS = ['slider', 'banner', 'offers', 'categories', 'perks', 'new', 'best', 'popular', 'videos'];
/** saved [{key,on}] -> every section exactly once: saved order first, missing ones added switched on */
export function homeLayout(saved) {
  const out = [];
  for (const x of Array.isArray(saved) ? saved : []) {
    if (x && HOME_SECTIONS.includes(x.key) && !out.some(o => o.key === x.key)) out.push({ key: x.key, on: x.on !== false });
  }
  for (const key of HOME_SECTIONS) if (!out.some(o => o.key === key)) out.push({ key, on: true });
  return out;
}
