/*
FILE: public/js/modules/purchase-new.js
PURPOSE: New Purchase screen (purchase-new.html): supplier (search or quick add), date, supplier reference,
         scan/search products, lines (qty, unit cost), optional "set as product cost", discount, payments (partial = due),
         Complete purchase. Saved only by post_purchase() in one transaction (stock in, supplier due, numbering).
         Rules (money in paisa): purchase-logic.js.
STATUS: written (Task 20)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { scanField } from '../core/scanner.js';
import { formatBDT } from '../core/format.js';
import { openVoucher } from '../core/invoice.js';
import { todayDhaka } from './stock-logic.js';
import * as P from './purchase-logic.js';
import * as PL from './products-logic.js';
import { validateSupplier } from './suppliers-logic.js';

let pur = P.newPurchase(), key = P.newKey(), busy = false, method = 'cash', seq = 0, debounce, costMap = {};
const ui = {};
const taka = m => formatBDT(m / 100);
const get = async path => { const token = await getAccessToken(); return request(path, { token }); };

/* ---------- product search ---------- */
async function searchRows(q) { const r = await get(PL.buildQuery({ q, show: 'all', sort: 'name_asc', pageSize: 25 })); return r.ok ? r.data : null; }

function renderResults(rows) {
  ui.results.textContent = '';
  if (rows === null) { ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'Could not search. Check your connection.')); return; }
  if (!rows.length) { ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'No product found. Add it in Products first.')); return; }
  rows.slice(0, 10).forEach(r => ui.results.append(el('button', { class: 'result-row', type: 'button', disabled: r.status !== 'active', onclick: () => addToCart(r) },
    el('span', {}, el('strong', {}, r.name), el('br'), el('span', { class: 'muted mono', style: 'font-size:var(--fs-xs)' }, r.product_code + ' · ' + r.barcode)),
    el('span', { class: 'badge' }, r.status !== 'active' ? 'Inactive' : PL.fmtQty(r.stock) + ' in stock'))));
}
async function onSearchInput() { const q = ui.search.value.trim(); const my = ++seq; if (!q) { ui.results.textContent = ''; return; } const rows = await searchRows(q); if (my === seq) renderResults(rows); }
async function onEnter() {
  clearTimeout(debounce); const q = ui.search.value.trim(); if (!q) return;
  const rows = await searchRows(q); const hit = rows && PL.exactMatch(rows, q);
  if (hit) return addToCart(hit);
  renderResults(rows);
}

async function addToCart(row) {
  if (row.status !== 'active') return toast(row.name + ' is inactive.', 'error');
  const have = pur.lines.find(l => l.product_id === row.id);
  if (have) { have.qty += 1; } else {
    const c = await get(`/rest/v1/products?select=cost_code,purchase_cost&id=eq.${row.id}`);
    const info = c.ok && c.data[0] ? { cost_minor: P.toMinor(c.data[0].purchase_cost), cost_code: c.data[0].cost_code } : {};
    P.addProduct(pur, row, info);
  }
  ui.search.value = ''; ui.results.textContent = ''; ++seq;
  renderCart(); renderTotals(); ui.search.focus();
}

/* ---------- cart ---------- */
function lineCard(l) {
  const total = el('strong', {}, '');
  const qty = el('input', { class: 'input', inputmode: 'numeric', 'aria-label': 'Quantity' }); qty.value = l.qty;
  const cost = el('input', { class: 'input', inputmode: 'decimal', 'aria-label': 'Unit cost' }); cost.value = P.money(l.unit_cost);
  const tick = el('input', { type: 'checkbox', id: 'uc_' + l.product_id }); tick.checked = l.update_cost;
  const tickRow = el('label', { for: 'uc_' + l.product_id, style: 'display:flex;gap:var(--s2);align-items:flex-start;font-size:var(--fs-sm)' }, tick, el('span', {}, ''));
  const refresh = () => {
    total.textContent = taka(P.lineTotal(l));
    const can = P.canUpdateCost(l);
    tickRow.classList.toggle('hidden', !can);
    if (can) tickRow.lastChild.textContent = 'Set as the product’s new cost (' + (l.current_code ? l.current_code + ' → ' : '') + (P.encodeCost(l.unit_cost / 100, costMap) || '?') + '). The barcode does not change.';
    renderTotals();
  };
  tick.addEventListener('change', () => { l.update_cost = tick.checked; refresh(); });
  qty.addEventListener('change', () => { P.setQty(l, qty.value); qty.value = l.qty; refresh(); });
  cost.addEventListener('change', () => { if (!P.setCost(l, cost.value)) cost.value = P.money(l.unit_cost); tick.checked = l.update_cost; refresh(); });
  const card = el('div', { class: 'list-card' },
    el('div', { class: 'row' }, el('span', { class: 'title' }, l.name), el('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Remove ' + l.name, onclick: () => { P.removeLine(pur, l.product_id); renderCart(); renderTotals(); } }, '✕')),
    el('div', { class: 'muted mono', style: 'font-size:var(--fs-xs)' }, l.code + ' · in stock now: ' + PL.fmtQty(l.stock)),
    el('div', { class: 'cart-grid' },
      el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Quantity bought'), qty),
      el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Unit cost (৳)'), cost),
      el('div', { style: 'grid-column:1 / -1;text-align:right' }, el('span', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Line total '), total)),
    tickRow);
  refresh();
  return card;
}
function renderCart() {
  ui.cart.textContent = '';
  if (!pur.lines.length) { ui.cart.append(el('div', { class: 'empty' }, el('strong', {}, 'No products yet'), 'Scan a barcode or search a product you bought.')); return; }
  pur.lines.forEach(l => ui.cart.append(lineCard(l)));
}

/* ---------- supplier ---------- */
function renderSupplier() {
  ui.supplier.textContent = '';
  const s = pur.supplier;
  ui.supplier.append(el('div', { style: 'display:flex;justify-content:space-between;gap:var(--s3);align-items:center' },
    el('div', {}, s ? el('strong', {}, s.name) : el('span', { class: 'error' }, 'No supplier chosen'), s && s.mobile ? el('div', { class: 'muted' }, s.mobile) : null,
      s && s.due !== undefined ? el('div', { class: s.due > 0 ? 'error' : 'muted' }, 'Current payable: ' + formatBDT(s.due)) : null),
    el('button', { class: 'btn btn-sm', type: 'button', onclick: openSupplierPicker }, s ? 'Change' : 'Choose supplier')));
}
async function selectSupplier(s) {
  pur.supplier = { id: s.id, name: s.name, mobile: s.mobile }; renderSupplier();
  const r = await get('/rest/v1/supplier_list?select=due&id=eq.' + s.id);
  if (r.ok && r.data[0] && pur.supplier && pur.supplier.id === s.id) { pur.supplier.due = Number(r.data[0].due); renderSupplier(); }
}
function openSupplierPicker() {
  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search name or phone', autocomplete: 'off' });
  const list = el('div', { class: 'results' });
  const name = el('input', { class: 'input', maxlength: 80, placeholder: 'Name' }), phone = el('input', { class: 'input', inputmode: 'tel', placeholder: 'Phone (optional)' }); const err = el('span', { class: 'error' });
  let n = 0;
  const m = openModal({ title: 'Supplier', content: [q, list, el('h3', { style: 'margin-top:var(--s4)' }, 'Add new supplier'), name, el('div', { style: 'height:var(--s2)' }), phone, err] });
  async function find() {
    const my = ++n; const sx = PL.sanitizeSearch(q.value).replace(/_/g, '\\_');
    const f = sx ? '&or=' + encodeURIComponent(`(name.ilike.*${sx}*,mobile.ilike.*${sx}*)`) : '';
    const r = await get('/rest/v1/suppliers?select=id,name,mobile&status=eq.active' + f + '&order=name.asc&limit=8');
    if (my !== n) return; list.textContent = '';
    if (!r.ok) { list.append(el('div', { class: 'empty', style: 'border:0' }, 'Could not search.')); return; }
    if (!r.data.length) { list.append(el('div', { class: 'empty', style: 'border:0' }, 'No supplier found.')); return; }
    r.data.forEach(s => list.append(el('button', { class: 'result-row', type: 'button', onclick: () => { m.close(); selectSupplier(s); } }, el('strong', {}, s.name), el('span', { class: 'muted' }, s.mobile || ''))));
  }
  q.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(find, 250); }); find();
  const add = el('button', { class: 'btn btn-primary', type: 'button' }, 'Add and select');
  add.addEventListener('click', async () => {
    err.textContent = '';
    const v = validateSupplier({ name: name.value, phone: phone.value }, { mode: 'edit' });
    if (!v.ok) { err.textContent = v.errors.name || v.errors.phone || ''; return; }
    add.disabled = true;
    const r = await rpc('create_supplier', { p_name: v.values.name, p_phone: v.values.phone, p_address: null, p_note: null, p_opening_payable: 0 });
    add.disabled = false;
    if (!r.ok) { err.textContent = r.networkError ? 'Cannot reach the server.' : (r.error || 'Could not add.'); return; }
    m.close(); selectSupplier(r.data); toast('Supplier added', 'ok');
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'), add);
}

/* ---------- totals + payments ---------- */
function renderTotals() {
  const t = P.totals(pur);
  ui.sub.textContent = taka(t.subtotal);
  ui.disc.textContent = t.discountError ? t.discountError : '− ' + taka(t.disc);
  ui.total.textContent = taka(t.total); ui.bar.textContent = taka(t.total);
  ui.paid.textContent = taka(t.paid);
  ui.due.textContent = taka(Math.max(t.due, 0)); ui.due.className = t.due > 0 ? 'error' : '';
  ui.payList.textContent = '';
  pur.payments.forEach((p, i) => ui.payList.append(el('div', { class: 'sum-row' },
    el('span', {}, (P.METHODS.find(([k]) => k === p.method) || [])[1] + (p.reference ? ' · ' + p.reference : '')),
    el('span', {}, el('strong', {}, taka(p.amount)), ' ', el('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'aria-label': 'Remove payment', onclick: () => { P.removePayment(pur, i); renderTotals(); } }, '✕')))));
}
function showErrors(list) { ui.errors.textContent = ''; list.forEach(e => ui.errors.append(el('p', {}, e))); ui.errors.classList.toggle('hidden', !list.length); if (list.length) ui.errors.scrollIntoView({ block: 'nearest' }); }

/* ---------- complete ---------- */
async function complete() {
  if (busy) return;
  pur.date = ui.date.value; pur.reference = ui.ref.value;
  const v = P.validatePurchase(pur);
  if (!v.ok) return showErrors(v.errors);
  showErrors([]); busy = true; ui.done.disabled = true; ui.done.textContent = 'Saving…';
  const r = await rpc('post_purchase', { p: P.buildPayload(pur, key, ui.note.value.trim()) });
  busy = false; ui.done.disabled = false; ui.done.textContent = 'Complete purchase';
  if (!r.ok) return showErrors([r.networkError ? 'The connection was lost. Press "Complete purchase" again: the same purchase will not be saved twice.' : (r.error || 'The purchase could not be saved.')]);
  showDone(r.data);
}
function showDone(d) {
  resetPurchase();
  const row = (k, v, cls) => el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, k), el('strong', { class: cls || '' }, v));
  const m = openModal({ title: d.duplicate ? 'Purchase was already saved' : 'Purchase saved', content: [
    el('p', { class: 'mono', style: 'font-size:var(--fs-lg);margin:0 0 var(--s3)' }, d.purchase_no), row('Total', formatBDT(d.total)), row('Paid', formatBDT(d.paid)), row('Due to supplier', formatBDT(d.due), d.due > 0 ? 'error' : ''),
    d.cost_updated > 0 ? el('p', { class: 'muted' }, d.cost_updated + ' product cost(s) updated.') : null,
    d.cost_skipped > 0 ? el('p', { class: 'error' }, d.cost_skipped + ' cost(s) could not be set (not a whole number, or the mapping has no letter).') : null,
    el('p', { class: 'muted' }, 'Stock was increased.')] });
  const next = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => { m.close(); ui.search.focus(); } }, 'New purchase');
  m.footer.append(el('a', { class: 'btn', href: './purchases.html' }, 'Purchases list'), el('button', { class: 'btn', type: 'button', onclick: () => openVoucher(d.purchase_id) }, 'View voucher'), next); next.focus();
}
function resetPurchase() {
  const sup = pur.supplier; pur = P.newPurchase(); key = P.newKey();
  ui.note.value = ''; ui.ref.value = ''; ui.date.value = todayDhaka(); ui.discMode.value = 'amount'; ui.discValue.value = ''; ui.payAmount.value = ''; ui.payRef.value = '';
  pur.supplier = sup;   // buying again from the same supplier is the common case
  renderCart(); renderSupplier(); renderTotals(); showErrors([]);
}

/* ---------- page ---------- */
async function init() {
  const ctx = await boot('purchases');
  if (!ctx) return;
  const page = document.querySelector('.page'); page.textContent = '';
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'New Purchase'), el('a', { class: 'btn', href: './purchases.html' }, '← Purchases')));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Purchases can be saved only while online.'));
  const sr = await get('/rest/v1/settings?select=cost_code_map&id=eq.1'); costMap = sr.ok && sr.data[0] ? sr.data[0].cost_code_map : {};

  ui.search = el('input', { class: 'input', type: 'search', placeholder: 'Scan barcode or search name / code', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search or scan a product' });
  ui.search.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(onSearchInput, 250); });
  ui.search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });
  ui.results = el('div', {}); ui.cart = el('div', { style: 'margin-top:var(--s3)' });
  ui.supplier = el('div', {});
  ui.date = el('input', { class: 'input', type: 'date', max: todayDhaka(), 'aria-label': 'Purchase date' }); ui.date.value = todayDhaka();
  ui.ref = el('input', { class: 'input', maxlength: 60, placeholder: 'Supplier invoice no. (optional)', 'aria-label': 'Supplier reference' });
  const cell = () => el('strong', {}, '—');
  ui.sub = cell(); ui.disc = cell(); ui.total = el('strong', { class: 'sum-total' }, '—'); ui.paid = cell(); ui.due = cell();
  ui.discMode = el('select', { class: 'select', style: 'width:auto', 'aria-label': 'Discount type' }, el('option', { value: 'amount' }, '৳'), el('option', { value: 'percent' }, '%'));
  ui.discValue = el('input', { class: 'input', inputmode: 'decimal', placeholder: 'Discount', 'aria-label': 'Discount' });
  const onDisc = () => { pur.discount = { mode: ui.discMode.value, value: ui.discValue.value }; renderTotals(); };
  ui.discMode.addEventListener('change', onDisc); ui.discValue.addEventListener('input', onDisc);
  const chips = el('div', { class: 'chips' }, P.METHODS.map(([k, label]) => el('button', { class: 'btn btn-sm', type: 'button', 'data-m': k, 'aria-pressed': String(k === method), onclick: () => { method = k; chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === method))); ui.payRef.classList.toggle('hidden', method === 'cash'); } }, label)));
  ui.payAmount = el('input', { class: 'input', inputmode: 'decimal', placeholder: 'Amount paid now', 'aria-label': 'Payment amount' });
  ui.payRef = el('input', { class: 'input hidden', placeholder: 'Reference / transaction ID (optional)', style: 'margin-top:var(--s2)' });
  ui.payList = el('div', { style: 'margin:var(--s2) 0' });
  const full = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { const t = P.totals(pur); ui.payAmount.value = P.money(Math.max(t.total - t.paid, 0)); } }, 'Full amount');
  const addPay = el('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => { const r = P.addPayment(pur, method, ui.payAmount.value, ui.payRef.value); if (!r.ok) return toast(r.error, 'error'); ui.payAmount.value = ''; ui.payRef.value = ''; renderTotals(); } }, 'Add payment');
  ui.note = el('input', { class: 'input', maxlength: 200, placeholder: 'Note (optional)', 'aria-label': 'Note' });
  ui.errors = el('div', { class: 'alert hidden', role: 'alert' });
  ui.bar = el('strong', { class: 'sum-total' }, '—');
  ui.done = el('button', { class: 'btn btn-primary', type: 'button', onclick: complete }, 'Complete purchase');

  const left = el('div', { class: 'card' }, scanField(ui.search, { continuous: true, title: 'Scan items you bought' }), ui.results, ui.cart);
  const right = el('div', { style: 'display:grid;gap:var(--s4)' },
    el('div', { class: 'card' }, el('h3', {}, 'Supplier'), ui.supplier, el('div', { class: 'cart-grid', style: 'margin-top:var(--s3)' }, el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Date'), ui.date), el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Reference'), ui.ref))),
    el('div', { class: 'card' }, el('h3', {}, 'Total'), el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Subtotal'), ui.sub),
      el('div', { class: 'btn-row', style: 'flex-wrap:nowrap;margin:var(--s2) 0' }, ui.discValue, ui.discMode), el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Discount'), ui.disc),
      el('div', { class: 'sum-row', style: 'border-top:1px solid var(--border);margin-top:var(--s2);padding-top:var(--s2)' }, el('span', {}, 'Net total'), ui.total)),
    el('div', { class: 'card' }, el('h3', {}, 'Payment to supplier'), chips, el('div', { class: 'btn-row', style: 'flex-wrap:nowrap' }, ui.payAmount, full), ui.payRef, el('div', { style: 'margin-top:var(--s2)' }, addPay), ui.payList,
      el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Paid'), ui.paid), el('div', { class: 'sum-row' }, el('span', {}, 'Due to supplier'), ui.due)),
    el('div', { class: 'card' }, ui.note));
  page.append(ui.errors, el('div', { class: 'pos' }, left, right), el('div', { class: 'pos-bar' }, el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Total'), ui.bar), ui.done));
  renderCart(); renderSupplier(); renderTotals();
  if (matchMedia('(min-width: 900px)').matches) ui.search.focus();
}
init();
