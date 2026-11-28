/*
FILE: public/js/modules/pos.js
PURPOSE: POS / New Sale screen. Scan or search -> cart (qty, price, item discount) -> optional customer ->
         invoice discount -> payments (cash/bKash/Nagad/bank/other, partial = due) -> Complete sale.
         The sale is saved ONLY by the database function post_sale() in one transaction; a retry with the same
         idempotency key can never create a second sale. Rules (all money in paisa): pos-logic.js.
STATUS: written (Task 15)  (invoice print + Sales list = next task)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal, confirmDialog } from '../core/ui.js';
import { scanField } from '../core/scanner.js';
import { formatBDT } from '../core/format.js';
import { normalizeBdMobile } from '../core/phone.js';
import { openInvoice } from '../core/invoice.js';
import * as P from './pos-logic.js';
import * as PL from './products-logic.js';
import { mapDbError } from './product-logic.js';

let cart = P.newCart(), key = P.newKey(), allowNegative = false, busy = false, method = 'cash', seq = 0, debounce;
const ui = {};
const taka = minor => formatBDT(minor / 100);
const get = async path => { const token = await getAccessToken(); return request(path, { token }); };

/* ---------- product search / scan ---------- */
async function searchRows(q) {
  const r = await get(PL.buildQuery({ q, show: 'all', sort: 'name_asc', pageSize: 25 }));
  return r.ok ? r.data : null;
}

function renderResults(rows) {
  ui.results.textContent = '';
  if (rows === null) { ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'Could not search. Check your connection.')); return; }
  if (!rows.length) {
    ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'No product found.',
      el('div', { style: 'margin-top:var(--s2)' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => openManualItem(ui.search.value.trim()) }, '+ Add manually'))));
    return;
  }
  rows.slice(0, 10).forEach(r => {
    const inactive = r.status !== 'active';
    const out = Number(r.stock) <= 0 && !allowNegative;
    ui.results.append(el('button', { class: 'result-row', type: 'button', disabled: inactive, onclick: () => addToCart(r) },
      el('span', {}, el('strong', {}, r.name), el('br'), el('span', { class: 'muted mono', style: 'font-size:var(--fs-xs)' }, r.product_code + ' · ' + r.barcode)),
      el('span', { style: 'text-align:right;white-space:nowrap' }, el('strong', {}, formatBDT(r.selling_price)), el('br'),
        el('span', { class: 'badge ' + (inactive ? '' : out ? 'badge-danger' : Number(r.stock) <= Number(r.low_stock_alert) ? 'badge-warn' : 'badge-ok') }, inactive ? 'Inactive' : PL.fmtQty(r.stock) + ' in stock'))));
  });
}

async function onSearchInput() {
  const q = ui.search.value.trim(); const my = ++seq;
  if (!q) { ui.results.textContent = ''; return; }
  const rows = await searchRows(q);
  if (my === seq) renderResults(rows);
}

async function onEnter() {
  clearTimeout(debounce);
  const q = ui.search.value.trim(); if (!q) return;
  const rows = await searchRows(q);
  const hit = rows && PL.exactMatch(rows, q);
  if (hit) { addToCart(hit); return; }
  if (rows && !rows.length) {       // an OLD barcode (before the cost code changed)?
    const h = await get('/rest/v1/product_barcode_history?select=product_id&old_barcode=ilike.' + encodeURIComponent(PL.sanitizeSearch(q).replace(/_/g, '\\_')) + '&limit=1');
    if (h.ok && h.data[0]) { const p = await get(PL.buildQuery({ pageSize: 25 }) + '&id=eq.' + h.data[0].product_id); if (p.ok && p.data[0]) { toast('Old barcode: this label should be replaced.', 'error'); addToCart(p.data[0]); return; } }
  }
  renderResults(rows);
}

function addToCart(p) {
  if (p.status !== 'active') return toast(p.name + ' is inactive and cannot be sold.', 'error');
  const have = (cart.lines.find(l => l.product_id === p.id) || { qty: 0 }).qty;
  if (!allowNegative && have + 1 > Number(p.stock)) return toast(Number(p.stock) <= 0 ? p.name + ' is out of stock.' : 'Only ' + PL.fmtQty(p.stock) + ' of ' + p.name + ' in stock.', 'error');
  P.addProduct(cart, p);
  ui.search.value = ''; ui.results.textContent = ''; ++seq;
  renderCart(); renderTotals(); ui.search.focus();
}

/* ---------- manual item: sell a product that was never added ---------- */
async function openManualItem(startName = '') {
  const sR = await get('/rest/v1/settings?select=cost_code_map&id=eq.1');
  if (!sR.ok || !sR.data[0]) return toast('Cannot reach the server. Try again.', 'error');
  const costMap = sR.data[0].cost_code_map;
  const errs = {};
  const box = (key, label, attrs) => {
    const input = el('input', { class: 'input', id: 'm_' + key, autocomplete: 'off', ...attrs });
    errs[key] = el('span', { class: 'error' });
    return { input, node: el('div', { class: 'field' }, el('label', { class: 'label', for: 'm_' + key }, label), input, errs[key]) };
  };
  const name = box('name', 'Product name', { maxlength: 120 });
  const cost = box('cost_code', 'Costing code', { maxlength: 20, class: 'input mono', autocapitalize: 'off', spellcheck: 'false' });
  const qty = box('qty', 'Quantity', { inputmode: 'numeric' });
  const price = box('selling_price', 'Selling price (৳)', { inputmode: 'decimal' });
  name.input.value = startName.slice(0, 120); qty.input.value = '1';
  const msg = el('p', { class: 'error' }, '');
  const m = openModal({ title: 'Add item manually', content: [
    el('p', { class: 'muted' }, 'The item is saved in Products, so you can search it next time.'),
    name.node, cost.node, qty.node, price.node, msg] });
  const add = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save and add to cart');
  const save = async () => {
    Object.values(errs).forEach(e => { e.textContent = ''; }); msg.textContent = '';
    const res = P.validateManualItem({ name: name.input.value, cost_code: cost.input.value, qty: qty.input.value, selling_price: price.input.value }, costMap);
    if (!res.ok) { for (const [k, t] of Object.entries(res.errors)) if (errs[k]) errs[k].textContent = t; return; }
    const v = res.values;
    const found = await searchRows(v.name);
    if (found === null) { msg.textContent = 'Cannot reach the server. Nothing was saved.'; return; }
    const same = found.find(r => String(r.name).trim().toLowerCase() === v.name.toLowerCase());
    if (same && !(await confirmDialog({ title: 'This name already exists', message: `"${same.name}" (code ${same.product_code}) is already in Products. To sell that one, press Cancel and search it. Create another product with the same name?`, confirmText: 'Create new', danger: false }))) return;
    const r = await rpc('create_product', { p_name: v.name, p_cost_code: v.cost_code, p_selling_price: v.selling_price, p_category_id: null, p_opening_stock: v.opening_stock, p_low_stock: null, p_description: null, p_status: 'active' });
    if (!r.ok) { const e = mapDbError(r); if (e.field && errs[e.field]) errs[e.field].textContent = e.message; else msg.textContent = e.message; return; }
    P.addProduct(cart, { ...r.data, stock: v.opening_stock }, v.opening_stock);
    m.close(); ui.search.value = ''; ui.results.textContent = ''; ++seq;
    renderCart(); renderTotals(); toast('Saved and added to cart', 'ok');
  };
  add.addEventListener('click', async () => {
    if (add.disabled) return;
    add.disabled = true;
    try { await save(); } finally { add.disabled = false; }
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), add);
  (startName ? cost : name).input.focus();
}

/* ---------- cart ---------- */
function lineCard(l) {
  const total = el('strong', {}, ''), warn = el('div', { class: 'error' }, '');
  const qty = el('input', { class: 'input', inputmode: 'numeric', 'aria-label': 'Quantity' }); qty.value = l.qty;
  const price = el('input', { class: 'input', inputmode: 'decimal', 'aria-label': 'Unit price' }); price.value = P.money(l.unit_price);
  const disc = el('input', { class: 'input', inputmode: 'decimal', placeholder: '0', 'aria-label': 'Item discount' }); disc.value = l.discount ? P.money(l.discount) : '';
  const refresh = () => {
    total.textContent = taka(P.lineNet(l));
    warn.textContent = !allowNegative && l.qty > l.stock ? 'Only ' + PL.fmtQty(l.stock) + ' in stock.' : (l.discount > P.lineGross(l) ? 'Discount is more than the line amount.' : '');
    renderTotals();
  };
  const setQ = n => { l.qty = Math.max(1, n); qty.value = l.qty; refresh(); };
  qty.addEventListener('change', () => { P.setQty(l, qty.value); qty.value = l.qty; refresh(); });
  price.addEventListener('change', () => { if (!P.setPrice(l, price.value)) price.value = P.money(l.unit_price); refresh(); });
  disc.addEventListener('change', () => { if (!P.setLineDiscount(l, disc.value)) { disc.value = l.discount ? P.money(l.discount) : ''; toast('Enter the discount like 50 or 50.50.', 'error'); } refresh(); });
  const card = el('div', { class: 'list-card' },
    el('div', { class: 'row' }, el('span', { class: 'title' }, l.name), el('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Remove ' + l.name, onclick: () => { P.removeLine(cart, l.product_id); renderCart(); renderTotals(); } }, '✕')),
    el('div', { class: 'muted mono', style: 'font-size:var(--fs-xs)' }, l.code + ' · ' + l.barcode),
    el('div', { class: 'cart-grid' },
      el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Quantity'), el('div', { class: 'stepper' },
        el('button', { class: 'btn btn-sm', type: 'button', onclick: () => setQ(l.qty - 1) }, '−'), qty, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => setQ(l.qty + 1) }, '+'))),
      el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Price (৳)'), price),
      el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Discount (৳)'), disc),
      el('div', { style: 'text-align:right;align-self:end' }, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Line total'), total)),
    warn);
  refresh.call(null);
  return card;
}

function renderCart() {
  ui.cart.textContent = '';
  if (!cart.lines.length) { ui.cart.append(el('div', { class: 'empty' }, el('strong', {}, 'Cart is empty'), 'Scan a barcode or search a product to start.')); return; }
  cart.lines.forEach(l => ui.cart.append(lineCard(l)));
}

/* ---------- customer ---------- */
function renderCustomer() {
  ui.customer.textContent = '';
  const c = cart.customer;
  ui.customer.append(
    el('div', { class: 'row', style: 'display:flex;justify-content:space-between;gap:var(--s3);align-items:center' },
      el('div', {}, el('strong', {}, c ? c.name : 'Walk-in Customer'), c && c.mobile ? el('div', { class: 'muted' }, c.mobile) : null,
        c && c.due !== undefined ? el('div', { class: c.due > 0 ? 'error' : 'muted' }, 'Current due: ' + formatBDT(c.due)) : null),
      el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: openCustomerPicker }, c ? 'Change' : 'Choose'),
        c ? el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { cart.customer = null; renderCustomer(); renderTotals(); } }, 'Walk-in') : null)));
}

async function selectCustomer(c) {
  cart.customer = { id: c.id, name: c.name, mobile: c.mobile };
  renderCustomer(); renderTotals();
  const r = await get('/rest/v1/customer_balances?select=due&customer_id=eq.' + c.id);
  if (r.ok && r.data[0] && cart.customer && cart.customer.id === c.id) { cart.customer.due = Number(r.data[0].due); renderCustomer(); }
}

function openCustomerPicker() {
  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search name or mobile', autocomplete: 'off' });
  const list = el('div', { class: 'results' });
  const name = el('input', { class: 'input', maxlength: 80, placeholder: 'Name' }), mobile = el('input', { class: 'input', inputmode: 'tel', placeholder: 'Mobile (optional)' });
  const err = el('span', { class: 'error' });
  let n = 0;
  const m = openModal({ title: 'Customer', content: [q, list, el('h3', { style: 'margin-top:var(--s4)' }, 'Add new customer'), name, el('div', { style: 'height:var(--s2)' }), mobile, err] });
  async function find() {
    const my = ++n; const s = PL.sanitizeSearch(q.value).replace(/_/g, '\\_');
    const filter = s ? '&or=' + encodeURIComponent(`(name.ilike.*${s}*,mobile.ilike.*${s}*)`) : '';
    const r = await get('/rest/v1/customers?select=id,name,mobile&status=eq.active' + filter + '&order=name.asc&limit=8');
    if (my !== n) return; list.textContent = '';
    if (!r.ok) { list.append(el('div', { class: 'empty', style: 'border:0' }, 'Could not search.')); return; }
    if (!r.data.length) { list.append(el('div', { class: 'empty', style: 'border:0' }, 'No customer found.')); return; }
    r.data.forEach(c => list.append(el('button', { class: 'result-row', type: 'button', onclick: () => { m.close(); selectCustomer(c); } }, el('strong', {}, c.name), el('span', { class: 'muted' }, c.mobile || ''))));
  }
  q.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(find, 250); }); find();
  const add = el('button', { class: 'btn btn-primary', type: 'button' }, 'Add and select');
  add.addEventListener('click', async () => {
    err.textContent = '';
    const nm = name.value.replace(/\s+/g, ' ').trim(); if (!nm) { err.textContent = 'Enter the customer name.'; return; }
    let mob = null; if (mobile.value.trim()) { mob = normalizeBdMobile(mobile.value); if (!mob) { err.textContent = 'Enter a valid Bangladesh mobile number like 01712345678.'; return; } }
    add.disabled = true;
    const token = await getAccessToken();
    const r = await request('/rest/v1/customers', { method: 'POST', body: { name: nm, mobile: mob }, token, headers: { Prefer: 'return=representation' } });
    add.disabled = false;
    if (!r.ok || !r.data || !r.data[0]) { err.textContent = r.networkError ? 'Cannot reach the server.' : (r.error || 'Could not add.'); return; }
    m.close(); selectCustomer(r.data[0]); toast('Customer added', 'ok');
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'), add);
}

/* ---------- totals + payments ---------- */
function renderTotals() {
  const t = P.totals(cart);
  ui.sub.textContent = taka(t.gross);
  ui.lineDisc.textContent = '− ' + taka(t.lineDisc);
  ui.invDisc.textContent = t.discountError ? t.discountError : '− ' + taka(t.invDisc);
  ui.total.textContent = taka(t.total);
  ui.bar.textContent = taka(t.total);
  ui.paid.textContent = taka(t.paid);
  ui.dueLabel.textContent = t.due > 0 ? 'Due' : 'Due';
  ui.due.textContent = taka(Math.max(t.due, 0));
  ui.due.className = t.due > 0 ? 'error' : '';
  ui.change.parentElement.classList.toggle('hidden', t.change <= 0);
  ui.change.textContent = taka(t.change);
  ui.payList.textContent = '';
  cart.payments.forEach((p, i) => ui.payList.append(el('div', { class: 'sum-row' },
    el('span', {}, (P.METHODS.find(([k]) => k === p.method) || [])[1] + (p.reference ? ' · ' + p.reference : '')),
    el('span', {}, el('strong', {}, taka(p.amount)), ' ', el('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Remove payment', onclick: () => { P.removePayment(cart, i); renderTotals(); } }, '✕')))));
}

function showErrors(list) {
  ui.errors.textContent = '';
  list.forEach(e => ui.errors.append(el('p', {}, e)));
  ui.errors.classList.toggle('hidden', !list.length);
  if (list.length) ui.errors.scrollIntoView({ block: 'nearest' });
}

/* ---------- complete ---------- */
async function complete() {
  if (busy) return;
  const v = P.validateSale(cart, { allowNegative });
  if (!v.ok) return showErrors(v.errors);
  showErrors([]); busy = true; ui.done.disabled = true; ui.done.textContent = 'Saving…';
  const r = await rpc('post_sale', { p: P.buildPayload(cart, key, ui.note.value.trim()) });
  busy = false; ui.done.disabled = false; ui.done.textContent = 'Complete sale';
  if (!r.ok) return showErrors([r.networkError ? 'The connection was lost. Press "Complete sale" again: the same sale will not be saved twice.' : (r.error || 'The sale could not be saved.')]);
  showDone(r.data);
}

function showDone(d) {
  resetSale();
  const row = (k, v, cls) => el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, k), el('strong', { class: cls || '' }, v));
  const m = openModal({ title: d.duplicate ? 'Sale was already saved' : 'Sale completed', content: [
    el('p', { class: 'mono', style: 'font-size:var(--fs-lg);margin:0 0 var(--s3)' }, d.invoice_no),
    row('Total', formatBDT(d.total)), row('Paid', formatBDT(d.paid)), row('Due', formatBDT(d.due), d.due > 0 ? 'error' : ''),
    d.change > 0 ? row('Give back to customer', formatBDT(d.change)) : null] });
  const next = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => { m.close(); ui.search.focus(); } }, 'New sale');
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: () => openInvoice(d.sale_id) }, 'Print invoice'), next); next.focus();
}

function resetSale() {
  cart = P.newCart(); key = P.newKey();
  ui.note.value = ''; ui.discMode.value = 'amount'; ui.discValue.value = ''; ui.payAmount.value = ''; ui.payRef.value = '';
  renderCart(); renderCustomer(); renderTotals(); showErrors([]); ui.search.focus();
}

/* ---------- page ---------- */
async function init() {
  const ctx = await boot('pos');
  if (!ctx) return;
  const page = document.querySelector('.page');
  page.textContent = '';
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'New Sale')));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Sales can be saved only while online.'));
  const sR = await get('/rest/v1/settings?select=allow_negative_stock&id=eq.1');
  allowNegative = !!(sR.ok && sR.data[0] && sR.data[0].allow_negative_stock);

  ui.search = el('input', { class: 'input', type: 'search', placeholder: 'Scan barcode or search name / code', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search or scan a product' });
  ui.search.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(onSearchInput, 250); });
  ui.search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });
  ui.results = el('div', {}); ui.cart = el('div', { style: 'margin-top:var(--s3)' });

  ui.customer = el('div', {});
  const cell = () => el('strong', {}, '—');
  ui.sub = cell(); ui.lineDisc = cell(); ui.invDisc = el('strong', {}, '—'); ui.total = el('strong', { class: 'sum-total' }, '—'); ui.paid = cell(); ui.due = cell(); ui.change = cell();
  ui.dueLabel = el('span', {}, 'Due');
  ui.discMode = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Discount type' }, el('option', { value: 'amount' }, '৳'), el('option', { value: 'percent' }, '%'));
  ui.discValue = el('input', { class: 'input', inputmode: 'decimal', placeholder: 'Invoice discount', 'aria-label': 'Invoice discount' });
  const onDisc = () => { cart.discount = { mode: ui.discMode.value, value: ui.discValue.value }; renderTotals(); };
  ui.discMode.addEventListener('change', onDisc); ui.discValue.addEventListener('input', onDisc);

  const chips = el('div', { class: 'chips' }, P.METHODS.map(([k, label]) => el('button', { class: 'btn btn-sm', type: 'button', 'data-m': k, 'aria-pressed': String(k === method), onclick: () => { method = k; chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === method))); ui.payRef.classList.toggle('hidden', method === 'cash'); } }, label)));
  ui.payAmount = el('input', { class: 'input', inputmode: 'decimal', placeholder: 'Amount received', 'aria-label': 'Payment amount' });
  ui.payRef = el('input', { class: 'input hidden', placeholder: 'Reference / transaction ID (optional)', style: 'margin-top:var(--s2)' });
  ui.payList = el('div', { style: 'margin:var(--s2) 0' });
  const full = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { const t = P.totals(cart); ui.payAmount.value = P.money(Math.max(t.total - t.paidIn, 0)); } }, 'Full amount');
  const addPay = el('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => {
    const r = P.addPayment(cart, method, ui.payAmount.value, ui.payRef.value);
    if (!r.ok) return toast(r.error, 'error');
    ui.payAmount.value = ''; ui.payRef.value = ''; renderTotals(); } }, 'Add payment');
  ui.note = el('input', { class: 'input', maxlength: 200, placeholder: 'Note (optional)', 'aria-label': 'Note' });
  ui.errors = el('div', { class: 'alert hidden', role: 'alert' });
  ui.bar = el('strong', { class: 'sum-total' }, '—');
  ui.done = el('button', { class: 'btn btn-primary', type: 'button', onclick: complete }, 'Complete sale');

  const left = el('div', { class: 'card' }, scanField(ui.search, { continuous: true, title: 'Scan items to sell' }),
    el('button', { class: 'btn', type: 'button', style: 'margin-top:var(--s2)', onclick: () => openManualItem() }, '+ Add item manually'), ui.results, ui.cart);
  const right = el('div', { style: 'display:grid;gap:var(--s4)' },
    el('div', { class: 'card' }, el('h3', {}, 'Customer'), ui.customer),
    el('div', { class: 'card' }, el('h3', {}, 'Total'),
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Subtotal'), ui.sub),
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Item discounts'), ui.lineDisc),
      el('div', { class: 'btn-row', style: 'flex-wrap:nowrap;margin:var(--s2) 0' }, ui.discValue, ui.discMode),
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Invoice discount'), ui.invDisc),
      el('div', { class: 'sum-row', style: 'border-top:1px solid var(--border);margin-top:var(--s2);padding-top:var(--s2)' }, el('span', {}, 'Net total'), ui.total)),
    el('div', { class: 'card' }, el('h3', {}, 'Payment'), chips, el('div', { class: 'btn-row', style: 'flex-wrap:nowrap' }, ui.payAmount, full), ui.payRef,
      el('div', { style: 'margin-top:var(--s2)' }, addPay), ui.payList,
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Paid'), ui.paid),
      el('div', { class: 'sum-row' }, ui.dueLabel, ui.due),
      el('div', { class: 'sum-row hidden' }, el('span', { class: 'muted' }, 'Give back (change)'), ui.change)),
    el('div', { class: 'card' }, ui.note));
  page.append(ui.errors, el('div', { class: 'pos' }, left, right), el('div', { class: 'pos-bar' }, el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Total'), ui.bar), ui.done));
  renderCart(); renderCustomer(); renderTotals();
  if (matchMedia('(min-width: 900px)').matches) ui.search.focus();
}
init();
