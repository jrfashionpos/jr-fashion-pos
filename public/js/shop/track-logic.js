/*
FILE: public/js/shop/track-logic.js
PURPOSE: Pure rules of the order tracking page. Unit-tested.
*/
import { normalizeMobile } from './cart-logic.js';

const BN = '০১২৩৪৫৬৭৮৯';
/** accepts "ON-1001", "1001", Bangla digits -> 1001 or null */
export function normalizeOrderNo(v) {
  const s = String(v || '').replace(/[০-৯]/g, c => BN.indexOf(c)).trim();
  const m = /^(?:on\s*-?\s*)?(\d{1,9})$/i.exec(s);
  return m ? Number(m[1]) : null;
}
export function checkTrack(f) {
  const orderNo = normalizeOrderNo(f.order), mobile = normalizeMobile(f.mobile), errors = [];
  if (!orderNo) errors.push('অর্ডার নম্বর লিখুন, যেমন ON-1001।');
  if (!mobile) errors.push('অর্ডারে দেওয়া মোবাইল নম্বরটি লিখুন (১১ সংখ্যা)।');
  return errors.length ? { ok: false, errors } : { ok: true, orderNo, mobile };
}

const FLOW = ['pending', 'confirmed', 'processing', 'shipping', 'delivered'];
const LABEL = { pending: 'অর্ডার পাওয়া গেছে', confirmed: 'অর্ডার কনফার্ম হয়েছে', processing: 'প্যাকিং হচ্ছে',
  shipping: 'ডেলিভারিতে আছে', delivered: 'ডেলিভারি হয়েছে', cancelled: 'অর্ডার বাতিল হয়েছে', returned: 'পণ্য ফেরত এসেছে' };
export const statusLabel = (status, method) =>
  method === 'customer_pickup' && status === 'shipping' ? 'দোকান থেকে নেওয়ার জন্য প্রস্তুত' : LABEL[status] || 'অবস্থা জানতে দোকানে ফোন করুন';

/** -> [{status, label, state: 'done'|'now'|'todo'|'stop', at}] */
export function timeline({ status, delivery_method: method, history = [] }) {
  const at = s => [...history].reverse().find(h => h.status === s)?.at || null;
  const step = (s, state) => ({ status: s, label: statusLabel(s, method), state, at: state === 'todo' ? null : at(s) });
  if (status === 'cancelled' || status === 'returned') {
    const reached = FLOW.filter((s, i) => i === 0 || at(s));
    return [...reached.map(s => step(s, 'done')), step(status, 'stop')];
  }
  const now = FLOW.indexOf(status);
  if (now < 0) return [step(status, 'now')];
  return FLOW.map((s, i) => step(s, i < now || status === 'delivered' ? 'done' : i === now ? 'now' : 'todo'));
}
