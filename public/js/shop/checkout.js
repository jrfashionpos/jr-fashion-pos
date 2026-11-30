/*
FILE: public/js/shop/checkout.js
PURPOSE: Cart page, order form (cash on delivery) and "order received" page of the customer shop.
         The cart stays in this browser; the order is saved by place_order() (015_online_orders.sql).
*/
import { el } from '../core/ui.js';
import * as C from './cart-logic.js';
import { money, telLink } from './shop-logic.js';
import { rememberOrder } from './track.js';
import { track, cartData } from './pixel.js';

const KEY = 'jrshop.cart.v1';
let memory = null;       // used when the browser refuses storage
let requestId = null;    // one id per cart content: a repeated tap cannot make two orders
let typed = {};          // what the customer already typed in the form
let done = null;         // the last order placed on this visit

export function getCart() {
  if (memory) return memory;
  try { return C.cleanCart(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; }
}
export function saveCart(cart) {
  requestId = null;
  try { localStorage.setItem(KEY, JSON.stringify(cart)); memory = null; } catch { memory = cart; }
  document.querySelectorAll('[data-cart-count]').forEach(n => { n.textContent = String(C.count(cart)); });
}
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
}

/** Update the cart with current price / availability. -> notes[] or null when the server cannot be reached */
async function refresh(call) {
  const ids = [...new Set(getCart().map(x => x.id))];
  const results = await Promise.all(ids.map(id => call('shop_product', { p_id: id })));
  if (results.some(r => !r.ok)) return null;
  const res = C.refreshCart(getCart(), new Map(ids.map((id, i) => [id, results[i].data])));
  if (JSON.stringify(res.cart) !== JSON.stringify(getCart())) saveCart(res.cart);
  return res.notes;
}

const row = (label, value, cls) => el('p', { class: 's-row' + (cls ? ' ' + cls : '') }, el('span', {}, label), el('strong', {}, value));
const message = list => list.length ? el('div', { class: 's-alert', role: 'alert' }, list.map(t => el('p', {}, t))) : null;
const emptyCart = () => el('div', { class: 's-note' }, el('p', {}, 'আপনার কার্ট খালি।'), el('a', { class: 's-btn', href: '#/' }, 'পণ্য দেখুন'));
const loadFail = retry => el('div', { class: 's-note' }, el('p', {}, 'লোড করা যায়নি। ইন্টারনেট দেখে নিন।'), el('button', { class: 's-btn', type: 'button', onclick: retry }, 'আবার চেষ্টা করুন'));

export async function showCart({ view, call, url, isCurrent }) {
  view.replaceChildren(el('div', { class: 's-note' }, 'লোড হচ্ছে...'));
  const notes = await refresh(call);
  if (!isCurrent()) return;
  function draw() {
    const cart = getCart();
    const change = next => { saveCart(next); draw(); };
    view.replaceChildren(...[el('h1', { class: 's-title' }, 'আপনার কার্ট'), message(notes || ['ইন্টারনেট সমস্যায় দাম যাচাই করা যায়নি।']),
      ...(cart.length ? [...cart.map((x, i) => el('div', { class: 's-line' },
        el('img', { src: url(x.photo), alt: x.name }),
        el('div', { class: 's-line-main' }, el('a', { href: '#/p/' + x.id }, x.name), x.size ? el('span', {}, 'সাইজ: ' + x.size) : null,
          el('span', { class: 's-price' }, money(x.price)),
          el('div', { class: 's-qty' },
            el('button', { type: 'button', 'aria-label': 'কমান', disabled: x.qty <= 1, onclick: () => change(C.setQty(cart, i, x.qty - 1)) }, '−'),
            el('span', {}, x.qty + ' পিস'),
            el('button', { type: 'button', 'aria-label': 'বাড়ান', disabled: x.qty >= C.MAX_QTY, onclick: () => change(C.setQty(cart, i, x.qty + 1)) }, '+'),
            el('button', { type: 'button', class: 's-remove', onclick: () => change(C.removeLine(cart, i)) }, 'বাদ দিন'))))),
        row('পণ্যের দাম', money(C.subtotal(cart)), 's-total'), el('p', {}, 'ডেলিভারি চার্জ পরের পেজে জেলা অনুযায়ী যোগ হবে।'),
        el('a', { class: 's-btn s-primary', href: '#/checkout' }, 'অর্ডার করতে এগিয়ে যান')] : [emptyCart()])].filter(Boolean));
  }
  draw();
}

let started = null;      // cart already reported as InitiateCheckout
export async function showCheckout({ view, call, info, isCurrent, reloadInfo }) {
  view.replaceChildren(el('div', { class: 's-note' }, 'লোড হচ্ছে...'));
  await reloadInfo();                         // fresh delivery charge
  const notes = await refresh(call);
  if (!isCurrent()) return;
  const again = () => showCheckout({ view, call, info, isCurrent, reloadInfo });
  if (notes === null) { view.replaceChildren(loadFail(again)); return; }
  if (!getCart().length) { view.replaceChildren(...[message(notes), emptyCart()].filter(Boolean)); return; }
  if (!C.canOrder(info)) { view.replaceChildren(el('div', { class: 's-note' }, el('p', {}, 'অনলাইন অর্ডার এখনো চালু হয়নি। দোকানে ফোন করুন।'), telLink(info.phone) ? el('a', { class: 's-btn', href: telLink(info.phone) }, info.phone) : null)); return; }

  const summary = el('div', { class: 's-box' }), errors = el('div', {}, message(notes));
  const field = (key, label, attrs = {}, tag = 'input') => {
    const input = el(tag, { class: 's-input', id: 'o_' + key, ...attrs });
    input.value = typed[key] || '';
    input.addEventListener('input', () => { typed[key] = input.value; });
    return el('div', { class: 's-field' }, el('label', { for: 'o_' + key }, label), input);
  };
  const district = el('select', { class: 's-input', id: 'o_district' }, el('option', { value: '' }, 'জেলা বেছে নিন'),
    [...C.DISTRICTS].sort((a, b) => a === 'ঢাকা' ? -1 : b === 'ঢাকা' ? 1 : a.localeCompare(b, 'bn')).map(d => el('option', { value: d }, d)));
  district.value = typed.district || '';
  const drawSummary = () => {
    const cart = getCart(), charge = C.chargeFor(info, district.value);
    summary.replaceChildren(...cart.map(x => row(x.name + (x.size ? ' (' + x.size + ')' : '') + ' × ' + x.qty, money(x.price * x.qty))),
      row('ডেলিভারি চার্জ', charge === null ? 'জেলা বেছে নিন' : money(charge)),
      row('মোট', charge === null ? '—' : money(C.total(cart, charge)), 's-total'),
      el('p', {}, 'পেমেন্ট: ক্যাশ অন ডেলিভারি (পণ্য হাতে পেয়ে টাকা দিন)'));
  };
  district.addEventListener('change', () => { typed.district = district.value; drawSummary(); });

  const button = el('button', { class: 's-btn s-primary', type: 'submit' }, 'অর্ডার কনফার্ম করুন');
  const form = el('form', { class: 's-form', novalidate: true },
    field('name', 'আপনার নাম', { autocomplete: 'name', maxlength: 80 }),
    field('mobile', 'মোবাইল নম্বর', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', maxlength: 20, placeholder: '01XXXXXXXXX' }),
    el('div', { class: 's-field' }, el('label', { for: 'o_district' }, 'জেলা'), district),
    field('address', 'পুরো ঠিকানা (বাসা, রাস্তা, এলাকা, থানা)', { rows: 3, maxlength: 300, autocomplete: 'street-address' }, 'textarea'),
    field('note', 'কিছু বলার থাকলে (না লিখলেও চলবে)', { rows: 2, maxlength: 300 }, 'textarea'),
    summary, errors, button);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (button.disabled) return;
    const res = C.checkForm({ ...typed, district: district.value });
    const show = list => { errors.replaceChildren(message(list)); errors.scrollIntoView({ block: 'nearest' }); };
    if (!res.ok) { show(res.errors); return; }
    const cart = getCart();
    if (!cart.length) { again(); return; }
    requestId = requestId || uuid();
    button.disabled = true; button.textContent = 'পাঠানো হচ্ছে...';
    const r = await call('place_order', { p: { request_id: requestId, ...res.data,
      expected_total: C.total(cart, C.chargeFor(info, res.data.district)),
      items: cart.map(x => ({ product_id: x.id, size: x.size, photo: x.photo, qty: x.qty })) } });
    button.disabled = false; button.textContent = 'অর্ডার কনফার্ম করুন';
    if (r.ok && r.data && r.data.order_no) {
      track('Purchase', cartData(cart, r.data.total), { eventID: 'ON-' + r.data.order_no });
      done = { ...r.data, mobile: res.data.mobile }; saveCart([]); typed = {}; started = null;
      rememberOrder(r.data.order_no, res.data.mobile);
      if (isCurrent()) location.hash = '#/done';
      return;
    }
    if (!isCurrent()) return;
    if (r.networkError) { show(['ইন্টারনেট সমস্যা হয়েছে। আবার বোতামটি চাপুন; একই অর্ডার দুইবার হবে না।']); return; }
    const own = r.data && r.data.code === 'P0001';       // a message written by place_order()
    await reloadInfo();
    const more = await refresh(call);
    if (!isCurrent()) return;
    drawSummary();
    show([own ? r.error : 'অর্ডার পাঠানো যায়নি। একটু পরে চেষ্টা করুন বা দোকানে ফোন করুন।', ...(more || [])]);
  });
  view.replaceChildren(el('a', { class: 's-back', href: '#/cart' }, '← কার্ট'), el('h1', { class: 's-title' }, 'অর্ডার করুন'), form);
  drawSummary();
  window.scrollTo(0, 0);
  const key = JSON.stringify(getCart());
  if (key !== started) { started = key; track('InitiateCheckout', cartData(getCart(), C.subtotal(getCart()))); }
}

export function showDone({ view, info }) {
  if (!done) { location.hash = '#/'; return; }
  view.replaceChildren(el('div', { class: 's-note s-done' }, el('span', { class: 's-tick', 'aria-hidden': 'true' }, '✓'),
    el('h1', { class: 's-title' }, 'আপনার অর্ডার পাওয়া গেছে'),
    el('p', {}, 'অর্ডার নম্বর'), el('p', { class: 's-orderno' }, 'ON-' + done.order_no),
    el('p', {}, 'মোট: ' + money(done.total) + ' (ক্যাশ অন ডেলিভারি)'),
    el('p', {}, 'কনফার্ম করতে আমরা ' + done.mobile + ' নম্বরে যোগাযোগ করব। অর্ডার নম্বরটি লিখে রাখুন।'),
    telLink(info.phone) ? el('p', {}, 'দোকানের ফোন: ', el('a', { href: telLink(info.phone) }, info.phone)) : null,
    el('div', { class: 's-order' }, el('a', { class: 's-btn s-primary', href: '#/track' }, 'অর্ডার ট্র্যাক করুন'),
      el('a', { class: 's-btn', href: '#/' }, 'আরও পণ্য দেখুন'))));
  window.scrollTo(0, 0);
}
