/*
FILE: public/js/modules/product-form.js
PURPOSE: Add / Edit Product form (pages/product-form.html, edit with ?id=<uuid>).
         Name, automatic Product Code, category (+ quick add), secret Purchase Cost Code, live REAL barcode
         preview, selling price, opening stock (add only), low stock alert, description, status. No images.
         Cost is decoded in the database (create_product / update_product). Rules: product-logic.js.
STATUS: written (Task 9)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog, openModal } from '../core/ui.js';
import { barcodeSvg } from '../core/barcode.js';
import { openLabelDialog } from '../core/print.js';
import { formatBDT } from '../core/format.js';
import { decodeWithMap } from './settings-logic.js';
import { validateCategory } from './categories-logic.js';
import { validateProduct, barcodeToSave, previewBarcode, mapDbError } from './product-logic.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let settings, categories = [], prod = null, mode = 'add', stockNow = null, shopInfo = {};

async function get(path) { const token = await getAccessToken(); return request(path, { token }); }

function field(label, input, { help, err } = {}) {
  return el('div', { class: 'field' }, el('label', { class: 'label' }, label), input, help ? el('span', { class: 'help' }, help) : null, err || null);
}
const text = (o = {}) => el('input', { class: 'input', autocomplete: 'off', ...o });

async function init() {
  const ctx = await boot('products');
  if (!ctx) return;
  shopInfo = ctx.shop || {};
  const page = document.querySelector('.page');
  page.textContent = '';

  const id = new URLSearchParams(location.search).get('id');
  mode = id ? 'edit' : 'add';
  page.append(el('div', { class: 'page-header' }, el('h1', {}, mode === 'add' ? 'Add product' : 'Edit product'),
    el('a', { class: 'btn', href: './products.html' }, '← Products')));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Products can be saved only while online.'));
  if (id && !UUID.test(id)) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'Product not found'), 'The link is not valid.'));

  const [sR, cR, pR, stR] = await Promise.all([
    get('/rest/v1/settings?select=cost_code_map,product_code_prefix,product_code_next,default_low_stock&id=eq.1'),
    get('/rest/v1/categories?select=id,name,status&order=name.asc'),
    id ? get('/rest/v1/products?select=id,product_code,name,category_id,barcode,cost_code,selling_price,low_stock_alert,description,status&id=eq.' + id) : Promise.resolve({ ok: true, data: [] }),
    id ? get('/rest/v1/product_stock?select=stock&product_id=eq.' + id) : Promise.resolve({ ok: true, data: [] }),
  ]);
  if (!sR.ok || !sR.data[0] || !cR.ok) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load'), (sR.error || cR.error || 'Run JR_POS_SETUP.sql again, then reload.')));
  settings = sR.data[0]; categories = cR.data || [];
  if (id) {
    if (!pR.ok || !pR.data[0]) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'Product not found'), 'It may have been removed.'));
    prod = pR.data[0]; stockNow = stR.ok && stR.data[0] ? Number(stR.data[0].stock) : null;
  }
  build(page);
}

function build(page) {
  const map = settings.cost_code_map;
  const nextCodeText = String(settings.product_code_prefix || '') + settings.product_code_next;

  const name = text({ maxlength: 120, value: prod ? prod.name : '' });
  const nameErr = el('span', { class: 'error' });

  const catSel = el('select', { class: 'select' });
  const fillCats = sel => {
    catSel.textContent = '';
    catSel.append(el('option', { value: '' }, 'Uncategorized'));
    categories.filter(c => c.status === 'active' || c.id === (prod && prod.category_id)).forEach(c => catSel.append(el('option', { value: c.id }, c.name + (c.status === 'inactive' ? ' (inactive)' : ''))));
    catSel.value = sel || '';
  };
  fillCats(prod && prod.category_id);
  const addCat = el('button', { class: 'btn', type: 'button', onclick: quickAddCategory }, '+ New');

  const codeBox = text({ readonly: true, value: prod ? prod.product_code : nextCodeText + '  (assigned when saved)' });

  const cost = text({ maxlength: 20, autocapitalize: 'off', spellcheck: 'false', class: 'input mono', value: prod ? prod.cost_code : '', 'aria-label': 'Purchase cost code' });
  const costErr = el('span', { class: 'error' });
  const valueOut = el('span', { class: 'muted' }, '');
  let showValue = false;
  const valueBtn = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { showValue = !showValue; valueBtn.textContent = showValue ? 'Hide value' : 'Show value'; refreshValue(); } }, 'Show value');
  const refreshValue = () => {
    const v = decodeWithMap(cost.value.trim(), map);
    valueOut.textContent = !showValue ? '' : v === null ? 'Invalid code' : formatBDT(v);
  };

  const price = text({ inputmode: 'decimal', value: prod ? String(prod.selling_price) : '' });
  const priceErr = el('span', { class: 'error' });
  const opening = text({ inputmode: 'numeric', value: '0' });
  const openingErr = el('span', { class: 'error' });
  const low = text({ inputmode: 'numeric', value: prod ? String(prod.low_stock_alert) : String(settings.default_low_stock ?? 0) });
  const lowErr = el('span', { class: 'error' });
  const desc = el('textarea', { class: 'textarea', rows: 3, maxlength: 500 }); desc.value = prod && prod.description ? prod.description : '';
  const status = el('select', { class: 'select' }, el('option', { value: 'active' }, 'Active'), el('option', { value: 'inactive' }, 'Inactive')); status.value = prod ? prod.status : 'active';

  // barcode preview
  const preview = el('div', { style: 'max-width:420px' });
  const previewText = el('div', { class: 'mono', style: 'text-align:center;margin-top:var(--s2);word-break:break-all' });
  const warn = el('div', { class: 'card hidden', style: 'border-color:var(--warn);background:var(--warn-soft);margin-top:var(--s3)' });
  const keep = el('input', { type: 'checkbox', id: 'keepBc' });
  const keepRow = el('label', { class: 'hidden', style: 'display:flex;gap:var(--s2);align-items:center;margin-top:var(--s2)', for: 'keepBc' }, keep, 'Keep the current barcode (do not follow the new cost code)');
  const note = el('p', { class: 'help' }, '');

  function updatePreview() {
    refreshValue();
    const costVal = cost.value.trim();
    const valid = costVal && decodeWithMap(costVal, map) !== null;
    const bc = valid ? previewBarcode({ mode, productCode: prod && prod.product_code, nextCodeText, costCode: costVal, currentBarcode: prod && prod.barcode, keepBarcode: keep.checked }) : null;
    preview.textContent = ''; previewText.textContent = ''; warn.classList.add('hidden');
    keepRow.classList.toggle('hidden', !(mode === 'edit' && valid && prod && buildChanged(costVal)));
    if (!bc) { preview.append(el('p', { class: 'muted' }, 'Enter a valid cost code to see the barcode.')); return; }
    const svg = barcodeSvg(bc);
    if (!svg) { preview.append(el('p', { class: 'error' }, 'This text cannot be made into a barcode.')); return; }
    preview.append(svg); previewText.textContent = bc;
    note.textContent = mode === 'add' ? 'This is a real Code 128 barcode. The product code is confirmed when you save (the next free number is used).' : 'This is a real Code 128 barcode.';
    if (mode === 'edit' && bc !== prod.barcode) {
      warn.textContent = 'The barcode changes from ' + prod.barcode + ' to ' + bc + '. Labels you already printed must be replaced. The old barcode is kept in history.';
      warn.classList.remove('hidden');
    }
  }
  const buildChanged = costVal => previewBarcode({ mode, productCode: prod.product_code, costCode: costVal, currentBarcode: prod.barcode, keepBarcode: false }) !== prod.barcode;
  cost.addEventListener('input', updatePreview); keep.addEventListener('change', updatePreview);

  // save
  const saveBtn = el('button', { class: 'btn btn-primary', type: 'button' }, mode === 'add' ? 'Save product' : 'Save changes');
  const errs = { name: nameErr, cost_code: costErr, selling_price: priceErr, opening_stock: openingErr, low_stock: lowErr };
  saveBtn.addEventListener('click', async () => {
    Object.values(errs).forEach(e => { e.textContent = ''; });
    const res = validateProduct({ name: name.value, category_id: catSel.value, cost_code: cost.value, selling_price: price.value,
      opening_stock: opening.value, low_stock: low.value, description: desc.value, status: status.value }, { mode, costMap: map });
    if (!res.ok) {
      for (const [k, m] of Object.entries(res.errors)) if (errs[k]) errs[k].textContent = m;
      const first = [name, cost, price, opening, low].find((_, i) => errs[['name', 'cost_code', 'selling_price', 'opening_stock', 'low_stock'][i]].textContent);
      if (first) first.focus(); return;
    }
    const v = res.values;
    let bc = null;
    if (mode === 'edit') {
      bc = barcodeToSave({ mode, productCode: prod.product_code, costCode: v.cost_code, currentBarcode: prod.barcode, keepBarcode: keep.checked });
      if (bc !== prod.barcode && !(await confirmDialog({ title: 'Change the barcode?', message: `The barcode becomes ${bc}. Labels already printed with ${prod.barcode} must be replaced. The old barcode stays in history.`, confirmText: 'Save', danger: false }))) return;
    }
    saveBtn.disabled = true;
    const r = mode === 'add'
      ? await rpc('create_product', { p_name: v.name, p_cost_code: v.cost_code, p_selling_price: v.selling_price, p_category_id: v.category_id, p_opening_stock: v.opening_stock, p_low_stock: v.low_stock, p_description: v.description, p_status: v.status })
      : await rpc('update_product', { p_id: prod.id, p_name: v.name, p_cost_code: v.cost_code, p_selling_price: v.selling_price, p_category_id: v.category_id, p_low_stock: v.low_stock, p_description: v.description, p_status: v.status, p_barcode: bc });
    saveBtn.disabled = false;
    if (!r.ok) { const e = mapDbError(r); if (e.field && errs[e.field]) errs[e.field].textContent = e.message; else toast(e.message, 'error'); return; }
    if (mode === 'add') return savedDialog(r.data);
    prod = { ...prod, ...r.data }; toast('Changes saved', 'ok'); updatePreview();
  });

  const card = (title, ...kids) => el('section', { class: 'card', style: 'margin-bottom:var(--s4)' }, el('h3', {}, title), ...kids);
  page.append(
    card('Product',
      field('Product name', name, { err: nameErr }),
      field('Product code', codeBox, { help: 'Automatic and never changes.' }),
      el('div', { class: 'field' }, el('label', { class: 'label' }, 'Category (optional)'), el('div', { class: 'btn-row', style: 'flex-wrap:nowrap' }, catSel, addCat))),
    card('Price and code',
      field('Purchase cost code (owner only)', cost, { err: costErr, help: 'Your secret letters. The cost value is worked out by the system and is not shown on lists, labels or receipts.' }),
      el('div', { class: 'btn-row', style: 'align-items:center;margin:-8px 0 var(--s4)' }, valueBtn, valueOut),
      field('Selling price (৳)', price, { err: priceErr })),
    card('Stock',
      mode === 'add' ? field('Opening stock', opening, { err: openingErr, help: 'Quantity on hand now. Saved as an opening stock entry.' })
        : el('p', {}, 'Current stock: ', el('strong', {}, stockNow === null ? '—' : String(stockNow)), el('span', { class: 'muted' }, ' · change it in Stock Management.')),
      field('Low stock alert', low, { err: lowErr, help: 'Warn when stock is at or below this number.' })),
    card('Barcode', preview, previewText, note, keepRow, warn),
    card('More', field('Description / notes (optional)', desc), field('Status', status)),
    el('div', { class: 'btn-row' }, saveBtn, el('a', { class: 'btn', href: './products.html' }, 'Cancel')));
  updatePreview();
  name.focus();

  /* quick add category */
  function quickAddCategory() {
    const n = text({ maxlength: 60 }); const e = el('span', { class: 'error' });
    const m = openModal({ title: 'New category', content: [field('Category name', n, { err: e })] });
    const ok = el('button', { class: 'btn btn-primary', type: 'button' }, 'Add');
    ok.addEventListener('click', async () => {
      e.textContent = '';
      const res = validateCategory({ name: n.value, status: 'active' }, categories);
      if (!res.ok) { e.textContent = res.errors.name || ''; return; }
      ok.disabled = true;
      const token = await getAccessToken();
      const r = await request('/rest/v1/categories', { method: 'POST', body: res.values, token, headers: { Prefer: 'return=representation' } });
      ok.disabled = false;
      if (!r.ok || !r.data || !r.data[0]) { e.textContent = r.networkError ? 'Cannot reach the server.' : /duplicate|23505/.test(JSON.stringify(r.data || '')) ? 'A category with this name already exists.' : (r.error || 'Could not add.'); return; }
      categories.push(r.data[0]); fillCats(r.data[0].id); m.close(); toast('Category added', 'ok');
    });
    n.addEventListener('keydown', ev => { if (ev.key === 'Enter') ok.click(); });
    m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), ok);
  }

  /* after a successful add */
  function savedDialog(p) {
    const svg = barcodeSvg(p.barcode);
    const m = openModal({ title: 'Product saved', content: [
      el('p', {}, el('strong', {}, p.name), ' · code ', el('span', { class: 'mono' }, p.product_code)),
      el('div', { style: 'max-width:360px' }, svg || ''), el('div', { class: 'mono', style: 'text-align:center;margin-top:var(--s2)' }, p.barcode),
      el('p', { class: 'muted' }, 'This is the barcode that was saved.')] });
    m.footer.append(el('a', { class: 'btn', href: './products.html' }, 'Go to products'),
      el('button', { class: 'btn', type: 'button', onclick: () => openLabelDialog({ name: p.name, barcode: p.barcode, sellingPrice: p.selling_price, shop: shopInfo }) }, 'Print label'),
      el('button', { class: 'btn btn-primary', type: 'button', onclick: () => { m.close(); settings.product_code_next = Number(settings.product_code_next) + 1; page.textContent = ''; build(page); } }, 'Add another'));
  }
}
init();
