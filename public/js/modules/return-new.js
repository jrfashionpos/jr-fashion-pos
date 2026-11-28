/*
FILE: public/js/modules/return-new.js
PURPOSE: New Return screen (return-new.html, or return-new.html?sale=<id> from a sale): find the invoice, say how many of each
         item come back and in what condition, then settle: reduce the customer's due and/or refund. Saved only by
         post_return() (one transaction; never more than sold minus already returned). Rules: returns-logic.js.
STATUS: written (Task 22)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { formatBDT, formatDateTime } from '../core/format.js';
import { openReturn } from '../core/invoice.js';
import { sanitizeSearch } from './products-logic.js';
import { todayDhaka } from './stock-logic.js';
import * as R from './returns-logic.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let ret = R.newReturn(), key = R.newKey(), busy = false, seq = 0, debounce;
const ui = {};
const taka = m => formatBDT(m / 100);
const get = async path => { const token = await getAccessToken(); return request(path, { token }); };

/* ---------- find the invoice ---------- */
async function findSales(q) {
  const s = sanitizeSearch(q).replace(/_/g, '\\_');
  const f = s ? '&or=' + encodeURIComponent(`(invoice_no.ilike.*${s}*,customer_name.ilike.*${s}*)`) : '';
  const r = await get('/rest/v1/sales?select=id,invoice_no,created_at,customer_id,customer_name,total,due&status=eq.completed' + f + '&order=created_at.desc&limit=10');
  return r.ok ? r.data : null;
}
function renderResults(rows) {
  ui.results.textContent = '';
  if (rows === null) return ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'Could not search. Check your connection.'));
  if (!rows.length) return ui.results.append(el('div', { class: 'empty', style: 'border:0' }, 'No invoice found.'));
  rows.forEach(s => ui.results.append(el('button', { class: 'result-row', type: 'button', onclick: () => chooseSale(s.id) },
    el('span', {}, el('strong', { class: 'mono' }, s.invoice_no), el('br'), el('span', { class: 'muted', style: 'font-size:var(--fs-xs)' }, s.customer_name + ' · ' + formatDateTime(s.created_at))),
    el('strong', {}, formatBDT(s.total)))));
}
async function onSearch() { const my = ++seq; const rows = await findSales(ui.search.value); if (my === seq) renderResults(rows); }

async function chooseSale(id) {
  if (!UUID.test(id)) return;
  const [s, items, prior] = await Promise.all([
    get(`/rest/v1/sales?select=id,invoice_no,created_at,customer_id,customer_name,total,due,status&id=eq.${id}`),
    get(`/rest/v1/sale_item_returns?select=id,line_no,product_id,product_name,qty,unit_price,discount,line_total,returned,returnable&sale_id=eq.${id}`),
    get(`/rest/v1/returns?select=due_adjustment&sale_id=eq.${id}&status=eq.completed`),
  ]);
  if (!s.ok || !s.data[0] || !items.ok) return toast('Could not load that invoice.', 'error');
  if (s.data[0].status !== 'completed') return toast('That sale is cancelled: nothing can be returned from it.', 'error');
  ret = R.startReturn(s.data[0], items.data);
  ret.priorAdjusted = prior.ok ? prior.data.reduce((a, x) => a + Number(x.due_adjustment), 0) : 0;
  ret.date = ''; ret.method = 'cash';
  if (s.data[0].customer_id) { const c = await get('/rest/v1/customer_list?select=due&id=eq.' + s.data[0].customer_id); ret.customerDue = c.ok && c.data[0] ? Number(c.data[0].due) : 0; }
  key = R.newKey(); showErrors([]);
  renderAll();
}

/* ---------- items ---------- */
function lineCard(l) {
  const value = el('strong', {}, '');
  const qty = el('input', { class: 'input', inputmode: 'numeric', 'aria-label': 'Quantity to return', disabled: l.returnable <= 0 }); qty.value = l.qty;
  const cond = el('select', { class: 'select', 'aria-label': 'Condition', disabled: l.returnable <= 0 }, Object.entries(R.CONDITIONS).map(([k, t]) => el('option', { value: k }, t))); cond.value = l.condition;
  const refresh = () => { value.textContent = l.qty ? taka(R.lineValue(ret, l)) : '—'; renderSettlement(); };
  qty.addEventListener('change', () => { R.setQty(l, qty.value); qty.value = l.qty; ret.adjustment = ''; autoAdjust(); refresh(); });
  cond.addEventListener('change', () => { l.condition = cond.value; });
  refresh();
  return el('div', { class: 'list-card' },
    el('div', { class: 'row' }, el('span', { class: 'title' }, l.name), el('span', { class: 'muted' }, taka(l.unit_price) + ' each')),
    el('div', { class: 'row muted' }, el('span', {}, 'Sold ' + l.sold + (l.returned ? ' · already returned ' + l.returned : '')), el('strong', {}, l.returnable > 0 ? 'Can return ' + l.returnable : 'Nothing left to return')),
    el('div', { class: 'cart-grid' }, el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Return how many'), qty), el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Condition'), cond)),
    el('div', { style: 'text-align:right' }, el('span', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Value '), value));
}

/* ---------- settlement ---------- */
function autoAdjust() { if (!ret.adjustment.trim()) ui.adj.value = ''; const sug = R.suggestAdjustment(ret); ui.adj.placeholder = sug ? R.money(sug) : '0'; }
function renderSettlement() {
  if (!ui.value) return;
  const s = R.settlement(ret);
  const typed = ret.adjustment.trim() !== '';
  const eff = typed ? s : { ...s, adj: R.suggestAdjustment(ret), refund: s.value - R.suggestAdjustment(ret) };
  ui.value.textContent = taka(s.value);
  ui.refundAmt.textContent = taka(Math.max(eff.refund, 0));
  ui.customerDue.textContent = ret.sale && ret.sale.customer_id ? 'Customer’s current due: ' + formatBDT(ret.customerDue) : 'Walk-in sale: no due to reduce.';
  ui.bar.textContent = taka(s.value);
  ui.methodRow.classList.toggle('hidden', !(eff.refund > 0));
}
// If the owner leaves the box empty we use the suggestion
const effectiveAdjustment = () => (ret.adjustment.trim() ? ret.adjustment : (R.suggestAdjustment(ret) ? R.money(R.suggestAdjustment(ret)) : ''));

function showErrors(list) { ui.errors.textContent = ''; list.forEach(e => ui.errors.append(el('p', {}, e))); ui.errors.classList.toggle('hidden', !list.length); if (list.length) ui.errors.scrollIntoView({ block: 'nearest' }); }

async function complete() {
  if (busy || !ret.sale) return;
  ret.reason = ui.reason.value; ret.note = ui.note.value; ret.date = ui.date.value; ret.method = ui.method.value;
  const typed = ret.adjustment; ret.adjustment = effectiveAdjustment();
  const v = R.validateReturn(ret, { today: todayDhaka() });
  if (!v.ok) { ret.adjustment = typed; return showErrors(v.errors); }
  showErrors([]); busy = true; ui.done.disabled = true; ui.done.textContent = 'Saving…';
  const r = await rpc('post_return', { p: R.buildPayload(ret, key) });
  busy = false; ui.done.disabled = false; ui.done.textContent = 'Complete return';
  if (!r.ok) { ret.adjustment = typed; return showErrors([r.networkError ? 'The connection was lost. Press "Complete return" again: the same return will not be saved twice.' : (r.error || 'The return could not be saved.')]); }
  showDone(r.data);
}

function showDone(d) {
  const row = (k, v, cls) => el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, k), el('strong', { class: cls || '' }, v));
  const label = { cash: 'cash', bkash: 'bKash', nagad: 'Nagad', card: 'card', bank: 'bank', other: 'other' }[d.refund_method] || '';
  const m = openModal({ title: d.duplicate ? 'Return was already saved' : 'Return saved', content: [
    el('p', { class: 'mono', style: 'font-size:var(--fs-lg);margin:0 0 var(--s3)' }, d.return_no), row('Return value', formatBDT(d.total)),
    d.due_adjustment > 0 ? row('Taken off the customer’s due', formatBDT(d.due_adjustment)) : null,
    d.refund > 0 ? row('Give back to the customer' + (label ? ' (' + label + ')' : ''), formatBDT(d.refund), 'error') : null,
    el('p', { class: 'muted' }, 'Sellable items went back into stock. Damaged items were recorded but are not sellable.')] });
  m.footer.append(el('a', { class: 'btn', href: './returns.html' }, 'Returns list'), el('button', { class: 'btn', type: 'button', onclick: () => openReturn(d.return_id) }, 'Print receipt'),
    el('button', { class: 'btn btn-primary', type: 'button', onclick: () => { m.close(); ret = R.newReturn(); key = R.newKey(); renderAll(); } }, 'New return'));
}

/* ---------- page ---------- */
function renderAll() {
  ui.pick.classList.toggle('hidden', !!ret.sale);
  ui.work.classList.toggle('hidden', !ret.sale);
  if (ui.barBox) ui.barBox.classList.toggle('hidden', !ret.sale);
  if (!ret.sale) { ui.search.focus(); return; }
  ui.head.textContent = '';
  ui.head.append(el('div', { class: 'sum-row' }, el('strong', { class: 'mono' }, ret.sale.invoice_no), el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { ret = R.newReturn(); renderAll(); } }, 'Change invoice')),
    el('div', { class: 'muted' }, ret.sale.customer_name + ' · ' + formatDateTime(ret.sale.created_at) + ' · total ' + formatBDT(ret.sale.total)));
  ui.lines.textContent = '';
  ret.lines.forEach(l => ui.lines.append(lineCard(l)));
  ui.adj.value = ''; ui.reason.value = ''; ui.note.value = ''; ui.date.value = todayDhaka(); ui.method.value = 'cash';
  autoAdjust(); renderSettlement();
}

async function init() {
  const ctx = await boot('returns');
  if (!ctx) return;
  const page = document.querySelector('.page'); page.textContent = '';
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'New Return'), el('a', { class: 'btn', href: './returns.html' }, '← Returns')));
  if (ctx.offline) return page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Returns can be saved only while online.'));

  ui.search = el('input', { class: 'input', type: 'search', placeholder: 'Invoice number or customer name', autocomplete: 'off', 'aria-label': 'Find the invoice' });
  ui.search.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(onSearch, 250); });
  ui.results = el('div', { class: 'results' });
  ui.pick = el('div', { class: 'card' }, el('h3', {}, 'Which invoice is the customer returning from?'), ui.search, ui.results);

  ui.head = el('div', {}); ui.lines = el('div', { style: 'margin-top:var(--s3)' });
  ui.value = el('strong', { class: 'sum-total' }, '—'); ui.refundAmt = el('strong', {}, '—'); ui.customerDue = el('p', { class: 'muted' }, '');
  ui.adj = el('input', { class: 'input', inputmode: 'decimal', placeholder: '0', 'aria-label': 'Reduce the due by' });
  ui.method = el('select', { class: 'select', 'aria-label': 'Refund method' }, R.METHODS.map(([k, t]) => el('option', { value: k }, t)));
  ui.methodRow = el('div', { class: 'field' }, el('label', { class: 'label' }, 'Refund paid by'), ui.method);
  ui.reason = el('select', { class: 'select', 'aria-label': 'Reason' }, el('option', { value: '' }, 'Choose a reason…'), R.REASONS.map(x => el('option', { value: x }, x)));
  ui.note = el('input', { class: 'input', maxlength: 150, placeholder: 'Note (optional)' });
  ui.date = el('input', { class: 'input', type: 'date', max: todayDhaka(), 'aria-label': 'Return date' });
  ui.adj.addEventListener('input', () => { ret.adjustment = ui.adj.value; renderSettlement(); });
  ui.errors = el('div', { class: 'alert hidden', role: 'alert' });
  ui.bar = el('strong', { class: 'sum-total' }, '—');
  ui.done = el('button', { class: 'btn btn-primary', type: 'button', onclick: complete }, 'Complete return');

  const settle = el('div', { class: 'card' }, el('h3', {}, 'Settle'),
    el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Return value'), ui.value), ui.customerDue,
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Take off the customer’s due'), ui.adj, el('span', { class: 'help' }, 'Leave empty to use the suggested amount (shown in the box).')),
    el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, 'Money to give back'), ui.refundAmt), ui.methodRow);
  ui.work = el('div', { class: 'pos hidden' },
    el('div', { class: 'card' }, ui.head, ui.lines),
    el('div', { style: 'display:grid;gap:var(--s4)' }, settle,
      el('div', { class: 'card' }, el('div', { class: 'field' }, el('label', { class: 'label' }, 'Reason'), ui.reason), el('div', { class: 'field' }, el('label', { class: 'label' }, 'Note'), ui.note), el('div', { class: 'field' }, el('label', { class: 'label' }, 'Date'), ui.date))));
  const bar = el('div', { class: 'pos-bar hidden' }, el('div', {}, el('div', { class: 'muted', style: 'font-size:var(--fs-xs)' }, 'Return value'), ui.bar), ui.done);
  ui.barBox = bar;
  page.append(ui.errors, ui.pick, ui.work, bar);
  const pre = new URLSearchParams(location.search).get('sale');
  if (pre && UUID.test(pre)) await chooseSale(pre); else { renderAll(); onSearch(); }
}
init();
