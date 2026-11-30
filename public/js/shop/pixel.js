/*
FILE: public/js/shop/pixel.js
PURPOSE: Meta (Facebook) Pixel of the customer online shop only; the POS / admin pages never load it.
         Customer name, mobile and address are never sent. If the pixel is blocked, the shop works as before.
*/
export const PIXEL_ID = '1473976929545429';

export function startPixel() {
  if (window.fbq) return;
  const fbq = window.fbq = function () { fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments); };
  window._fbq = window._fbq || fbq;
  fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
  fbq.disablePushState = true;                       // shop.js sends one PageView per page itself
  fbq('set', 'autoConfig', false, PIXEL_ID);         // no automatic collection of button / page details
  fbq('init', PIXEL_ID);
  const s = document.createElement('script');
  s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.append(s);
  document.addEventListener('click', e => {          // phone / WhatsApp taps
    if (e.target.closest?.('a[href^="tel:"], a[href^="https://wa.me/"]')) track('Contact');
  });
}

export function track(event, data = {}, options) {
  try { window.fbq?.('track', event, data, options); } catch { /* tracking must never stop an order */ }
}

/** cart lines -> event details */
export const cartData = (lines, value) => ({
  content_type: 'product', content_ids: [...new Set(lines.map(x => x.id))],
  num_items: lines.reduce((n, x) => n + x.qty, 0), value: Number(value), currency: 'BDT' });
