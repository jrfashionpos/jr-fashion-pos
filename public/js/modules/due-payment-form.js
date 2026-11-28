/*
FILE: public/js/modules/due-payment-form.js
PURPOSE: The "Receive payment" (customer) / "Pay supplier" dialog and the receipt view, shared by Due Management,
         the Customer page and the Supplier page. Saves through the database function post_due_payment()
         (one transaction, receipt number, ledger entry). One idempotency key per opened dialog: a retry after a
         dropped connection can never record the payment twice. Rules: dues-logic.js.
STATUS: written (Task 21)
*/
import { rpc } from '../core/supabase-client.js';
import { el, toast, openModal } from '../core/ui.js';
import { exportListPdf } from '../core/export.js';
import { formatBDT, formatDate } from '../core/format.js';
import { todayDhaka } from './stock-logic.js';
import { newKey } from './pos-logic.js';
import * as D from './dues-logic.js';

const field = (label, input, err) => el('div', { class: 'field' }, el('label', { class: 'label' }, label), input, err || null);

/** kind: 'customer' | 'supplier'; party: {id, name, mobile?, due}; onSaved(result) runs after a saved payment. */
export function openPaymentDialog({ kind, party, shop = {}, onSaved }) {
  const customer = kind === 'customer';
  const today = todayDhaka();
  const key = newKey();
  const due = Number(party.due);
  const amount = el('input', { class: 'input', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Amount' });
  amount.value = String(due);
  const method = el('select', { class: 'select' }, D.METHODS.map(m => el('option', { value: m }, D.METHOD_LABEL[m])));
  const date = el('input', { class: 'input', type: 'date', max: today, value: today });
  const reference = el('input', { class: 'input', maxlength: 60, placeholder: 'Transaction ID / cheque no. (optional)' });
  const note = el('input', { class: 'input', maxlength: 200, placeholder: 'Note (optional)' });
  const errs = { amount: el('span', { class: 'error' }), method: el('span', { class: 'error' }), date: el('span', { class: 'error' }), reference: el('span', { class: 'error' }), note: el('span', { class: 'error' }) };
  const general = el('span', { class: 'error' });
  const after = el('p', { class: 'muted', style: 'margin:0' });
  const refresh = () => {
    const p = D.toPaisa(amount.value);
    const left = p === null ? null : Math.round(due * 100) - p;
    after.textContent = left === null ? '' : left < 0 ? '' : (customer ? 'Due after this payment: ' : 'Payable after this payment: ') + formatBDT(D.fromPaisa(left));
  };
  amount.addEventListener('input', refresh); refresh();
  const full = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { amount.value = String(due); refresh(); } }, 'Full due');

  const m = openModal({ title: (customer ? 'Receive payment from ' : 'Pay ') + party.name, content: [
    el('p', { class: 'muted' }, (customer ? 'Current due ' : 'Current payable ') + formatBDT(due)),
    field('Amount (৳)', el('div', { class: 'btn-row' }, amount, full), errs.amount), after,
    field('Method', method, errs.method), field('Date', date, errs.date),
    field('Reference', reference, errs.reference), field('Note', note, errs.note), general] });
  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save payment');
  save.addEventListener('click', async () => {
    Object.values(errs).forEach(e => { e.textContent = ''; }); general.textContent = '';
    const c = D.validatePayment({ amount: amount.value, method: method.value, date: date.value, reference: reference.value, note: note.value }, { due, today });
    if (!c.ok) { (errs[c.field] || general).textContent = c.error; return; }
    save.disabled = true;
    const r = await rpc('post_due_payment', D.paymentPayload(kind, party.id, c.value, key));
    save.disabled = false;
    if (!r.ok) { general.textContent = r.networkError ? 'Cannot reach the server. Nothing was saved: try again.' : (r.error || 'Could not save the payment.'); return; }
    m.close();
    toast((r.data.duplicate ? 'Already saved: ' : 'Saved ') + r.data.receipt_no, 'ok');
    const rec = { id: r.data.payment_id, receipt_no: r.data.receipt_no, party_type: kind, party_name: party.name, amount: r.data.amount, method: c.value.method,
      reference: c.value.reference, note: c.value.note, pay_date: c.value.pay_date, due_before: r.data.due_before, due_after: r.data.due_after, status: 'completed' };
    if (onSaved) onSaved(r.data);
    openReceipt(rec, { shop });
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), save);
  amount.focus(); amount.select();
}

/** Receipt / voucher view with Print (print dialog: Save as PDF). extra(rec, modal) may add buttons (e.g. Cancel). */
export function openReceipt(rec, { shop = {}, extra } = {}) {
  const rows = D.receiptRows(rec, { shopName: shop.shop_name || '' });
  const m = openModal({ title: (rec.party_type === 'customer' ? 'Payment received ' : 'Payment made ') + rec.receipt_no, content: [
    el('div', { class: 'card' }, rows.map(r => el('div', { class: 'sum-row' }, el('span', { class: 'muted' }, r.k), el('strong', { style: 'text-align:right' }, r.v))))] });
  const print = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => exportListPdf({
    title: (rec.party_type === 'customer' ? 'Payment receipt ' : 'Payment voucher ') + rec.receipt_no, subtitle: formatDate(rec.pay_date), shopName: shop.shop_name || '',
    rows, columns: [{ key: 'k', label: 'Detail' }, { key: 'v', label: 'Value' }] }) }, 'Print / PDF');
  m.footer.append(...(extra ? extra(rec, m) : []), el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'), print);
  return m;
}
