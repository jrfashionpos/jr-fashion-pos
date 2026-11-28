/*
FILE: public/js/modules/purchase-form.js
PURPOSE: New Purchase: scan/search products -> qty + cost price -> supplier -> discount -> payments -> Save.
         Saved only by the database function post_purchase() (stock +, payment, supplier due, optional new cost,
         audit) in one transaction; a retry cannot save it twice. Rules: purchase-logic.js.
STATUS: written (Task 20)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { scanField } from '../core/scanner.js';
import { formatBDT } from '../core/format.js';
import { todayDhaka } from './stock-logic.js';
import { newKey } from './pos-logic.js';
import { openSupplierForm } from './supplier-form.js';
import * as P from './purchase-logic.js';
import * as PL from './products-logic.js';

let cart = P.newPurchase(), key = newKey(), busy = false, method = 'cash', seq = 0, debounce;
const ui = {};
const taka = m => formatBDT(m / 100);
const get = async path => { const token = await getAccessToken(); return request(path, { token }); };

/* ---------- product search ---------- */
async function searchRows(q) { const r = await get(PL.buildQuery({ q, show: 'active', sort: 'name_asc', pageSize: 25 })); return r.ok ? r.data : null; }
function renderResults(rows) {
  ui.results.textContent = '';
  if (rows === null) return ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'Could not search. Check your connection.'));
  if (!rows.length) return ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'No active product found.'));
  rows.slice(0, 10).forEach(r => ui.results.append(el('button', { class: 'result-row', type: 'button', onclick: () => addToCart(r) },
    el('span', {}, el('strong', {}, r.name), el('br'), el('span', { class: 'muted mono', style: 'font-size:var(--fs-xs)' }, r.product_code + ' · ' + r.barcode)),
    el('span', { class: 'muted' }, PL.fmtQty(r.stock) + ' in stock'))));
}
async function onSearchInput() { const q = ui.search.value.trim(), my = ++seq; if (!q) { ui.results.textContent = ''; return; } const rows = await searchRows(q); if (my === seq) renderResults(rows); }
async function onEnter() {
  clearTimeout(debounce); const q = ui.search.value.trim(); if (!q) return;
  const rows = await searchRows(q); const hit = rows && PL.exactMatch(rows, q);
  if (hit) return addToCart(hit);
  renderResults(rows);
}
async function addToCart(prod) {
  const line = P.addProduct(cart, prod);
  ui.search.value = ''; ui.results.textContent = ''; ++seq;
  renderLines(); renderTotals(); ui.search.focus();
  if (!line.costCode) { const r = await get('/rest/v1/products?select=cost_code&id=eq.' + prod.id); if (r.ok && r.data[0]) { line.costCode = r.data[0].cost_code; renderLines(); } }
}

/* ---------- lines ---------- */
function lineCard(l) {
  const total = el('strong', {}, '');
  const qty = el('input', { class: 'input', inputmode: 'numeric', 'aria-label': 'Quantity' }); qty.value = l.qty;
  const cost = el('input', { class: 'input', inputmode: 'decimal', placeholder: '0', 'aria-label': 'Cost price' }); cost.value = l.unit_cost ? PL.fmtQty(l.unit_cost / 100) : '';
  const refresh = () => { total.textContent = taka(P.lineTotal(l)); renderTotals(); };
  const setQ = n => { l.qty = Math.max(1, n); qty.value = l.qty; refresh(); };
  qty.addEventListener('change', () => { P.setQty(l, qty.value); qty.value = l.qty; refresh(); });
  cost.addEventListener('change', () => { if (!P.setCost(l, cost.value)) { cost.value = l.unit_cost ? String(l.unit_cost / 100) : ''; toast('Enter the cost like 450 or 450.50.', 'error'); } refresh(); });
  const card = el('div', { class: 'list-card' },
    el('div', { class: 'row' }, el('span', { class: 'title' }, l.name), el('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Remove ' + l.name, onclick: () => { P.removeLine(cart, l.product_id); renderLines(); renderTotals(); } }, '✕')),
    el('div', { class: 'muted mono', style: 'font-size:var(--fs-xs)' }, l.code + (l.costCode ? ' · current cost code ' + l.costCode : '')),
    el('div', { class: 'cart-grid' },
      el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Quantity'), el('div', { class: 'stepper' },
        el('button', { class: 'btn btn-sm', type: 'button', onclick: () => setQ(l.qty - 1) }, '−'), qty, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => setQ(l.qty + 1) }, '+'))),
      el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Cost price each (৳)'), cost),
      el('div', {}), el('div', { style: 'text-align:right;align-self:end' }, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Line total'), total)));
  total.textContent = taka(P.lineTotal(l));
  return card;
}
function renderLines() {
  ui.lines.textContent = '';
  if (!cart.lines.length) return ui.lines.append(el('div', { class: 'empty' }, el('strong', {}, 'No products yet'), 'Scan a barcode or search to add the products you bought.'));
  cart.lines.forEach(l => ui.lines.append(lineCard(l)));
}

/* ---------- supplier ---------- */
function renderSupplier() {
  ui.supplier.textContent = '';
  const s = cart.supplier;
  ui.supplier.append(el('div', { style: 'display:flex;justify-content:space-between;gap:var(--s3);align-items:center' },
    el('div', {}, el('strong', {}, s ? s.name : 'Walk-in supplier'), s && s.mobile ? el('div', { class: 'muted' }, s.mobile) : null),
    el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: openSupplierPicker }, s ? 'Change' : 'Choose'),
      s ? el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { cart.supplier = null; renderSupplier(); renderTotals(); } }, 'Walk-in') : null)));
}
function openSupplierPicker() {
  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search name or phone', autocomplete: 'off' });
  const list = el('div', { class: 'results' }); let n = 0;
  const m = openModal({ title: 'Supplier', content: [q, list] });
  async function find() {
    const my = ++n; const s = PL.sanitizeSearch(q.value).replace(/_/g, '\\_');
    const filter = s ? '&or=' + encodeURIComponent(`(name.ilike.*${s}*,mobile.ilike.*${s}*)`) : '';
    const r = await get('/rest/v1/suppliers?select=id,name,mobile&status=eq.active' + filter + '&order=name.asc&limit=8');
    if (my !== n) return; list.textContent = '';
    if (!r.ok || !r.data.length) { list.append(el('div', { class: 'empty', style: 'border:0' }, r.ok ? 'No supplier found.' : 'Could not search.')); return; }
    r.data.forEach(sp => list.append(el('button', { class: 'result-row', type: 'button', onclick: () => { cart.supplier = sp; m.close(); renderSupplier(); renderTotals(); } }, el('strong', {}, sp.name), el('span', { class: 'muted' }, sp.mobile || ''))));
  }
  q.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(find, 250); }); find();
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'),
    el('button', { class: 'btn btn-primary', type: 'button', onclick: () => { m.close(); openSupplierForm({ onSaved: sp => { cart.supplier = { id: sp.id, name: sp.name, mobile: sp.mobile }; renderSupplier(); renderTotals(); } }); } }, '+ New supplier'));
}

/* ---------- totals + payments ---------- */
function renderTotals() {
  const t = P.totals(cart);
  ui.sub.textContent = taka(t.subtotal); ui.disc.textContent = t.discountError || '− ' + taka(t.discount); ui.total.textContent = taka(t.total); ui.bar.textContent = taka(t.total);
  ui.paid.textContent = taka(t.paid); ui.due.textContent = taka(Math.max(t.due, 0)); ui.due.className = t.due > 0 ? 'error' : '';
  ui.payList.textContent = '';
  cart.payments.forEach((p, i) => ui.payList.append(el('div', { class: 'sum-row' }, el('span', {}, (P.METHODS.find(([k]) => k === p.method) || [])[1] + (p.reference ? ' · ' + p.reference : '')),
    el('span', {}, el('strong', {}, taka(p.amount)), ' ', el('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Remove payment', onclick: () => { P.removePayment(cart, i); renderTotals(); } }, '✕')))));
}
function showErrors(list) { ui.errors.textContent = ''; list.forEach(e => ui.errors.append(el('p', {}, e))); ui.errors.classList.toggle('hidden', !list.length); if (list.length) ui.errors.scrollIntoView({ block: 'nearest' }); }

/* ---------- save ---------- */
async function save() {
  if (busy) return;
  cart.reference = ui.ref.value; cart.date = ui.date.value; cart.updateCost = ui.updateCost.checked;
  const v = P.validatePurchase(cart, { today: todayDhaka() });
  if (!v.ok) return showErrors(v.errors);
  showErrors([]); busy = true; ui.done.disabled = true; ui.done.textContent = 'Saving…';
  const r = await rpc('post_purchase', { p: P.buildPayload(cart, key, ui.note.value.trim()) });
  busy = false; ui.done.disabled = false; ui.done.textContent = 'Save purchase';
  if (!r.ok) return showErrors([r.networkError ? 'The connection was lost. Press "Save purchase" again: the same purchase will not be saved twice.' : (r.error || 'The purchase could not be saved.')]);
  showDone(r.data);
}
function showDone(d) {
  resetForm();
  const row = (k, v, c) => el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, k), el('strong', { class: c || '' }, v));
  const m = openModal({ title: d.duplicate ? 'Purchase was already saved' : 'Purchase saved', content: [
    el('p', { class: 'mono', style: 'font-size:var(--fs-lg);margin:0 0 var(--s3)' }, d.purchase_no),
    row('Total', formatBDT(d.total)), row('Paid', formatBDT(d.paid)), row('Due to supplier', formatBDT(d.due), d.due > 0 ? 'error' : ''),
    d.cost_updates > 0 ? el('p', { class: 'muted' }, 'Cost updated for ' + d.cost_updates + ' product' + (d.cost_updates === 1 ? '' : 's') + '. Their barcodes were not changed.') : null] });
  const next = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => { m.close(); ui.search.focus(); } }, 'New purchase');
  m.footer.append(el('a', { class: 'btn', href: './purchases.html' }, 'Purchase list'), next); next.focus();
}
function resetForm() {
  cart = P.newPurchase(); key = newKey();
  ui.note.value = ''; ui.ref.value = ''; ui.date.value = ''; ui.discMode.value = 'amount'; ui.discValue.value = ''; ui.payAmount.value = ''; ui.payRef.value = ''; ui.updateCost.checked = true;
  renderLines(); renderSupplier(); renderTotals(); showErrors([]);
}

/* ---------- page ---------- */
async function init() {
  const ctx = await boot('purchases');
  if (!ctx) return;
  const page = document.querySelector('.page'); page.textContent = '';
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'New Purchase'), el('a', { class: 'btn', href: './purchases.html' }, '← Purchases')));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Purchases can be saved only while online.'));

  ui.search = el('input', { class: 'input', type: 'search', placeholder: 'Scan barcode or search the product you bought', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search or scan a product' });
  ui.search.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(onSearchInput, 250); });
  ui.search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });
  ui.results = el('div', {}); ui.lines = el('div', { style: 'margin-top:var(--s3)' }); ui.supplier = el('div', {});
  ui.date = el('input', { class: 'input', type: 'date', max: todayDhaka(), 'aria-label': 'Purchase date' });
  ui.ref = el('input', { class: 'input', maxlength: 60, placeholder: 'Supplier invoice / reference (optional)', 'aria-label': 'Reference' });
  ui.note = el('input', { class: 'input', maxlength: 200, placeholder: 'Note (optional)', 'aria-label': 'Note' });
  ui.updateCost = el('input', { type: 'checkbox', id: 'upd' }); ui.updateCost.checked = true;
  const cell = () => el('strong', {}, '—');
  ui.sub = cell(); ui.disc = cell(); ui.total = el('strong', { class: 'sum-total' }, '—'); ui.paid = cell(); ui.due = cell(); ui.bar = el('strong', { class: 'sum-total' }, '—');
  ui.discMode = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Discount type' }, el('option', { value: 'amount' }, '৳'), el('option', { value: 'percent' }, '%'));
  ui.discValue = el('input', { class: 'input', inputmode: 'decimal', placeholder: 'Discount', 'aria-label': 'Discount' });
  const onDisc = () => { cart.discount = { mode: ui.discMode.value, value: ui.discValue.value }; renderTotals(); };
  ui.discMode.addEventListener('change', onDisc); ui.discValue.addEventListener('input', onDisc);
  const chips = el('div', { class: 'chips' }, P.METHODS.map(([k, label]) => el('button', { class: 'btn btn-sm', type: 'button', 'data-m': k, 'aria-pressed': String(k === method), onclick: () => { method = k; chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === method))); ui.payRef.classList.toggle('hidden', method === 'cash'); } }, label)));
  ui.payAmount = el('input', { class: 'input', inputmode: 'decimal', placeholder: 'Amount paid', 'aria-label': 'Payment amount' });
  ui.payRef = el('input', { class: 'input hidden', placeholder: 'Reference / transaction ID (optional)', style: 'margin-top:var(--s2)' });
  ui.payList = el('div', { style: 'margin:var(--s2) 0' });
  const full = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { const t = P.totals(cart); ui.payAmount.value = String(Math.max(t.total - t.paid, 0) / 100); } }, 'Full amount');
  const addPay = el('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => { const r = P.addPayment(cart, method, ui.payAmount.value, ui.payRef.value); if (!r.ok) return toast(r.error, 'error'); ui.payAmount.value = ''; ui.payRef.value = ''; renderTotals(); } }, 'Add payment');
  ui.errors = el('div', { class: 'alert hidden', role: 'alert' });
  ui.done = el('button', { class: 'btn btn-primary', type: 'button', onclick: save }, 'Save purchase');

  const left = el('div', { class: 'card' }, scanField(ui.search, { continuous: true, title: 'Scan items you bought' }), ui.results, ui.lines);
  const right = el('div', { style: 'display:grid;gap:var(--s4)' },
    el('div', { class: 'card' }, el('h3', {}, 'Supplier'), ui.supplier, el('div', { class: 'form-row cols-2', style: 'margin-top:var(--s3)' }, el('div', { class: 'field' }, el('label', { class: 'label' }, 'Date (empty = today)'), ui.date), el('div', { class: 'field' }, el('label', { class: 'label' }, 'Reference'), ui.ref))),
    el('div', { class: 'card' }, el('h3', {}, 'Total'), el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Subtotal'), ui.sub),
      el('div', { class: 'btn-row', style: 'flex-wrap:nowrap;margin:var(--s2) 0' }, ui.discValue, ui.discMode), el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Discount'), ui.disc),
      el('div', { class: 'sum-row', style: 'border-top:1px solid var(--border);margin-top:var(--s2);padding-top:var(--s2)' }, el('span', {}, 'Total'), ui.total)),
    el('div', { class: 'card' }, el('h3', {}, 'Payment to supplier'), chips, el('div', { class: 'btn-row', style: 'flex-wrap:nowrap' }, ui.payAmount, full), ui.payRef, el('div', { style: 'margin-top:var(--s2)' }, addPay), ui.payList,
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Paid'), ui.paid), el('div', { class: 'sum-row' }, el('span', {}, 'Due to supplier'), ui.due)),
    el('div', { class: 'card' }, el('label', { for: 'upd', style: 'display:flex;gap:var(--s2);align-items:flex-start;margin-bottom:var(--s3)' }, ui.updateCost,
      el('span', {}, 'Use these prices as the new cost of the products (profit uses the new cost; the cost code letters are updated; barcodes stay the same).')), ui.note));
  page.append(ui.errors, el('div', { class: 'pos' }, left, right), el('div', { class: 'pos-bar' }, el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Total'), ui.bar), ui.done));
  renderLines(); renderSupplier(); renderTotals();
  if (matchMedia('(min-width: 900px)').matches) ui.search.focus();
}
init();
