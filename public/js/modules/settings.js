/*
FILE: public/js/modules/settings.js
PURPOSE: Settings page: shop info, label, invoice, product code prefix, payment reminder, Cost Code Mapping.
         Reads/writes the single `settings` row. Rules live in settings-logic.js (unit-tested).
STATUS: written (Task 6)
*/
import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog } from '../core/ui.js';
import * as PIN from '../core/pin-lock.js';
import * as L from './settings-logic.js';
import * as NP from '../core/native-printer.js';
import { tsplLabel } from '../core/label.js';
import { printLabelsBrowser, labelSize } from '../core/print.js';
import { getFormat, printDirect } from '../core/invoice.js';
import { invoiceRows } from '../core/receipt-raster.js';

let settings = null;

async function save(patch) {
  const token = await getAccessToken();
  const r = await request('/rest/v1/settings?id=eq.1', { method: 'PATCH', body: patch, token, headers: { Prefer: 'return=representation' } });
  if (r.ok && Array.isArray(r.data) && r.data[0]) { settings = r.data[0]; toast('Saved', 'ok'); return true; }
  const msg = r.networkError ? 'Cannot reach the server. Nothing was saved.'
    : r.ok ? 'Not allowed: nothing was saved.'
    : (r.data && /cost_code_map/.test(r.data.message || '') ? 'The database rejected this mapping.' : r.error);
  toast(msg, 'error');
  return false;
}

function field(name, label, value, o = {}) {
  const id = 'f_' + name;
  const input = o.textarea
    ? el('textarea', { class: 'textarea', id, rows: o.rows || 4, maxlength: o.maxlength })
    : el('input', { class: 'input', id, type: o.type || 'text', inputmode: o.inputmode, maxlength: o.maxlength, readonly: !!o.readonly, autocomplete: 'off' });
  input.value = value ?? '';
  const err = el('span', { class: 'error' });
  return { name, input, err, node: el('div', { class: 'field' }, el('label', { class: 'label', for: id }, label), input, o.help ? el('span', { class: 'help' }, o.help) : null, err) };
}

/** Generic card: fields + validate -> (optional confirm) -> save */
function formCard({ title, intro, fields, validate, confirm, extra, after }) {
  const btn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
  btn.addEventListener('click', async () => {
    fields.forEach(f => { f.err.textContent = ''; f.input.removeAttribute('aria-invalid'); });
    const raw = Object.fromEntries(fields.map(f => [f.name, f.input.value]));
    const res = validate(raw);
    if (!res.ok) {
      for (const f of fields) if (res.errors[f.name]) { f.err.textContent = res.errors[f.name]; f.input.setAttribute('aria-invalid', 'true'); }
      const first = fields.find(f => res.errors[f.name]); if (first) first.input.focus();
      return;
    }
    if (confirm && !(await confirmDialog(confirm(res.values)))) return;
    btn.disabled = true;
    const ok = await save(res.values);
    btn.disabled = false;
    if (ok && after) after(res.values);
  });
  return el('section', { class: 'card', style: 'margin-bottom:var(--s4)' },
    el('h3', {}, title), intro ? el('p', { class: 'muted' }, intro) : null,
    ...fields.map(f => f.node), extra || null, el('div', { class: 'btn-row' }, btn));
}

function shopCard() {
  return formCard({
    title: 'Shop', intro: 'Shown on invoices and in the menu.',
    fields: [
      field('shop_name', 'Shop name', settings.shop_name, { maxlength: 80 }),
      field('phone', 'Phone', settings.phone, { inputmode: 'tel', maxlength: 20 }),
      field('address', 'Address', settings.address, { maxlength: 200 }),
    ],
    extra: el('p', { class: 'muted', style: 'font-size:var(--fs-sm)' }, 'Currency: BDT (৳) · Time zone: Asia/Dhaka'),
    validate: L.validateShop,
    after: v => { const b = document.querySelector('.sidebar .brand'); if (b) b.textContent = v.shop_name; },
  });
}

function labelCard() {
  return formCard({
    title: 'Barcode label', intro: 'Name printed at the top of every label and the label size (your current labels are 38 × 25 mm).',
    fields: [
      field('label_shop_name', 'Label name', settings.label_shop_name, { maxlength: 30 }),
      field('label_width_mm', 'Label width (mm)', settings.label_width_mm, { inputmode: 'decimal' }),
      field('label_height_mm', 'Label height (mm)', settings.label_height_mm, { inputmode: 'decimal' }),
    ],
    validate: L.validateLabel,
  });
}

function invoiceCard() {
  return formCard({
    title: 'Invoice', intro: 'Next invoice number: ' + settings.invoice_next + ' (managed automatically).',
    fields: [
      field('invoice_prefix', 'Invoice prefix', settings.invoice_prefix, { maxlength: 10, help: 'Example: INV-' }),
      field('invoice_pad', 'Number length', settings.invoice_pad, { inputmode: 'numeric', help: 'Length 4 gives INV-0001.' }),
      field('invoice_footer', 'Footer message', settings.invoice_footer, { maxlength: 200 }),
      field('return_policy', 'Return / exchange policy (optional)', settings.return_policy, { textarea: true, rows: 3, maxlength: 300, help: 'Printed at the bottom of the invoice.' }),
    ],
    validate: L.validateInvoice,
  });
}

function purchaseNumberCard() {
  return formCard({
    title: 'Purchase numbers', intro: 'Next purchase number: ' + settings.purchase_next + ' (managed automatically).',
    fields: [
      field('purchase_prefix', 'Purchase prefix', settings.purchase_prefix, { maxlength: 10, help: 'Example: PUR-' }),
      field('purchase_pad', 'Number length', settings.purchase_pad, { inputmode: 'numeric', help: 'Length 4 gives PUR-0001.' }),
    ],
    validate: L.validatePurchaseNumbering,
  });
}

function productCodeCard() {
  const next = el('p', { class: 'muted' }, '');
  const f = field('product_code_prefix', 'Product Code prefix', settings.product_code_prefix, { maxlength: 6, help: 'Leave empty for plain numbers (1085). Example: JRF- gives JRF-1085.' });
  const refresh = () => { next.textContent = 'Next product code: ' + (f.input.value.trim() + settings.product_code_next); };
  f.input.addEventListener('input', refresh); refresh();
  return formCard({
    title: 'Product Code', intro: 'Codes are automatic and never change or repeat. The prefix affects NEW products only; existing codes and barcodes stay exactly as they are.',
    fields: [f], extra: next,
    validate: v => L.validateProductCodePrefix(v.product_code_prefix),
    confirm: v => ({ title: 'Change the prefix?', message: 'New products will start with "' + v.product_code_prefix + '". Old products are not changed.', confirmText: 'Change', danger: false }),
  });
}

function reminderCard() {
  const tpl = field('reminder_template', 'Message', settings.reminder_template, { textarea: true, rows: 5, maxlength: 500, help: 'Use {customer} {invoice} {due} {shop}. {due} is required.' });
  const ch = el('select', { class: 'select', id: 'f_reminder_channel' }, el('option', { value: 'whatsapp' }, 'WhatsApp'), el('option', { value: 'sms' }, 'SMS'));
  ch.value = settings.reminder_channel;
  const chErr = el('span', { class: 'error' });
  const chField = { name: 'reminder_channel', input: ch, err: chErr, node: el('div', { class: 'field' }, el('label', { class: 'label', for: 'f_reminder_channel' }, 'Send with'), ch, chErr) };
  const preview = el('div', { class: 'card', style: 'background:var(--surface-2);box-shadow:none' });
  const upd = () => { preview.textContent = L.reminderPreview(tpl.input.value, { customer: 'Customer name', invoice: 'INV-0001', due: '1,000', shop: document.querySelector('.sidebar .brand')?.textContent || 'Shop' }); };
  tpl.input.addEventListener('input', upd); upd();
  return formCard({
    title: 'Payment reminder (তাগাদা)', intro: 'Ready-made message for customers with due. Preview below uses example values only.',
    fields: [tpl, chField], extra: preview, validate: L.validateReminder,
  });
}

function costMapCard() {
  const letters = L.mapToLetters(settings.cost_code_map);
  const inputs = letters.map((l, d) => {
    const i = el('input', { class: 'input mono', maxlength: 1, autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Letter for ' + d, style: 'text-align:center;font-size:1.1rem' });
    i.value = l; return i;
  });
  const errs = inputs.map(() => el('span', { class: 'error' }));
  const grid = el('div', { class: 'costmap' }, inputs.map((i, d) => el('div', { class: 'costcell' }, el('div', { class: 'digit' }, String(d)), i, errs[d])));
  const test = el('input', { class: 'input mono', placeholder: 'e.g. sLL', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Test a cost code' });
  const out = el('div', { class: 'muted' }, 'Type a code to see its value (uses the letters above, not saved yet).');
  const current = () => { const r = L.lettersToMap(inputs.map(i => i.value)); return r.ok ? r.map : null; };
  const runTest = () => { const m = current(); if (!test.value.trim()) { out.textContent = 'Type a code to see its value (uses the letters above, not saved yet).'; return; }
    if (!m) { out.textContent = 'Fix the letters above first.'; return; }
    const v = L.decodeWithMap(test.value, m); out.textContent = v === null ? 'Invalid code for this mapping.' : 'Value: ' + v; };
  test.addEventListener('input', runTest); inputs.forEach(i => i.addEventListener('input', runTest));

  const reset = el('button', { class: 'btn', type: 'button', onclick: () => { L.mapToLetters(L.DEFAULT_COST_MAP).forEach((l, d) => { inputs[d].value = l; errs[d].textContent = ''; }); runTest(); } }, 'Reset to old default');
  const saveBtn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save mapping');
  saveBtn.addEventListener('click', async () => {
    errs.forEach(e => { e.textContent = ''; });
    const r = L.lettersToMap(inputs.map(i => i.value));
    if (!r.ok) { for (const [d, m] of Object.entries(r.errors)) errs[d].textContent = m; return; }
    const ok = await confirmDialog({ title: 'Change the cost code letters?',
      message: 'Only NEW products will use these letters. Existing products keep their stored cost and their barcode. Labels you already printed stay valid.', confirmText: 'Save mapping' });
    if (!ok) return;
    saveBtn.disabled = true; await save({ cost_code_map: r.map }); saveBtn.disabled = false;
  });
  return el('section', { class: 'card', style: 'margin-bottom:var(--s4)' },
    el('h3', {}, 'Purchase Cost Code mapping'),
    el('p', { class: 'muted' }, 'Each digit 0-9 needs its own letter (A-Z, capital and small are different). The default is the mapping from your old software, so old codes keep working.'),
    grid, el('div', { class: 'field', style: 'margin-top:var(--s4)' }, el('label', { class: 'label' }, 'Test a cost code'), test, out),
    el('div', { class: 'btn-row' }, saveBtn, reset));
}

function printerCard() {
  const native = NP.isNative();
  const status = el('p', {}, '');
  const listBox = el('div', {});
  const note = el('p', { class: 'muted' }, '');
  const refreshStatus = () => { const p = NP.getSavedPrinter(); status.textContent = p ? 'Chosen printer: ' + p.name + ' (' + p.address + ')' : 'No printer chosen yet.'; };
  const testData = () => ({ shop: settings.label_shop_name, product: 'Test label', barcode: '1234-AsL', price: 850 });
  const say = (t, kind) => toast(t, kind);

  const testBtn = el('button', { class: 'btn', type: 'button' }, 'Print test label');
  testBtn.addEventListener('click', async () => {
    const size = labelSize(settings);
    if (!native) { printLabelsBrowser({ shop: settings.label_shop_name, name: 'Test label', barcode: '1234-AsL', price: 'Price: 850' }, 1, size); return; }
    const p = NP.getSavedPrinter(); if (!p) return say('Choose a printer first.', 'error');
    testBtn.disabled = true;
    try { await NP.printBytes(p.address, tsplLabel(testData(), size)); say('Test label sent', 'ok'); }
    catch (e) { say(e.message || 'Printing failed.', 'error'); }
    testBtn.disabled = false;
  });

  const findBtn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Find paired printers');
  findBtn.addEventListener('click', async () => {
    listBox.textContent = ''; findBtn.disabled = true;
    try {
      const printers = await NP.listPaired();
      if (!printers.length) { listBox.append(el('p', { class: 'error' }, 'No paired printer found. Pair the printer in Android Bluetooth settings first, then try again.')); }
      printers.forEach(p => listBox.append(el('button', { class: 'btn btn-block', type: 'button', style: 'margin-bottom:var(--s2);justify-content:space-between', onclick: async () => {
        try { await NP.connect(p.address); NP.savePrinter(p); refreshStatus(); listBox.textContent = ''; say('Printer connected and saved', 'ok'); }
        catch (e) { say(e.message || 'Could not connect.', 'error'); }
      } }, el('span', {}, p.name), el('span', { class: 'muted mono' }, p.address))));
    } catch (e) { listBox.append(el('p', { class: 'error' }, e.message || 'Could not list printers.')); }
    findBtn.disabled = false;
  });
  const forgetBtn = el('button', { class: 'btn', type: 'button', onclick: () => { NP.forgetPrinter(); refreshStatus(); } }, 'Forget printer');

  refreshStatus();
  note.textContent = native
    ? 'Pair the printer in Android Bluetooth settings first. Then tap "Find paired printers" and choose it, and print a test label.'
    : 'Direct Bluetooth printing works in the Android app. In a web browser, labels print through the normal print dialog (set the paper size to your label size).';
  return el('section', { class: 'card', style: 'margin-bottom:var(--s4)' },
    el('h3', {}, 'Label printer'), note, native ? status : null,
    el('div', { class: 'btn-row', style: 'margin-bottom:var(--s3)' }, native ? findBtn : null, testBtn, native ? forgetBtn : null), listBox);
}

function receiptPrinterCard() {
  const native = NP.isNative();
  if (!native) return null;
  const status = el('p', {}); const listBox = el('div', {});
  const refresh = () => { const p = NP.getInvoicePrinter(); status.textContent = p ? 'Chosen receipt printer: ' + p.name + ' (' + p.address + ')' : 'No receipt printer chosen. Invoices open the Android print screen (Save as PDF).'; };
  const sample = () => ({ shopName: settings.shop_name || 'JR FASHION', address: settings.address || '', phone: settings.phone || '', title: 'TEST RECEIPT', invoiceNo: 'TEST-001', when: new Date().toISOString(),
    customerName: 'Walk-in Customer', customerMobile: '', voided: false, lines: [{ name: 'Test item', qty: 1, unit: 850, discount: 0, total: 850 }],
    subtotal: 850, discount: 0, total: 850, paid: 850, due: 0, change: 0, payments: [{ label: 'Cash', amount: 850, reference: '' }], footer: 'Thank you!' });
  const testBtn = el('button', { class: 'btn', type: 'button' }, 'Print test receipt');
  testBtn.addEventListener('click', async () => {
    if (!NP.getInvoicePrinter()) return toast('Choose a receipt printer first.', 'error');
    testBtn.disabled = true;
    try { await printDirect(invoiceRows(sample()), getFormat()); toast('Test receipt sent', 'ok'); }
    catch (e) { toast((e && e.message) || 'Printing failed.', 'error'); }
    testBtn.disabled = false;
  });
  const findBtn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Find paired printers');
  findBtn.addEventListener('click', async () => {
    listBox.textContent = ''; findBtn.disabled = true;
    try {
      const printers = await NP.listPaired();
      if (!printers.length) listBox.append(el('p', { class: 'error' }, 'No paired printer found. Pair the printer in Android Bluetooth settings first.'));
      printers.forEach(p => listBox.append(el('button', { class: 'btn btn-block', type: 'button', style: 'margin-bottom:var(--s2);justify-content:space-between', onclick: async () => {
        try { await NP.connect(p.address); NP.saveInvoicePrinter(p); refresh(); listBox.textContent = ''; toast('Receipt printer saved', 'ok'); }
        catch (e) { toast(e.message || 'Could not connect.', 'error'); }
      } }, el('span', {}, p.name), el('span', { class: 'muted mono' }, p.address))));
    } catch (e) { listBox.append(el('p', { class: 'error' }, e.message || 'Could not list printers.')); }
    findBtn.disabled = false;
  });
  refresh();
  return el('section', { class: 'card', style: 'margin-bottom:var(--s4)' }, el('h3', {}, 'Receipt printer (invoices)'),
    el('p', { class: 'muted' }, 'Choose your 58 mm / 80 mm receipt printer. Invoices then print straight to it. The paper size is chosen in the invoice window (58 mm is the default). A4 always uses the Android print screen.'),
    status, el('div', { class: 'btn-row', style: 'margin-bottom:var(--s3)' }, findBtn, testBtn, el('button', { class: 'btn', type: 'button', onclick: () => { NP.forgetInvoicePrinter(); refresh(); } }, 'Forget printer')), listBox);
}

function installCard() {
  if (NP.isNative()) return null;   // already inside the app
  return el('section', { class: 'card', style: 'margin-bottom:var(--s4)' }, el('h3', {}, 'Android app'),
    el('p', { class: 'muted' }, 'Install the JR FASHION POS app on an Android phone: camera barcode scanning and direct Bluetooth label printing. The app always shows the latest version of this website, so you do not need to install it again after updates.'),
    el('a', { class: 'btn btn-primary', href: '../downloads/jr-fashion-pos.apk', download: 'jr-fashion-pos.apk' }, '⬇ Download Android app (APK)'));
}

function sellingCard() {
  const box = el('input', { type: 'checkbox', id: 'f_negstock' }); box.checked = !!settings.allow_negative_stock;
  const btn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
  btn.addEventListener('click', async () => { btn.disabled = true; await save({ allow_negative_stock: box.checked }); btn.disabled = false; });
  return el('section', { class: 'card', style: 'margin-bottom:var(--s4)' }, el('h3', {}, 'Selling'),
    el('label', { for: 'f_negstock', style: 'display:flex;gap:var(--s2);align-items:flex-start;margin-bottom:var(--s3)' }, box,
      el('span', {}, 'Allow selling more than the stock in hand (stock can go below zero). Leave OFF to block such sales.')),
    el('div', { class: 'btn-row' }, btn));
}

function pinCard() {
  const box = (label) => el('input', { class: 'input', type: 'password', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', placeholder: label, 'aria-label': label, style: 'margin-bottom:var(--s2)' });
  const card = el('section', { class: 'card', style: 'margin-bottom:var(--s4)' });
  const draw = () => {
    const on = PIN.hasPin(), old = box('বর্তমান PIN'), one = box('নতুন PIN (৪-৬ সংখ্যা)'), two = box('নতুন PIN আবার লিখুন');
    const allowed = async () => { const r = await PIN.checkPin(old.value); if (!r.ok) toast(r.error); return r.ok; };
    const saveBtn = el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
      if (!PIN.validPin(one.value) || one.value !== two.value) { toast('৪-৬ সংখ্যার PIN দুই ঘরে একই লিখুন।'); return; }
      if (on && !await allowed()) return;
      await PIN.setPin(one.value); toast('PIN সেভ হয়েছে।'); draw();
    } }, on ? 'PIN বদলান' : 'PIN চালু করুন');
    const offBtn = on ? el('button', { class: 'btn', type: 'button', onclick: async () => {
      if (!await allowed()) return;
      PIN.removePin(); toast('PIN বন্ধ হয়েছে।'); draw();
    } }, 'PIN বন্ধ করুন') : null;
    card.replaceChildren(...[el('h3', {}, 'PIN Lock'),
      el('p', { class: 'muted' }, (on ? 'এই ফোনে PIN চালু আছে।' : 'এই ফোনে PIN চালু নেই।') + ' অ্যাপ নতুন করে খুললে বা ২ মিনিট বাইরে থাকলে PIN চাইবে।'),
      on ? old : null, one, two, el('div', { class: 'btn-row' }, saveBtn, offBtn)].filter(Boolean));
  };
  draw();
  return card;
}

async function init() {
  const ctx = await boot('settings');
  if (!ctx) return;
  const page = document.querySelector('.page');
  page.textContent = '';
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Settings')));
  if (ctx.offline) { page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Settings can be changed only while online.')); return; }
  const token = await getAccessToken();
  const r = await request('/rest/v1/settings?select=*&id=eq.1', { token });
  if (!r.ok || !r.data || !r.data[0]) { page.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load settings'), r.error || 'Run JR_POS_SETUP.sql again, then reload.')); return; }
  settings = r.data[0];
  // Some cards return null (web vs Android app); filter them, or the page shows the text "null".
  page.append(...[pinCard(), shopCard(), sellingCard(), labelCard(), printerCard(), receiptPrinterCard(), installCard(), invoiceCard(), purchaseNumberCard(), productCodeCard(), reminderCard(), costMapCard()].filter(Boolean));
}
init();
