/*
FILE: public/js/modules/supplier-form.js
PURPOSE: Add / Edit supplier dialog. Opening payable becomes a ledger entry (create_supplier), never a purchase.
STATUS: written (Task 19)
*/
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, openModal } from '../core/ui.js';
import { validateSupplier } from './suppliers-logic.js';

export function openSupplierForm({ supplier = null, onSaved } = {}) {
  const edit = !!supplier;
  const inp = (o = {}) => el('input', { class: 'input', autocomplete: 'off', ...o });
  const name = inp({ maxlength: 80 }); name.value = supplier ? supplier.name : '';
  const phone = inp({ inputmode: 'tel' }); phone.value = supplier && supplier.mobile ? supplier.mobile : '';
  const address = inp({ maxlength: 200 }); address.value = supplier && supplier.address ? supplier.address : '';
  const note = inp({ maxlength: 300 }); note.value = supplier && supplier.note ? supplier.note : '';
  const opening = inp({ inputmode: 'decimal', placeholder: '0' });
  const status = el('select', { class: 'select' }, el('option', { value: 'active' }, 'Active'), el('option', { value: 'inactive' }, 'Inactive')); status.value = supplier ? supplier.status : 'active';
  const E = { name: el('span', { class: 'error' }), phone: el('span', { class: 'error' }), address: el('span', { class: 'error' }), note: el('span', { class: 'error' }), opening_payable: el('span', { class: 'error' }) };
  const f = (label, node, err, help) => el('div', { class: 'field' }, el('label', { class: 'label' }, label), node, help ? el('span', { class: 'help' }, help) : null, err);

  const m = openModal({ title: edit ? 'Edit supplier' : 'Add supplier', content: [
    f('Supplier name', name, E.name), f('Phone', phone, E.phone), f('Address (optional)', address, E.address), f('Notes (optional)', note, E.note),
    edit ? null : f('Opening payable (optional)', opening, E.opening_payable, 'Money you already owe this supplier. Saved as an opening entry, not as a purchase or expense.'),
    edit ? f('Status', status, el('span')) : null] });

  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
  save.addEventListener('click', async () => {
    Object.values(E).forEach(e => { e.textContent = ''; });
    const res = validateSupplier({ name: name.value, phone: phone.value, address: address.value, note: note.value, opening_payable: opening.value, status: status.value }, { mode: edit ? 'edit' : 'add' });
    if (!res.ok) { for (const k of Object.keys(E)) E[k].textContent = res.errors[k] || ''; return; }
    const v = res.values; save.disabled = true;
    let r;
    if (edit) { const token = await getAccessToken(); r = await request('/rest/v1/suppliers?id=eq.' + supplier.id, { method: 'PATCH', token, body: { name: v.name, mobile: v.phone, address: v.address, note: v.note, status: v.status }, headers: { Prefer: 'return=representation' } }); }
    else r = await rpc('create_supplier', { p_name: v.name, p_phone: v.phone, p_address: v.address, p_note: v.note, p_opening_payable: v.opening_payable });
    save.disabled = false;
    if (!r.ok) { E.name.textContent = r.networkError ? 'Cannot reach the server. Nothing was saved.' : (r.error || 'Could not save.'); return; }
    m.close(); toast(edit ? 'Supplier updated' : 'Supplier added', 'ok');
    if (onSaved) onSaved(edit ? r.data[0] : r.data);
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), save);
}
