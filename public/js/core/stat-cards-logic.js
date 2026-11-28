/*
FILE: public/js/core/stat-cards-logic.js
PURPOSE: Which summary cards each list page shows (label, number from list_page_stats(), how to show it).
         kind: count | qty | money.  tone: 'error' = red (money owed), 'ok' = green.
STATUS: written (v0.21.0)
*/
export const CARD_SETS = {
  products: [
    { key: 'products_total', label: 'Total products', kind: 'count' },
    { key: 'stock_units', label: 'In stock (pcs)', kind: 'qty' },
    { key: 'sold_units', label: 'Sold (pcs)', kind: 'qty' },
    { key: 'stock_cost_value', label: 'Stock value (cost)', kind: 'money' },
    { key: 'stock_retail_value', label: 'Stock value (selling)', kind: 'money' },
    { key: 'sold_gross', label: 'Sales before discount', kind: 'money' },
    { key: 'sold_discount', label: 'Discount given', kind: 'money', tone: 'error' },
    { key: 'sold_amount', label: 'Actual sales (after discount)', kind: 'money', tone: 'ok' },
  ],
  customers: [
    { key: 'customers_total', label: 'Total customers', kind: 'count' },
    { key: 'customers_with_due', label: 'Customers with due', kind: 'count' },
    { key: 'due_now', label: 'Due now (baki)', kind: 'money', tone: 'error' },
    { key: 'due_collected', label: 'Due collected', kind: 'money', tone: 'ok' },
  ],
  purchases: [
    { key: 'purchases_count', label: 'Purchases', kind: 'count' },
    { key: 'purchase_total', label: 'Total purchased', kind: 'money' },
    { key: 'paid_total', label: 'Paid to suppliers', kind: 'money', tone: 'ok' },
    { key: 'payable_now', label: 'Suppliers will get', kind: 'money', tone: 'error' },
  ],
  suppliers: [
    { key: 'suppliers_total', label: 'Total suppliers', kind: 'count' },
    { key: 'purchase_total', label: 'Total goods bought', kind: 'money' },
    { key: 'paid_total', label: 'Paid to suppliers', kind: 'money', tone: 'ok' },
    { key: 'payable_now', label: 'Suppliers will get', kind: 'money', tone: 'error' },
  ],
  sales: [
    { key: 'sales_total', label: 'Total sales', kind: 'money' },
    { key: 'sales_count', label: 'Number of sales', kind: 'count' },
    { key: 'sales_received', label: 'Money received', kind: 'money', tone: 'ok' },
    { key: 'sales_due', label: 'Due on sales (baki)', kind: 'money', tone: 'error' },
  ],
  returns: [
    { key: 'returns_count', label: 'Returns', kind: 'count' },
    { key: 'returned_units', label: 'Items returned (pcs)', kind: 'qty' },
    { key: 'refund_paid', label: 'Refund paid', kind: 'money', tone: 'error' },
    { key: 'due_reduced', label: 'Due reduced', kind: 'money' },
    { key: 'damaged_units', label: 'Damaged (pcs)', kind: 'qty' },
  ],
};
CARD_SETS.stock = CARD_SETS.products;

const trim = n => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

/** value from the database (number or numeric string) -> text for the card. Missing -> '—'. */
export function formatCard(kind, value) {
  const n = Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) return '—';
  if (kind === 'money') return '৳ ' + n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return (n < 0 ? '-' : '') + Math.abs(Number(trim(n))).toLocaleString('en-IN');
}

/** Cards for a page, filled from the stats object: [{label, text, tone}] */
export function buildCards(page, stats) {
  const set = CARD_SETS[page];
  if (!set) return [];
  return set.map(c => ({ label: c.label, text: formatCard(c.kind, stats ? stats[c.key] : null), tone: c.tone || '' }));
}
