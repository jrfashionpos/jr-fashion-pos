/*
FILE: public/js/shop/cart-logic.js
PURPOSE: Pure rules of the cart and the order form. The database (place_order) checks everything again. Unit-tested.
*/
export const MAX_QTY = 10;
export const MAX_LINES = 20;
export const DISTRICTS = ['ঢাকা', 'ফরিদপুর', 'গাজীপুর', 'গোপালগঞ্জ', 'কিশোরগঞ্জ', 'মাদারীপুর', 'মানিকগঞ্জ', 'মুন্সিগঞ্জ', 'নারায়ণগঞ্জ', 'নরসিংদী', 'রাজবাড়ী', 'শরীয়তপুর', 'টাঙ্গাইল', 'বান্দরবান', 'ব্রাহ্মণবাড়িয়া', 'চাঁদপুর', 'চট্টগ্রাম', 'কুমিল্লা', 'কক্সবাজার', 'ফেনী', 'খাগড়াছড়ি', 'লক্ষ্মীপুর', 'নোয়াখালী', 'রাঙ্গামাটি', 'বগুড়া', 'জয়পুরহাট', 'নওগাঁ', 'নাটোর', 'চাঁপাইনবাবগঞ্জ', 'পাবনা', 'রাজশাহী', 'সিরাজগঞ্জ', 'বাগেরহাট', 'চুয়াডাঙ্গা', 'যশোর', 'ঝিনাইদহ', 'খুলনা', 'কুষ্টিয়া', 'মাগুরা', 'মেহেরপুর', 'নড়াইল', 'সাতক্ষীরা', 'বরগুনা', 'বরিশাল', 'ভোলা', 'ঝালকাঠি', 'পটুয়াখালী', 'পিরোজপুর', 'হবিগঞ্জ', 'মৌলভীবাজার', 'সুনামগঞ্জ', 'সিলেট', 'দিনাজপুর', 'গাইবান্ধা', 'কুড়িগ্রাম', 'লালমনিরহাট', 'নীলফামারী', 'পঞ্চগড়', 'রংপুর', 'ঠাকুরগাঁও', 'জামালপুর', 'ময়মনসিংহ', 'নেত্রকোণা', 'শেরপুর'];

const same = (a, b) => a.id === b.id && a.size === b.size && a.photo === b.photo;
const clamp = n => Math.min(MAX_QTY, Math.max(1, Math.floor(Number(n)) || 1));

/** keep only well-formed saved lines (the browser's storage can hold anything) */
export function cleanCart(list) {
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.id === 'string' && typeof x.photo === 'string' && Number.isFinite(x.price))
    .slice(0, MAX_LINES).map(x => ({ id: x.id, name: String(x.name || ''), price: x.price, photo: x.photo, size: x.size || null, qty: clamp(x.qty) }));
}
/** -> {ok, cart} */
export function addLine(cart, line) {
  const i = cart.findIndex(x => same(x, line));
  if (i >= 0) return { ok: true, cart: cart.map((x, j) => j === i ? { ...x, price: line.price, qty: clamp(x.qty + line.qty) } : x) };
  if (cart.length >= MAX_LINES) return { ok: false, cart };
  return { ok: true, cart: [...cart, { ...line, qty: clamp(line.qty) }] };
}
export const setQty = (cart, i, qty) => cart.map((x, j) => j === i ? { ...x, qty: clamp(qty) } : x);
export const removeLine = (cart, i) => cart.filter((x, j) => j !== i);
export const count = cart => cart.reduce((n, x) => n + x.qty, 0);
const paisa = v => Math.round(v * 100);
export const subtotal = cart => cart.reduce((n, x) => n + paisa(x.price) * x.qty, 0) / 100;
export const total = (cart, charge) => (paisa(subtotal(cart)) + paisa(charge)) / 100;

export const canOrder = info => info.delivery_inside != null && info.delivery_outside != null;
export const chargeFor = (info, district) => !DISTRICTS.includes(district) ? null : Number(district === 'ঢাকা' ? info.delivery_inside : info.delivery_outside);

/** compare saved lines with what the shop shows now; products = Map id -> shop_product result (or null) */
export function refreshCart(cart, products) {
  const notes = []; const next = [];
  for (const x of cart) {
    const p = products.get(x.id);
    if (!p || !p.in_stock) { notes.push(x.name + ': এখন পাওয়া যাচ্ছে না, কার্ট থেকে বাদ দেওয়া হলো।'); continue; }
    if (p.size_type === 'none' ? x.size : !p.sizes.includes(x.size)) { notes.push(x.name + ': সাইজ বদলেছে, আবার যোগ করুন।'); continue; }
    const price = Number(p.price);
    if (price !== x.price) notes.push(p.name + ': দাম বদলেছে।');
    next.push({ ...x, name: p.name, price, photo: p.photos.includes(x.photo) ? x.photo : p.photos[0] });
  }
  return { cart: next, notes };
}

const BN = '০১২৩৪৫৬৭৮৯';
/** accepts Bangla digits, spaces, dashes, +88 -> 01XXXXXXXXX */
export function normalizeMobile(v) {
  const d = String(v || '').replace(/[০-৯]/g, c => BN.indexOf(c)).replace(/[\s-]/g, '').replace(/^\+?88(?=01)/, '');
  return /^01[3-9]\d{8}$/.test(d) ? d : null;
}
/** -> {ok, data} or {ok:false, errors} */
export function checkForm(f) {
  const data = { name: String(f.name || '').replace(/\s+/g, ' ').trim(), mobile: normalizeMobile(f.mobile),
    district: f.district || '', address: String(f.address || '').trim(), note: String(f.note || '').trim() };
  const errors = [];
  if (data.name.length < 2 || data.name.length > 80) errors.push('আপনার নাম লিখুন।');
  if (!data.mobile) errors.push('সঠিক মোবাইল নম্বর লিখুন (১১ সংখ্যা)।');
  if (!DISTRICTS.includes(data.district)) errors.push('জেলা বেছে নিন।');
  if (data.address.length < 8 || data.address.length > 300) errors.push('পুরো ঠিকানা লিখুন (বাসা, রাস্তা, এলাকা, থানা)।');
  if (data.note.length > 300) errors.push('মন্তব্য ছোট করে লিখুন।');
  return errors.length ? { ok: false, errors } : { ok: true, data };
}
