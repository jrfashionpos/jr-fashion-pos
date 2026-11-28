/*
FILE: public/js/modules/settings-logic.js
PURPOSE: Pure rules for the Settings page (validation, cost-code mapping, reminder preview). No DOM, fully unit-tested.
STATUS: written (Task 6)
*/
export const DEFAULT_COST_MAP = { R: 2, r: 1, A: 4, a: 3, S: 6, s: 5, E: 8, e: 7, L: 0, l: 9 };
export const REMINDER_TOKENS = ['{customer}', '{invoice}', '{due}', '{shop}'];

const txt = v => String(v ?? '').trim();
const done = (errors, values) => (Object.keys(errors).length ? { ok: false, errors } : { ok: true, values, errors: {} });

export function validateShop(v) {
  const e = {};
  const shop_name = txt(v.shop_name), phone = txt(v.phone), address = txt(v.address);
  if (!shop_name) e.shop_name = 'Shop name is required.';
  else if (shop_name.length > 80) e.shop_name = 'Use at most 80 characters.';
  if (phone && !/^[0-9+\-\s()]{5,20}$/.test(phone)) e.phone = 'Use digits only (5-20 characters).';
  if (address.length > 200) e.address = 'Use at most 200 characters.';
  return done(e, { shop_name, phone: phone || null, address: address || null });
}

export function validateLabel(v) {
  const e = {};
  const label_shop_name = txt(v.label_shop_name);
  const w = Number(v.label_width_mm), h = Number(v.label_height_mm);
  if (!label_shop_name) e.label_shop_name = 'Label name is required (default SHAFIQ).';
  else if (label_shop_name.length > 30) e.label_shop_name = 'Use at most 30 characters.';
  if (!Number.isFinite(w) || w < 20 || w > 120) e.label_width_mm = 'Width must be 20-120 mm.';
  if (!Number.isFinite(h) || h < 10 || h > 100) e.label_height_mm = 'Height must be 10-100 mm.';
  return done(e, { label_shop_name, label_width_mm: w, label_height_mm: h });
}

export function validateInvoice(v) {
  const e = {};
  const invoice_prefix = txt(v.invoice_prefix), invoice_footer = txt(v.invoice_footer), return_policy = txt(v.return_policy);
  const pad = Number(v.invoice_pad);
  if (invoice_prefix.length > 10) e.invoice_prefix = 'Use at most 10 characters.';
  if (!Number.isInteger(pad) || pad < 1 || pad > 10) e.invoice_pad = 'Use a whole number from 1 to 10.';
  if (invoice_footer.length > 200) e.invoice_footer = 'Use at most 200 characters.';
  if (return_policy.length > 300) e.return_policy = 'Use at most 300 characters.';
  return done(e, { invoice_prefix, invoice_pad: pad, invoice_footer, return_policy });
}

export function validatePurchaseNumbering(v) {
  const e = {};
  const purchase_prefix = txt(v.purchase_prefix);
  const pad = Number(v.purchase_pad);
  if (purchase_prefix.length > 10) e.purchase_prefix = 'Use at most 10 characters.';
  if (!Number.isInteger(pad) || pad < 1 || pad > 10) e.purchase_pad = 'Use a whole number from 1 to 10.';
  return done(e, { purchase_prefix, purchase_pad: pad });
}

export function validateProductCodePrefix(v) {
  const p = txt(v);
  if (p && !/^[A-Za-z0-9-]{1,6}$/.test(p)) return { ok: false, errors: { product_code_prefix: 'Up to 6 letters, numbers or "-". Leave empty for no prefix.' } };
  return { ok: true, values: { product_code_prefix: p }, errors: {} };
}

export function validateReminder(v) {
  const e = {};
  const reminder_template = txt(v.reminder_template), reminder_channel = txt(v.reminder_channel);
  if (!reminder_template) e.reminder_template = 'Message is required.';
  else if (reminder_template.length > 500) e.reminder_template = 'Use at most 500 characters.';
  else if (!reminder_template.includes('{due}')) e.reminder_template = 'The message must include {due} so the amount is shown.';
  if (!['whatsapp', 'sms'].includes(reminder_channel)) e.reminder_channel = 'Choose WhatsApp or SMS.';
  return done(e, { reminder_template, reminder_channel });
}

export function reminderPreview(template, { customer, invoice, due, shop }) {
  return String(template ?? '').split('{customer}').join(customer).split('{invoice}').join(invoice)
    .split('{due}').join(due).split('{shop}').join(shop);
}

/** map {letter: digit} -> array of 10 letters indexed by digit */
export function mapToLetters(map) {
  const out = Array(10).fill('');
  for (const [l, d] of Object.entries(map || {})) if (d >= 0 && d <= 9) out[d] = l;
  return out;
}

/** letters[0..9] (one per digit) -> {ok, map} | {ok:false, errors:{index:msg}} */
export function lettersToMap(letters) {
  const errors = {}; const seen = new Map(); const map = {};
  for (let d = 0; d < 10; d++) {
    const l = String(letters[d] ?? '').trim();
    if (!l) { errors[d] = 'Required.'; continue; }
    if (!/^[A-Za-z]$/.test(l)) { errors[d] = 'One letter A-Z only.'; continue; }
    if (seen.has(l)) { errors[d] = `"${l}" is already used for ${seen.get(l)}.`; continue; }
    seen.set(l, d); map[l] = d;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, map };
}

/** Preview only. The real decode runs in the database (decode_cost_code). */
export function decodeWithMap(code, map) {
  const c = txt(code);
  if (!c) return null;
  let out = '';
  for (const ch of c) { if (!(ch in map)) return null; out += map[ch]; }
  return Number(out);
}
