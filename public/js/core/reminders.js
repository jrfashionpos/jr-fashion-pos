/*
FILE: public/js/core/reminders.js
PURPOSE: Payment reminder (তাগাদা): fill the message template, build a WhatsApp / SMS link (no paid service),
         show an editable message, log that it was opened. The app cannot know if you pressed Send inside WhatsApp.
STATUS: written (Task 18)
*/
import { el, toast, openModal } from './ui.js';
import { request } from './supabase-client.js';
import { getAccessToken } from './auth.js';
import { formatBDT } from './format.js';
import { normalizeBdMobile, whatsappNumber } from './phone.js';

/** {customer} {invoice} {due} {shop} */
export function fillTemplate(template, { customer = '', invoice = '', due = '', shop = '' } = {}) {
  return String(template ?? '').split('{customer}').join(customer).split('{invoice}').join(invoice)
    .split('{due}').join(due).split('{shop}').join(shop);
}

/** ["INV-1","INV-2","INV-3","INV-4"] -> "INV-1, INV-2, INV-3 …" */
export function invoicesText(list, max = 3) {
  const a = (list || []).filter(Boolean);
  return a.slice(0, max).join(', ') + (a.length > max ? ' …' : '');
}

export function reminderLink(channel, mobile, message) {
  const n = normalizeBdMobile(mobile);
  if (!n) return null;
  const text = encodeURIComponent(message);
  return channel === 'sms' ? `sms:${n}?body=${text}` : `https://wa.me/${whatsappNumber(n)}?text=${text}`;
}

/** taka number -> "1,250" (no symbol: the template already has the symbol) */
export const dueText = n => formatBDT(n).replace('৳ ', '');

/**
 * customer: {id,name,mobile,due}; invoices: ["INV-0003"]; shop: {shop_name, reminder_template, reminder_channel}
 */
export async function openReminderDialog({ customer, invoices = [], shop = {}, onLogged }) {
  const channelDefault = shop.reminder_channel === 'sms' ? 'sms' : 'whatsapp';
  const message = el('textarea', { class: 'textarea', rows: 6, maxlength: 500 });
  message.value = fillTemplate(shop.reminder_template || 'Dear {customer}, you have a due of {due} at {shop}. Please pay. Thank you.',
    { customer: customer.name, invoice: invoicesText(invoices) || '—', due: dueText(customer.due), shop: shop.shop_name || '' });
  const channel = el('select', { class: 'select' }, el('option', { value: 'whatsapp' }, 'WhatsApp'), el('option', { value: 'sms' }, 'SMS'));
  channel.value = channelDefault;
  const err = el('span', { class: 'error' });
  const m = openModal({ title: 'Reminder to ' + customer.name, content: [
    el('p', { class: 'muted' }, 'To ' + (customer.mobile || '—') + ' · due ' + formatBDT(customer.due)),
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Message (you can edit it)'), message),
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Send with'), channel), err] });
  const open = el('button', { class: 'btn btn-primary', type: 'button' }, 'Open ' + (channelDefault === 'sms' ? 'SMS' : 'WhatsApp'));
  channel.addEventListener('change', () => { open.textContent = 'Open ' + (channel.value === 'sms' ? 'SMS' : 'WhatsApp'); });
  open.addEventListener('click', async () => {
    err.textContent = '';
    const text = message.value.trim();
    if (!text) { err.textContent = 'The message is empty.'; return; }
    const link = reminderLink(channel.value, customer.mobile, text);
    if (!link) { err.textContent = 'This customer has no valid mobile number. Edit the customer first.'; return; }
    open.disabled = true;
    const token = await getAccessToken();
    const r = await request('/rest/v1/reminder_log', { method: 'POST', token, body: { customer_id: customer.id, channel: channel.value, message: text, due_amount: Number(customer.due) } });
    open.disabled = false;
    if (!r.ok) toast('The reminder was opened but could not be logged.', 'error');
    window.open(link, '_blank');
    m.close(); if (onLogged) onLogged();
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Cancel'), open);
}
