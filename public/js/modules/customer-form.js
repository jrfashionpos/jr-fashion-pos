/*
FILE: public/js/modules/customer-form.js
PURPOSE: Add / Edit customer dialog (used by the Customers list and the customer page).
         Opening due becomes a ledger entry (create_customer), never a sale. Rules: customers-logic.js.
STATUS: written (Task 18)
*/
import { request, rpc } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog, openModal } from '../core/ui.js';
import { validateCustomer } from './customers-logic.js';

/** customer: row to edit, or null to add. onSaved(row) is called after a successful save. */
export function openCustomerForm({ customer = null, onSaved } = {}) {
  const edit = !!customer;
  const inp = (o = {}) => el('input', { class: 'input', autocomplete: 'off', ...o });
  const name = inp({ maxlength: 80 }); name.value = customer ? customer.name : '';
  const mobile = inp({ inputmode: 'tel', placeholder: '01712345678' }); mobile.value = customer && customer.mobile ? customer.mobile : '';
  const address = inp({ maxlength: 200 }); address.value = customer && customer.address ? customer.address : '';
  const note = inp({ maxlength: 300 }); note.value = customer && customer.note ? customer.note : '';
  const opening = inp({ inputmode: 'decimal', placeholder: '0' });
  const status = el('select', { class: 'select' }, el('option', { value: 'active' }, 'Active'), el('option', { value: 'inactive' }, 'Inactive')); status.value = customer ? customer.status : 'active';
  const E = { name: el('span', { class: 'error' }), mobile: el('span', { class: 'error' }), address: el('span', { class: 'error' }), note: el('span', { class: 'error' }), opening_due: el('span', { class: 'error' }) };
  const f = (label, node, err, help) => el('div', { class: 'field' }, el('label', { class: 'label' }, label), node, help ? el('span', { class: 'help' }, help) : null, err);

  const m = openModal({ title: edit ? 'Edit customer' : 'Add customer', content: [
    f('Name', name, E.name), f('Mobile (recommended)', mobile, E.mobile, 'Used for payment reminders.'), f('Address (optional)', address, E.address), f('Notes (optional)', note, E.note),
    edit ? null : f('Opening due (optional)', opening, E.opening_due, 'Money this customer already owes you. Saved as an opening entry, not as a sale.'),
    edit ? f('Status', status, el('span')) : null] });

  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
  save.addEventListener('click', async () => {
    Object.values(E).forEach(e => { e.textContent = ''; });
    const res = validateCustomer({ name: name.value, mobile: mobile.value, address: address.value, note: note.value, opening_due: opening.value, status: status.value }, { mode: edit ? 'edit' : 'add' });
    if (!res.ok) { E.name.textContent = res.errors.name || ''; E.mobile.textContent = res.errors.mobile || ''; E.address.textContent = res.errors.address || ''; E.note.textContent = res.errors.note || ''; E.opening_due.textContent = res.errors.opening_due || ''; return; }
    const v = res.values; save.disabled = true;
    const token = await getAccessToken();
    if (v.mobile) {   // same number on another customer? warn, do not block (a family can share one phone)
      const d = await request('/rest/v1/customers?select=id,name&mobile=eq.' + v.mobile + '&limit=3', { token });
      const other = d.ok ? d.data.find(x => !customer || x.id !== customer.id) : null;
      if (other && !(await confirmDialog({ title: 'Same mobile number', message: other.name + ' already has ' + v.mobile + '. Save anyway?', confirmText: 'Save anyway', danger: false }))) { save.disabled = false; return; }
    }
    let r;
    if (edit) r = await request('/rest/v1/customers?id=eq.' + customer.id, { method: 'PATCH', token, body: { name: v.name, mobile: v.mobile, address: v.address, note: v.note, status: v.status }, headers: { Prefer: 'return=representation' } });
    else r = await rpc('create_customer', { p_name: v.name, p_mobile: v.mobile, p_address: v.address, p_note: v.note, p_opening_due: v.opening_due });
    save.disabled = false;
    if (!r.ok) { E.name.textContent = r.networkError ? 'Cannot reach the server. Nothing was saved.' : (r.error || 'Could not save.'); return; }
    m.close(); toast(edit ? 'Customer updated' : 'Customer added', 'ok');
    if (onSaved) onSaved(edit ? r.data[0] : r.data);
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), save);
}
