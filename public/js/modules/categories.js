/*
FILE: public/js/modules/categories.js
PURPOSE: Categories page: list (search, status filter), add, edit, activate/deactivate, safe delete
         (products are moved, never deleted), Export PDF. Text only - no images.
STATUS: written (Task 8)
*/
import { boot } from '../core/app.js';
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog, openModal } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { validateCategory, productCount, filterCategories, friendlyDbError, filterSummary } from './categories-logic.js';

let all = [];
let shopName = '';
const view = { q: '', status: 'all' };
let listBox, countText;

async function load() {
  const token = await getAccessToken();
  const r = await request('/rest/v1/categories?select=id,name,description,status,created_at,products(count)&order=name.asc', { token });
  if (!r.ok) return { error: r.networkError ? 'Cannot reach the server.' : (r.error || 'Could not load categories.') };
  all = r.data || [];
  return {};
}

async function write(method, path, body) {
  const token = await getAccessToken();
  return request(path, { method, body, token, headers: { Prefer: 'return=representation' } });
}

async function refresh(msg) {
  const r = await load();
  if (r.error) toast(r.error, 'error'); else if (msg) toast(msg, 'ok');
  render();
}

/* ---------- list ---------- */
function statusBadge(c) { return el('span', { class: 'badge ' + (c.status === 'active' ? 'badge-ok' : '') }, c.status === 'active' ? 'Active' : 'Inactive'); }

function actions(c) {
  return el('div', { class: 'actions btn-row' },
    el('button', { class: 'btn btn-sm', onclick: () => openForm(c) }, 'Edit'),
    el('button', { class: 'btn btn-sm', onclick: () => toggle(c) }, c.status === 'active' ? 'Deactivate' : 'Activate'),
    el('button', { class: 'btn btn-sm btn-danger', onclick: () => onDelete(c) }, 'Delete'));
}

function render() {
  const list = filterCategories(all, view);
  countText.textContent = list.length === all.length ? `${all.length} categor${all.length === 1 ? 'y' : 'ies'}` : `${list.length} of ${all.length} categories`;
  listBox.textContent = '';
  if (!all.length) {
    listBox.append(el('div', { class: 'empty' }, el('strong', {}, 'No categories yet'), 'Add your first category to organise products.'));
    return;
  }
  if (!list.length) { listBox.append(el('div', { class: 'empty' }, el('strong', {}, 'No categories match'), 'Try a different search or status.')); return; }

  const table = el('div', { class: 'only-desktop' }, el('div', { class: 'table-wrap' }, el('table', { class: 'table' },
    el('thead', {}, el('tr', {}, el('th', {}, 'Category'), el('th', { class: 'num' }, 'Products'), el('th', {}, 'Status'), el('th', {}, 'Description'), el('th', {}, 'Actions'))),
    el('tbody', {}, list.map(c => el('tr', {}, el('td', {}, c.name), el('td', { class: 'num' }, productCount(c)), el('td', {}, statusBadge(c)),
      el('td', { style: 'white-space:normal;max-width:320px' }, c.description || ''), el('td', {}, actions(c))))))));
  const cards = el('div', { class: 'only-phone' }, list.map(c => el('div', { class: 'list-card' },
    el('div', { class: 'row' }, el('span', { class: 'title' }, c.name), statusBadge(c)),
    el('div', { class: 'row muted' }, el('span', {}, productCount(c) + ' product' + (productCount(c) === 1 ? '' : 's'))),
    c.description ? el('div', { class: 'muted' }, c.description) : null, actions(c))));
  listBox.append(table, cards);
}

/* ---------- add / edit ---------- */
function openForm(c) {
  const isEdit = !!c;
  const name = el('input', { class: 'input', maxlength: 60, autocomplete: 'off' }); name.value = c ? c.name : '';
  const desc = el('textarea', { class: 'textarea', rows: 3, maxlength: 200 }); desc.value = c && c.description ? c.description : '';
  const status = el('select', { class: 'select' }, el('option', { value: 'active' }, 'Active'), el('option', { value: 'inactive' }, 'Inactive')); status.value = c ? c.status : 'active';
  const nameErr = el('span', { class: 'error' }), descErr = el('span', { class: 'error' });
  const f = (label, input, err) => el('div', { class: 'field' }, el('label', { class: 'label' }, label), input, err);
  const m = openModal({ title: isEdit ? 'Edit category' : 'Add category', content: [f('Category name', name, nameErr), f('Description (optional)', desc, descErr), f('Status', status, el('span'))] });
  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
  save.addEventListener('click', async () => {
    nameErr.textContent = ''; descErr.textContent = '';
    const res = validateCategory({ name: name.value, description: desc.value, status: status.value }, all, c && c.id);
    if (!res.ok) { nameErr.textContent = res.errors.name || ''; descErr.textContent = res.errors.description || ''; return; }
    save.disabled = true;
    const r = isEdit ? await write('PATCH', '/rest/v1/categories?id=eq.' + c.id, res.values) : await write('POST', '/rest/v1/categories', res.values);
    save.disabled = false;
    if (!r.ok) { nameErr.textContent = friendlyDbError(r); return; }
    m.close(); await refresh(isEdit ? 'Category updated' : 'Category added');
  });
  name.addEventListener('keydown', e => { if (e.key === 'Enter') save.click(); });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), save);
}

/* ---------- activate / deactivate ---------- */
async function toggle(c) {
  const next = c.status === 'active' ? 'inactive' : 'active';
  const n = productCount(c);
  if (next === 'inactive' && n > 0 && !(await confirmDialog({ title: `Deactivate "${c.name}"?`, message: `${n} product(s) use this category. They keep it; the category is just hidden from new selections.`, confirmText: 'Deactivate', danger: false }))) return;
  const r = await write('PATCH', '/rest/v1/categories?id=eq.' + c.id, { status: next });
  if (!r.ok) return toast(friendlyDbError(r), 'error');
  await refresh(next === 'active' ? 'Category activated' : 'Category deactivated');
}

/* ---------- delete (never deletes products) ---------- */
async function doDelete(c, target) {
  const r = await rpc('delete_category', { p_id: c.id, p_reassign_to: target || null });
  if (!r.ok) return toast(r.networkError ? 'Cannot reach the server.' : r.error, 'error');
  await refresh(r.data > 0 ? `Category deleted. ${r.data} product(s) moved.` : 'Category deleted');
}

async function onDelete(c) {
  const n = productCount(c);
  if (n === 0) {
    if (await confirmDialog({ title: `Delete "${c.name}"?`, message: 'This category has no products. It will be removed.', confirmText: 'Delete' })) await doDelete(c, null);
    return;
  }
  const others = all.filter(x => x.id !== c.id).sort((a, b) => a.name.localeCompare(b.name));
  const sel = el('select', { class: 'select' }, el('option', { value: '' }, 'Uncategorized (no category)'),
    others.map(o => el('option', { value: o.id }, o.name + (o.status === 'inactive' ? ' (inactive)' : ''))));
  const m = openModal({ title: `Delete "${c.name}"?`, content: [
    el('p', {}, `${n} product${n === 1 ? '' : 's'} use this category. Products are never deleted. Move them to:`), sel] });
  const go = el('button', { class: 'btn btn-danger', type: 'button' }, 'Move products and delete');
  go.addEventListener('click', async () => { go.disabled = true; m.close(); await doDelete(c, sel.value || null); });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), go);
}

/* ---------- page ---------- */
async function init() {
  const ctx = await boot('categories');
  if (!ctx) return;
  shopName = (ctx.shop && ctx.shop.shop_name) || '';
  const page = document.querySelector('.page');
  page.textContent = '';
  const addBtn = el('button', { class: 'btn btn-primary', onclick: () => openForm(null) }, '+ Add category');
  const pdfBtn = el('button', { class: 'btn', onclick: () => {
    const rows = filterCategories(all, view);
    exportListPdf({ title: 'Categories', subtitle: filterSummary(view), shopName, rows: rows.map(c => ({ ...c, products: productCount(c) })),
      columns: [{ key: 'name', label: 'Category' }, { key: 'products', label: 'Products', num: true },
        { key: 'status', label: 'Status', format: v => (v === 'active' ? 'Active' : 'Inactive') }, { key: 'description', label: 'Description' }] });
  } }, 'Export PDF');
  page.append(el('div', { class: 'page-header' }, el('h1', {}, 'Categories'), el('div', { class: 'btn-row' }, pdfBtn, addBtn)));
  if (ctx.offline) { page.append(el('div', { class: 'empty' }, el('strong', {}, 'You are offline'), 'Categories can be managed only while online.')); return; }

  const q = el('input', { class: 'input', type: 'search', placeholder: 'Search categories', autocomplete: 'off', 'aria-label': 'Search categories' });
  const st = el('select', { class: 'select', 'aria-label': 'Status filter' }, el('option', { value: 'all' }, 'All statuses'), el('option', { value: 'active' }, 'Active'), el('option', { value: 'inactive' }, 'Inactive'));
  q.addEventListener('input', () => { view.q = q.value; render(); });
  st.addEventListener('change', () => { view.status = st.value; render(); });
  countText = el('p', { class: 'muted', style: 'margin:0 0 var(--s2)' }, '');
  listBox = el('div', {});
  page.append(el('div', { class: 'toolbar' }, q, st), countText, listBox);

  const r = await load();
  if (r.error) { listBox.append(el('div', { class: 'empty' }, el('strong', {}, 'Could not load categories'), r.error)); return; }
  render();
}
init();
