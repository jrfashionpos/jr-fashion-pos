/*
FILE: public/js/shop/track.js
PURPOSE: "Track order" page of the customer shop. Reads only through track_order() (019_order_tracking.sql).
         The last order number and mobile are remembered in this browser only.
*/
import { el } from '../core/ui.js';
import { money, telLink, waLink } from './shop-logic.js';
import * as T from './track-logic.js';

const KEY = 'jrshop.lastorder.v1';
let memory = {};
export function rememberOrder(order, mobile) {
  memory = { order: 'ON-' + order, mobile };
  try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* kept in memory */ }
}
function lastOrder() {
  try { return JSON.parse(localStorage.getItem(KEY)) || memory; } catch { return memory; }
}
const when = iso => iso ? new Date(iso).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : null;

function result(o, { url, info }) {
  const wa = waLink(info.whatsapp, 'আমার অর্ডার ON-' + o.order_no + ' সম্পর্কে জানতে চাই।'), tel = telLink(info.phone);
  const copied = el('span', { role: 'status' });
  const courier = o.delivery_method === 'courier' && (o.courier_name || o.tracking_number) ? el('div', { class: 's-box s-courier' },
    o.courier_name ? el('p', {}, 'কুরিয়ার: ', el('strong', {}, o.courier_name)) : null,
    o.tracking_number ? el('p', {}, 'ট্র্যাকিং নম্বর: ', el('strong', {}, o.tracking_number)) : null,
    o.tracking_number ? el('button', { class: 's-btn', type: 'button', onclick: async () => {
      try { await navigator.clipboard.writeText(o.tracking_number); copied.textContent = 'কপি হয়েছে'; }
      catch { copied.textContent = 'কপি করা যায়নি। নম্বরটি চেপে ধরে কপি করুন।'; }
    } }, 'ট্র্যাকিং নম্বর কপি করুন') : null, copied) : null;
  const row = (a, b, cls) => el('p', { class: 's-row' + (cls ? ' ' + cls : '') }, el('span', {}, a), el('strong', {}, b));
  return el('section', { class: 's-result' },
    el('div', { class: 's-status' + (['cancelled', 'returned'].includes(o.status) ? ' s-status-stop' : '') },
      el('p', {}, 'অর্ডার ON-' + o.order_no), el('h2', {}, T.statusLabel(o.status, o.delivery_method))),
    el('ol', { class: 's-steps' }, T.timeline(o).map(x => el('li', { class: 's-step is-' + x.state, 'aria-current': x.state === 'now' ? 'step' : false },
      el('span', {}, x.label), x.at ? el('small', {}, when(x.at)) : null))),
    courier,
    el('div', { class: 's-box' }, (o.items || []).map(i => el('div', { class: 's-item' }, el('img', { src: url(i.photo), alt: '', loading: 'lazy' }),
      el('span', {}, i.name + (i.size ? ' (' + i.size + ')' : '') + ' × ' + i.qty), el('strong', {}, money(i.line_total)))),
      row('ডেলিভারি চার্জ', money(o.delivery_charge)), row('মোট', money(o.total), 's-total')),
    wa || tel ? el('div', { class: 's-order' }, wa ? el('a', { class: 's-btn', href: wa, target: '_blank', rel: 'noopener' }, 'WhatsApp-এ জিজ্ঞেস করুন') : null,
      tel ? el('a', { class: 's-btn', href: tel }, 'দোকানে ফোন করুন') : null) : null);
}

export function showTrack(ctx) {
  const { view, call, isCurrent } = ctx, saved = lastOrder(), out = el('div', { 'aria-live': 'polite' });
  const input = (id, label, attrs, value) => {
    const i = el('input', { class: 's-input', id, ...attrs }); i.value = value || '';
    return [i, el('div', { class: 's-field' }, el('label', { for: id }, label), i)];
  };
  const [order, orderField] = input('t_order', 'অর্ডার নম্বর', { maxlength: 15, placeholder: 'ON-1001', autocomplete: 'off' }, saved.order);
  const [mobile, mobileField] = input('t_mobile', 'মোবাইল নম্বর', { type: 'tel', inputmode: 'tel', maxlength: 20, placeholder: '01XXXXXXXXX', autocomplete: 'tel' }, saved.mobile);
  const button = el('button', { class: 's-btn s-primary', type: 'submit' }, 'অর্ডার ট্র্যাক করুন');
  const say = list => out.replaceChildren(el('div', { class: 's-alert', role: 'alert' }, list.map(t => el('p', {}, t))));
  async function search() {
    if (button.disabled) return;
    const f = T.checkTrack({ order: order.value, mobile: mobile.value });
    if (!f.ok) { say(f.errors); return; }
    button.disabled = true; out.replaceChildren(el('p', { class: 's-note' }, 'খোঁজা হচ্ছে...'));
    const r = await call('track_order', { p_order_no: f.orderNo, p_mobile: f.mobile });
    button.disabled = false;
    if (!isCurrent()) return;
    if (!r.ok) { say(['এখন অর্ডারের অবস্থা দেখা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।']); return; }
    if (!r.data) { say(['এই নম্বরে কোনো অর্ডার পাওয়া যায়নি। অর্ডার নম্বর ও মোবাইল নম্বর মিলিয়ে দেখুন।']); return; }
    rememberOrder(f.orderNo, f.mobile);
    out.replaceChildren(result(r.data, ctx));
  }
  view.replaceChildren(el('div', { class: 's-track' }, el('h1', { class: 's-title' }, 'অর্ডার ট্র্যাক করুন'),
    el('p', {}, 'অর্ডার নম্বর আর যে মোবাইল নম্বর দিয়ে অর্ডার করেছেন, সেটি লিখুন।'),
    el('form', { class: 's-form s-box', novalidate: true, onsubmit: e => { e.preventDefault(); search(); } }, orderField, mobileField, button), out));
  window.scrollTo(0, 0);
  if (saved.order && saved.mobile) search();
}
