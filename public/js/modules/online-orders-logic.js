/*
FILE: public/js/modules/online-orders-logic.js
PURPOSE: Pure rules of the Online Orders page (list address, status names). Unit-tested.
*/
export const PAGE_SIZE = 25;
export const STATUS = { pending: ['Pending', 'badge-warn'], confirmed: ['Confirmed', 'badge-info'], processing: ['Processing', 'badge-info'],
  shipping: ['Delivery-তে', 'badge-info'], delivered: ['Delivered', 'badge-ok'], cancelled: ['Cancelled', 'badge-danger'], returned: ['Returned', 'badge-danger'] };

export function ordersQuery({ q = '', page = 1 } = {}) {
  const parts = ['select=*,online_order_items(*)', 'order=created_at.desc,id.asc', 'limit=' + PAGE_SIZE, 'offset=' + (Math.max(1, page) - 1) * PAGE_SIZE];
  const text = String(q).replace(/[,()*%\\"':_]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (text) {
    const no = /^(?:on-?\s*)?(\d{1,9})$/i.exec(text);
    const any = [`customer_name.ilike.*${text}*`, `mobile.ilike.*${text}*`, ...(no ? [`order_no.eq.${no[1]}`] : [])];
    parts.push('or=' + encodeURIComponent('(' + any.join(',') + ')'));
  }
  return '/rest/v1/online_orders?' + parts.join('&');
}
