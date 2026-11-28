// Run: node tests/unit/invoice.test.mjs   (no dependencies)
import * as I from '../../public/js/core/invoice.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const U = '123e4567-e89b-42d3-a456-426614174000';
const sale = { id: U, invoice_no: 'INV-0007', created_at: '2026-11-21T12:46:15Z', customer_name: 'Rahim', subtotal: 2000, discount: 150, total: 1850, paid: 1000, due: 850, change_given: 0, status: 'completed',
  customers: { mobile: '01712345678' },
  // deliberately includes forbidden fields: they must never reach the invoice
  cost_total: 900, profit: 950,
  sale_items: [{ product_name: 'Shirt', qty: 2, unit_price: 850, discount: 50, line_total: 1650, line_no: 2, unit_cost: 400 }, { product_name: 'Cap', qty: 1, unit_price: 300, discount: 0, line_total: 300, line_no: 1, unit_cost: 100 }],
  sale_payments: [{ amount: 1000, method: 'bkash', reference: 'TX9' }] };
const v = I.invoiceView(sale, { shop_name: 'Jr fashion', phone: '017', address: 'Dhaka', invoice_footer: 'Thanks', return_policy: 'Exchange in 7 days' });

t('query never asks for cost or profit', !/cost|profit/i.test(I.INVOICE_SELECT) && !/cost|profit/i.test(I.invoiceUrl(U)));
t('shop query has no cost either', !/cost|profit/i.test(I.SHOP_SELECT));
t('view model has no cost/profit fields anywhere', !/cost|profit|400|950|900/.test(JSON.stringify(v).replace(/17|01712345678/g, '')));
t('lines sorted in the order sold', v.lines.map(l => l.name).join() === 'Cap,Shirt');
t('numbers are numbers', v.total === 1850 && v.due === 850 && v.lines[1].unit === 850 && v.lines[1].discount === 50);
t('customer mobile and name', v.customerMobile === '01712345678' && v.customerName === 'Rahim');
t('mobile also read from an array embed', I.invoiceView({ ...sale, customers: [{ mobile: '018' }] }).customerMobile === '018');
t('walk-in has no mobile', I.invoiceView({ ...sale, customers: null, customer_name: null }).customerMobile === '' && I.invoiceView({ ...sale, customers: null, customer_name: null }).customerName === 'Walk-in Customer');
t('payment label and reference', v.payments[0].label === 'bKash' && v.payments[0].reference === 'TX9');
t('shop details copied', v.shopName === 'Jr fashion' && v.footer === 'Thanks' && v.policy === 'Exchange in 7 days');
t('default shop name when missing', I.invoiceView(sale, {}).shopName === 'JR FASHION');
t('voided sale flagged', I.invoiceView({ ...sale, status: 'voided', void_reason: 'wrong item' }).voided === true);
t('page height grows with lines', I.pageHeightMm(v) >= 100 && I.pageHeightMm({ ...v, lines: new Array(20).fill(v.lines[0]) }) > I.pageHeightMm(v));
const txt = I.textInvoice(v);
t('text invoice has invoice no, total and due, no cost', /INV-0007/.test(txt) && /Total/.test(txt) && /Due/.test(txt) && !/cost|profit/i.test(txt));
t('text invoice omits Due line when fully paid', !/Due:/.test(I.textInvoice({ ...v, due: 0 })));
t('uuid check', I.canLoad(U) && !I.canLoad('x&y=1') && !I.canLoad(''));
t('url filters by id and orders lines', I.invoiceUrl(U).includes('id=eq.' + U) && I.invoiceUrl(U).includes('sale_items.order=line_no.asc'));
t('three paper sizes', Object.keys(I.PAPERS).join() === '58,80,a4');
globalThis.localStorage = { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = v; } };
t('default paper is 58 mm', I.getFormat() === '58');
I.setFormat('a4'); t('paper size remembered', I.getFormat() === 'a4');
I.setFormat('bogus'); t('bogus paper size falls back', I.getFormat() === '58');

// ---- purchase voucher (internal document: unit cost is shown on purpose) ----
const pur = { id: U, purchase_no: 'PUR-0003', created_at: '2026-11-21T12:46:15Z', supplier_name: 'Karim Traders', reference: 'INV-77', note: 'urgent', subtotal: 5000, discount: 200, total: 4800, paid: 3000, due: 1800, status: 'received',
  suppliers: { mobile: '01711223344' },
  purchase_items: [{ item_name: 'Shirt', qty: 10, unit_cost: 400, line_total: 4000, line_no: 2 }, { item_name: 'Cap', qty: 10, unit_cost: 100, line_total: 1000, line_no: 1 }],
  purchase_payments: [{ amount: 3000, method: 'cash', reference: null }] };
const vv = I.voucherView(pur, { shop_name: 'Jr fashion' });
t('voucher is titled and labelled for suppliers', vv.title === 'PURCHASE VOUCHER' && vv.partyLabel === 'Supplier' && vv.numberLabel === 'Purchase');
t('voucher lines sorted and carry the unit cost', vv.lines.map(l => l.name).join() === 'Cap,Shirt' && vv.lines[1].unit === 400 && vv.lines[1].total === 4000);
t('voucher totals, payments and due', vv.total === 4800 && vv.paid === 3000 && vv.due === 1800 && vv.payments[0].label === 'Cash');
t('voucher note holds the supplier reference', /Supplier ref: INV-77/.test(vv.note) && /urgent/.test(vv.note));
t('voucher supplier phone', vv.customerMobile === '01711223344' && vv.customerName === 'Karim Traders');
t('voucher has no change given and no policy/footer', vv.change === 0 && vv.policy === '' && vv.footer === '');
t('cancelled voucher flagged', I.voucherView({ ...pur, status: 'voided', void_reason: 'wrong supplier' }).voided === true);
t('voucher query asks only for purchase fields', I.voucherUrl(U).includes('purchase_items(item_name') && I.voucherUrl(U).includes('id=eq.' + U));
t('sales invoice still never carries cost after the refactor', !/cost|profit/i.test(I.INVOICE_SELECT) && I.invoiceView(sale, {}).title === undefined);
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
