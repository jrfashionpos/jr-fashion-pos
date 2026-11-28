
/* 
  JR FASHION POS
  Task 5.6.10 - Complete Reports
  Includes:
  - Sales & Profit
  - Purchase
  - Stock
  - Due
  - Expenses
  - Returns
  - Cash Reconciliation
  - Courier Collection
  - Online Sales & Profit
*/

import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast } from '../core/ui.js';
import { formatBDT, formatDate } from '../core/format.js';
import { exportListPdf } from '../core/export.js';
import { todayDhaka } from './stock-logic.js';

const get = async (path, headers = {}) => {
  const token = await getAccessToken();
  return request(path, { token, headers });
};

const qDate = (table, col, from, to, fields) =>
  `/rest/v1/${table}?select=${fields}&${col}=gte.${from}&${col}=lte.${to}&order=${col}.desc`;

async function all(path, limit = 1000) {
  let out = [];
  let offset = 0;

  while (true) {
    const r = await get(path, {
      Range: `${offset}-${offset + limit - 1}`
    });

    if (!r.ok) {
      throw Error(r.error || 'Unable to load report data');
    }

    const a = r.data || [];
    out.push(...a);

    if (a.length < limit || out.length >= 10000) break;

    offset += a.length;
  }

  return out;
}

const sum = (a, k) =>
  a.reduce(
    (n, r) =>
      n + Math.round((Number(r[k]) || 0) * 100),
    0
  ) / 100;

const money = value => Number(value || 0);

const card = (label, val, note) =>
  el(
    'div',
    { class: 'dash-card' },
    el('div', { class: 'dash-label' }, label),
    el('div', { class: 'dash-value' }, val),
    note ? el('div', { class: 'dash-note' }, note) : null
  );

const section = (title, sub = '') =>
  el(
    'section',
    { class: 'dash-section' },
    el(
      'div',
      { class: 'dash-section-head' },
      el('h2', {}, title),
      sub ? el('small', {}, sub) : null
    )
  );

const dateToday = todayDhaka();
const firstMonth = dateToday.slice(0, 7) + '-01';

export async function initReports(ctx) {
  const page = document.querySelector('#reportsPage');

  let from = firstMonth;
  let to = dateToday;
  let active = 'sales';
  let data = null;

  const shop = ctx.shop || {};

  page.textContent = '';

  page.append(
    el(
      'div',
      { class: 'page-header' },
      el('h1', {}, 'Reports'),
      el(
        'button',
        { class: 'btn', id: 'reportRefresh' },
        '↻ Refresh'
      )
    )
  );

  const filters = el(
    'div',
    { class: 'toolbar' },

    el(
      'label',
      { class: 'field', style: 'flex:1;min-width:130px' },
      el('span', { class: 'label' }, 'From'),
      el('input', {
        class: 'input',
        type: 'date',
        value: from,
        id: 'reportFrom'
      })
    ),

    el(
      'label',
      { class: 'field', style: 'flex:1;min-width:130px' },
      el('span', { class: 'label' }, 'To'),
      el('input', {
        class: 'input',
        type: 'date',
        value: to,
        id: 'reportTo'
      })
    ),

    el(
      'button',
      { class: 'btn btn-primary', id: 'reportApply' },
      'Apply'
    )
  );

  const tabs = el('div', { class: 'report-tabs' });
  const content = el('div', { id: 'reportContent' });

  page.append(filters, tabs, content);

  const names = [
    ['sales', 'Sales & Profit'],
    ['online', 'Online Sales & Profit'],
    ['purchases', 'Purchase'],
    ['stock', 'Stock'],
    ['dues', 'Due'],
    ['expenses', 'Expenses'],
    ['returns', 'Returns'],
    ['cash', 'Cash Reconciliation'],
    ['courier', 'Courier Collection']
  ];

  function setTab(t) {
    active = t;
    tabs.textContent = '';

    names.forEach(([key, name]) => {
      tabs.append(
        el(
          'button',
          {
            class: 'btn' + (key === active ? ' active' : ''),
            onclick: () => {
              active = key;
              setTab(key);
              render();
            }
          },
          name
        )
      );
    });

    render();
  }

  async function load() {
    const apply = page.querySelector('#reportApply');

    apply.disabled = true;
    content.textContent = 'Loading report data…';

    try {
      data = await fetchData(from, to);
      render();
    } catch (e) {
      content.textContent = '';

      content.append(
        el(
          'div',
          { class: 'alert' },
          el('strong', {}, 'Report could not load'),
          String(e.message || e)
        )
      );
    } finally {
      apply.disabled = false;
    }
  }

  page.querySelector('#reportApply').addEventListener('click', () => {
    from = page.querySelector('#reportFrom').value;
    to = page.querySelector('#reportTo').value;

    if (!from || !to || from > to) {
      toast('Please select a valid date range.', 'error');
      return;
    }

    load();
  });

  page.querySelector('#reportRefresh').addEventListener('click', load);

  setTab(active);
  await load();

  function render() {
    if (!data) return;

    content.textContent = '';

    const selectedName =
      names.find(x => x[0] === active)?.[1] || 'Reports';

    const s = section(
      selectedName,
      `${formatDate(from)} – ${formatDate(to)}`
    );

    content.append(s);

    const totals = makeTotals(data);

    let rows = [];
    let cols = [];
    let summary = [];

    // SALES
    if (active === 'sales') {
      rows = data.sales.filter(r => r.status === 'completed');

      summary = [
        ['Sales', formatBDT(totals.sales)],
        ['Discount', formatBDT(totals.discount)],
        ['Paid', formatBDT(totals.salePaid)],
        ['Due', formatBDT(totals.saleDue)],
        ['Return Value', formatBDT(totals.returnValue)],
        ['Net Sales', formatBDT(totals.netSales)],
        ['Gross Profit', formatBDT(totals.profit)],
        ['Net Profit', formatBDT(totals.netProfit)]
      ];

      cols = [
        { key: 'invoice_no', label: 'Invoice' },
        { key: 'sale_date', label: 'Date', format: v => formatDate(v) },
        { key: 'customer_name', label: 'Customer' },
        { key: 'discount', label: 'Discount', num: true, format: formatBDT },
        { key: 'total', label: 'Total', num: true, format: formatBDT },
        { key: 'paid', label: 'Paid', num: true, format: formatBDT },
        { key: 'due', label: 'Due', num: true, format: formatBDT },
        { key: 'profit', label: 'Profit', num: true, format: formatBDT }
      ];
    }

    // ONLINE SALES & PROFIT
    else if (active === 'online') {
      const online = makeOnlineReport(data);

      rows = online.rows;

      summary = [
        ['Online Orders', String(online.totalOrders)],
        ['Order Value', formatBDT(online.orderValue)],
        ['Products Sold', String(online.productsSold)],
        ['Product Sales', formatBDT(online.productSales)],
        ['Product Cost', formatBDT(online.productCost)],
        ['Customer Delivery', formatBDT(online.deliveryCharge)],
        ['Courier Fees', formatBDT(online.courierFees)],
        ['Net Collected', formatBDT(online.netCollected)],
        ['Confirmed Online Profit', formatBDT(online.profit)],
        ['Profit Unknown Orders', String(online.unknownOrders)]
      ];

      cols = [
        { key: 'order_display', label: 'Order' },
        { key: 'order_date', label: 'Date', format: v => formatDate(v) },
        { key: 'status', label: 'Status' },
        { key: 'products_sold', label: 'Qty', num: true },
        { key: 'product_sales', label: 'Product Sales', num: true, format: formatBDT },
        { key: 'delivery_charge', label: 'Delivery', num: true, format: formatBDT },
        { key: 'product_cost', label: 'Product Cost', num: true, format: formatBDT },
        { key: 'courier_fee', label: 'Courier Fee', num: true, format: formatBDT },
        { key: 'net_received', label: 'Net Received', num: true, format: formatBDT },
        { key: 'profit_display', label: 'Profit', num: true, format: v => v == null ? 'Unknown' : formatBDT(v) },
        { key: 'profit_status', label: 'Profit Status' }
      ];
    }

    // PURCHASE
    else if (active === 'purchases') {
      rows = data.purchases.filter(r => r.status === 'received');

      summary = [
        ['Purchase Total', formatBDT(totals.purchase)],
        ['Discount', formatBDT(sum(rows, 'discount'))],
        ['Paid', formatBDT(totals.purchasePaid)],
        ['New Payable', formatBDT(totals.purchaseDue)],
        ['Supplier Payment', formatBDT(totals.supplierPaid)]
      ];

      cols = [
        { key: 'purchase_date', label: 'Date', format: v => formatDate(v) },
        { key: 'supplier_name', label: 'Supplier' },
        { key: 'discount', label: 'Discount', num: true, format: formatBDT },
        { key: 'total', label: 'Total', num: true, format: formatBDT },
        { key: 'paid', label: 'Paid', num: true, format: formatBDT },
        { key: 'due', label: 'Due', num: true, format: formatBDT },
        { key: 'status', label: 'Status' }
      ];
    }

    // STOCK
    else if (active === 'stock') {
      rows = data.products.filter(p => p.status === 'active');

      summary = [
        ['Products', String(rows.length)],
        ['Units in Stock', totals.stockQty.toLocaleString('en-IN')],
        ['Stock at Cost', formatBDT(totals.stockValue)],
        ['Retail Value', formatBDT(totals.stockRetail)],
        ['Low Stock', String(data.products.filter(p => p.is_low).length)],
        ['Out of Stock', String(data.products.filter(p => p.is_out).length)]
      ];

      cols = [
        { key: 'product_code', label: 'Code' },
        { key: 'name', label: 'Product' },
        { key: 'barcode', label: 'Barcode' },
        { key: 'stock', label: 'Stock', num: true },
        { key: 'purchase_cost', label: 'Cost', num: true, format: formatBDT },
        { key: 'selling_price', label: 'Price', num: true, format: formatBDT },
        { key: 'stock_value', label: 'Stock Value', num: true, format: formatBDT }
      ];

      rows = rows.map(p => ({
        ...p,
        stock_value: money(p.stock) * money(p.purchase_cost)
      }));
    }

    // DUES
    else if (active === 'dues') {
      rows = [
        ...data.customerBalances.map(r => ({
          ...r,
          party_type: 'Customer',
          party_name:
            data.customers.find(c => c.id === r.customer_id)?.name || 'Customer'
        })),

        ...data.supplierBalances.map(r => ({
          ...r,
          party_type: 'Supplier',
          party_name:
            data.suppliers.find(c => c.id === r.supplier_id)?.name || 'Supplier',
          due: r.payable
        }))
      ].filter(r => Number(r.due || r.payable) > 0);

      summary = [
        ['Customer Due', formatBDT(totals.customerDue)],
        ['Supplier Due', formatBDT(totals.supplierDue)],
        ['Customer Collection', formatBDT(totals.collection)],
        ['Supplier Paid', formatBDT(totals.supplierPaid)]
      ];

      cols = [
        { key: 'party_type', label: 'Type' },
        { key: 'party_name', label: 'Name' },
        { key: 'due', label: 'Balance', num: true, format: formatBDT }
      ];
    }

    // EXPENSES
    else if (active === 'expenses') {
      rows = data.expenses.filter(r => r.status === 'active');

      summary = [
        ['Expenses', formatBDT(totals.expense)],
        ['Cancelled', formatBDT(sum(data.expenses.filter(r => r.status === 'voided'), 'amount'))],
        ['Entries', String(rows.length)]
      ];

      cols = [
        { key: 'expense_date', label: 'Date', format: v => formatDate(v) },
        { key: 'title', label: 'Expense' },
        { key: 'category_name', label: 'Category' },
        { key: 'payment_method', label: 'Method' },
        { key: 'amount', label: 'Amount', num: true, format: formatBDT }
      ];
    }

    // RETURNS
    else if (active === 'returns') {
      rows = data.returns.filter(r => r.status === 'completed');

      summary = [
        ['Return Value', formatBDT(totals.returnValue)],
        ['Refund Paid', formatBDT(totals.refund)],
        ['Due Adjustment', formatBDT(totals.returnDueAdj)],
        ['Returns', String(rows.length)]
      ];

      cols = [
        { key: 'return_date', label: 'Date', format: v => formatDate(v) },
        { key: 'reason', label: 'Reason' },
        { key: 'refund_amount', label: 'Refund', num: true, format: formatBDT },
        { key: 'due_adjustment', label: 'Due Adj.', num: true, format: formatBDT },
        { key: 'status', label: 'Status' }
      ];
    }

    // CASH RECONCILIATION
    else if (active === 'cash') {
      rows = totals.cashRows;

      summary = [
        ['Sales Payments', formatBDT(totals.salePaymentIn)],
        ['Customer Collections', formatBDT(totals.collection)],
        ['Total Cash In', formatBDT(totals.cashIn)],
        ['Purchase Payments', formatBDT(totals.purchasePaymentOut)],
        ['Supplier Payments', formatBDT(totals.supplierPaid)],
        ['Expenses', formatBDT(totals.expense)],
        ['Refunds', formatBDT(totals.refund)],
        ['Total Cash Out', formatBDT(totals.cashOut)],
        ['Net Cash Flow', formatBDT(totals.netCashFlow)]
      ];

      cols = [
        { key: 'date', label: 'Date', format: v => formatDate(v) },
        { key: 'type', label: 'Transaction' },
        { key: 'party', label: 'Details' },
        { key: 'method', label: 'Method' },
        { key: 'amount', label: 'Amount', num: true, format: formatBDT },
        { key: 'direction', label: 'In/Out' }
      ];
    }

    // COURIER COLLECTION REPORT
    else if (active === 'courier') {
      rows = data.courierSettlements.filter(r => {
        const d = settlementDate(r);
        return d >= from && d <= to;
      });

      const gross = rows.reduce(
        (n, r) => n + settlementGross(r), 0
      );

      const fees = rows.reduce(
        (n, r) => n + settlementFee(r), 0
      );

      const net = rows.reduce(
        (n, r) => n + settlementNet(r), 0
      );

      summary = [
        ['Settlements', String(rows.length), 'Settled orders'],
        ['COD Gross', formatBDT(gross), 'Gross courier COD'],
        ['Courier Fees', formatBDT(fees), 'Deducted by courier'],
        ['Net Received', formatBDT(net), 'Actual amount received']
      ];

      cols = [
        { key: 'received_at', label: 'Received Date', format: v => formatDate(v) },
        { key: 'order_display', label: 'Order' },
        { key: 'courier_name', label: 'Courier' },
        { key: 'gross_display', label: 'Gross COD', num: true, format: formatBDT },
        { key: 'fee_display', label: 'Courier Fee', num: true, format: formatBDT },
        { key: 'net_display', label: 'Net Received', num: true, format: formatBDT },
        { key: 'reference', label: 'Reference' }
      ];

      rows = rows.map(r => {
        const order = data.onlineOrders.find(
          o => String(o.id) === String(r.order_id)
        );

        return {
          ...r,
          received_at: settlementDate(r),
          order_display: order
            ? order.order_no || order.order_number || order.invoice_no || order.id
            : r.order_no || r.order_number || r.order_id || '—',
          courier_name:
            r.courier_name ||
            r.courier ||
            r.provider ||
            order?.courier_name ||
            order?.courier ||
            '—',
          gross_display: settlementGross(r),
          fee_display: settlementFee(r),
          net_display: settlementNet(r),
          reference: r.reference || r.transaction_reference || r.note || '—'
        };
      });

      rows.sort((a, b) =>
        String(b.received_at).localeCompare(String(a.received_at))
      );
    }

    const grid = el('div', { class: 'report-grid' });

    summary.forEach(([label, value, note]) => {
      grid.append(card(label, value, note));
    });

    s.append(grid);

    const exportBtn = el(
      'button',
      {
        class: 'btn',
        onclick: () => exportListPdf({
          title: selectedName,
          subtitle: `${from} to ${to}`,
          shopName: shop.shop_name || '',
          rows,
          columns: cols
        })
      },
      'Export PDF'
    );

    s.append(el('div', { class: 'btn-row' }, exportBtn));

    const tableWrap = el('div', { class: 'table-wrap' });
    const table = el('table', { class: 'table' });

    const thead = el(
      'thead',
      {},
      el(
        'tr',
        {},
        cols.map(c =>
          el('th', { class: c.num ? 'num' : '' }, c.label)
        )
      )
    );

    const tbody = el('tbody');

    rows.slice(0, 500).forEach(r => {
      tbody.append(
        el(
          'tr',
          {},
          cols.map(c =>
            el(
              'td',
              { class: c.num ? 'num' : '' },
              c.format
                ? c.format(r[c.key])
                : (r[c.key] ?? '—')
            )
          )
        )
      );
    });

    table.append(thead, tbody);
    tableWrap.append(table);
    s.append(tableWrap);

    if (rows.length > 500) {
      s.append(
        el(
          'p',
          { class: 'muted' },
          `Showing first 500 of ${rows.length} records. PDF export includes the loaded report rows.`
        )
      );
    }

    if (!rows.length) {
      s.append(
        el(
          'div',
          { class: 'dash-empty' },
          'No transactions in this date range.'
        )
      );
    }
  }
}

// --------------------------------------------------
// ONLINE REPORT CALCULATION
// --------------------------------------------------

function makeOnlineReport(data) {
  const settlementsByOrder = new Map();

  data.courierSettlements.forEach(s => {
    const key = String(s.order_id);

    if (!settlementsByOrder.has(key)) {
      settlementsByOrder.set(key, []);
    }

    settlementsByOrder.get(key).push(s);
  });

  const itemsByOrder = new Map();

  data.onlineOrderItems.forEach(item => {
    const key = String(item.order_id);

    if (!itemsByOrder.has(key)) {
      itemsByOrder.set(key, []);
    }

    itemsByOrder.get(key).push(item);
  });

  const orders = data.onlineOrders.filter(order => {
    const d = onlineOrderDate(order);
    return d >= fromDate(data) && d <= toDate(data);
  });

  let totalOrders = orders.length;
  let orderValue = 0;
  let productsSold = 0;
  let productSales = 0;
  let productCost = 0;
  let deliveryCharge = 0;
  let courierFees = 0;
  let netCollected = 0;
  let profit = 0;
  let unknownOrders = 0;

  const rows = orders.map(order => {
    const key = String(order.id);
    const items = itemsByOrder.get(key) || [];
    const settlements = settlementsByOrder.get(key) || [];

    const delivered = String(order.status || '').toLowerCase() === 'delivered';

    const sales = items.reduce(
      (n, item) => n + money(item.line_total ?? (money(item.price) * money(item.qty))),
      0
    );

    const costMissing = items.some(
      item => item.unit_cost == null || item.line_cost == null
    );

    const cost = items.reduce(
      (n, item) => n + money(item.line_cost),
      0
    );

    const qty = items.reduce(
      (n, item) => n + money(item.qty),
      0
    );

    const delivery = money(order.delivery_charge);

    const fee = settlements.reduce(
      (n, item) => n + settlementFee(item),
      0
    );

    const net = settlements.reduce(
      (n, item) => n + settlementNet(item),
      0
    );

    const hasSettlement = settlements.length > 0;

    const canCalculate =
      delivered &&
      hasSettlement &&
      items.length > 0 &&
      !costMissing;

    const orderProfit = canCalculate
      ? sales + delivery - fee - cost
      : null;

    if (delivered) {
      orderValue += money(order.total ?? order.order_total);
      productsSold += qty;
      productSales += sales;
      productCost += cost;
      deliveryCharge += delivery;
    }

    if (hasSettlement) {
      courierFees += fee;
      netCollected += net;
    }

    if (canCalculate) {
      profit += orderProfit;
    } else if (delivered) {
      unknownOrders++;
    }

    return {
      order_display:
        order.order_no ||
        order.order_number ||
        order.invoice_no ||
        order.id,

      order_date: onlineOrderDate(order),
      status: order.status || '—',
      products_sold: qty,
      product_sales: sales,
      delivery_charge: delivery,
      product_cost: cost,
      courier_fee: fee,
      net_received: hasSettlement ? net : null,
      profit_display: orderProfit,
      profit_status: !delivered
        ? 'Not delivered'
        : !hasSettlement
          ? 'No settlement'
          : costMissing
            ? 'Missing product cost'
            : 'Confirmed'
    };
  });

  return {
    rows,
    totalOrders,
    orderValue,
    productsSold,
    productSales,
    productCost,
    deliveryCharge,
    courierFees,
    netCollected,
    profit,
    unknownOrders
  };
}

function fromDate(data) {
  return data.reportFrom || '';
}

function toDate(data) {
  return data.reportTo || '';
}

function onlineOrderDate(order) {
  return String(
    order.created_at ||
    order.order_date ||
    order.created_on ||
    ''
  ).slice(0, 10);
}

// --------------------------------------------------
// COURIER SETTLEMENT HELPERS
// --------------------------------------------------

function settlementDate(r) {
  return String(
    r.received_at ||
    r.received_date ||
    r.settlement_date ||
    r.settled_at ||
    r.created_at ||
    ''
  ).slice(0, 10);
}

function settlementGross(r) {
  return Number(
    r.gross_cod ??
    r.cod_amount ??
    r.gross_amount ??
    r.amount ??
    0
  ) || 0;
}

function settlementFee(r) {
  return Number(
    r.courier_fee ??
    r.delivery_fee ??
    r.delivery_charge ??
    r.fee ??
    0
  ) || 0;
}

function settlementNet(r) {
  if (r.net_received != null) {
    return Number(r.net_received) || 0;
  }

  if (r.received_amount != null) {
    return Number(r.received_amount) || 0;
  }

  if (r.amount_received != null) {
    return Number(r.amount_received) || 0;
  }

  return settlementGross(r) - settlementFee(r);
}

// --------------------------------------------------
// FETCH DATA
// --------------------------------------------------

async function fetchData(from, to) {
  const [
    sales,
    salePayments,
    purchases,
    purchasePayments,
    returns,
    returnItems,
    expenses,
    duePayments,
    products,
    stock,
    customerBalances,
    supplierBalances,
    customers,
    suppliers
  ] = await Promise.all([
    all(qDate(
      'sales',
      'sale_date',
      from,
      to,
      'id,invoice_no,sale_date,customer_name,subtotal,discount,total,paid,due,cost_total,profit,status,created_at'
    )),

    all(`/rest/v1/sale_payments?select=id,sale_id,amount,method,paid_at&paid_at=gte.${from}T00:00:00%2B06:00&paid_at=lte.${to}T23:59:59%2B06:00`),

    all(qDate(
      'purchases',
      'purchase_date',
      from,
      to,
      'id,supplier_name,purchase_date,subtotal,discount,total,paid,due,status,created_at'
    )),

    all(`/rest/v1/purchase_payments?select=id,purchase_id,amount,method,paid_at&paid_at=gte.${from}T00:00:00%2B06:00&paid_at=lte.${to}T23:59:59%2B06:00`),

    all(qDate(
      'returns',
      'return_date',
      from,
      to,
      'id,sale_id,customer_id,return_date,refund_amount,due_adjustment,reason,status,created_at'
    )),

    all('/rest/v1/return_items?select=id,return_id,product_id,product_name,qty,unit_price,unit_cost,condition'),

    all(qDate(
      'expenses_view',
      'expense_date',
      from,
      to,
      'id,title,amount,expense_date,category_name,payment_method,status,created_at'
    )),

    all(qDate(
      'due_payments',
      'pay_date',
      from,
      to,
      'id,party_type,party_name,amount,method,pay_date,status,receipt_no,created_at'
    )),

    all('/rest/v1/product_list?select=id,product_code,name,barcode,stock,selling_price,low_stock_alert,status,is_low,is_out'),

    all('/rest/v1/product_stock?select=product_id,stock'),

    all('/rest/v1/customer_balances?select=customer_id,due'),

    all('/rest/v1/supplier_balances?select=supplier_id,payable'),

    all('/rest/v1/customers?select=id,name,status'),

    all('/rest/v1/suppliers?select=id,name,status')
  ]);

  const costs = await all(
    '/rest/v1/products?select=id,purchase_cost,selling_price'
  );

  const map = new Map(costs.map(p => [p.id, p]));

  const stockWith = stock.map(x => ({
    ...x,
    ...(map.get(x.product_id) || {})
  }));

  const productsWith = products.map(p => ({
    ...p,
    ...(map.get(p.id) || {})
  }));

  // Online data
  let courierSettlements = [];
  let onlineOrders = [];
  let onlineOrderItems = [];

  try {
    courierSettlements = await all(
      '/rest/v1/courier_settlements?select=*'
    );
  } catch (e) {
    console.warn('Courier settlements unavailable:', e);
  }

  try {
    onlineOrders = await all(
      '/rest/v1/online_orders?select=*'
    );
  } catch (e) {
    console.warn('Online orders unavailable:', e);
  }

  try {
    onlineOrderItems = await all(
      '/rest/v1/online_order_items?select=*'
    );
  } catch (e) {
    console.warn('Online order items unavailable:', e);
  }

  return {
    reportFrom: from,
    reportTo: to,
    sales,
    salePayments,
    purchases,
    purchasePayments,
    returns,
    returnItems,
    expenses,
    duePayments,
    products: productsWith,
    stock: stockWith,
    customerBalances,
    supplierBalances,
    customers,
    suppliers,
    courierSettlements,
    onlineOrders,
    onlineOrderItems
  };
}

// --------------------------------------------------
// NORMAL POS TOTALS
// --------------------------------------------------

function makeTotals(d) {
  const s = d.sales.filter(r => r.status === 'completed');
  const p = d.purchases.filter(r => r.status === 'received');
  const ret = d.returns.filter(r => r.status === 'completed');
  const e = d.expenses.filter(r => r.status === 'active');
  const dp = d.duePayments.filter(r => r.status === 'completed');

  const retItems = d.returnItems.filter(r =>
    ret.some(x => x.id === r.return_id)
  );

  const rv = retItems.reduce(
    (a, r) => a + money(r.qty) * money(r.unit_price),
    0
  );

  const rc = retItems.reduce(
    (a, r) => a + money(r.qty) * money(r.unit_cost),
    0
  );

  const sales = sum(s, 'total');
  const discount = sum(s, 'discount');
  const salePaid = sum(s, 'paid');
  const saleDue = sum(s, 'due');
  const saleProfit = sum(s, 'profit');

  const salePaymentIn = sum(d.salePayments, 'amount');

  const collection = sum(
    dp.filter(r => r.party_type === 'customer'),
    'amount'
  );

  const supplierPaid = sum(
    dp.filter(r => r.party_type === 'supplier'),
    'amount'
  );

  const purchasePaymentOut = sum(d.purchasePayments, 'amount');
  const expense = sum(e, 'amount');
  const refund = sum(ret, 'refund_amount');
  const purchase = sum(p, 'total');

  const customerDue = sum(d.customerBalances, 'due');
  const supplierDue = sum(d.supplierBalances, 'payable');

  const stockQty = d.stock.reduce(
    (a, r) => a + money(r.stock),
    0
  );

  const stockValue = d.stock.reduce(
    (a, r) => a + money(r.stock) * money(r.purchase_cost),
    0
  );

  const stockRetail = d.stock.reduce(
    (a, r) => a + money(r.stock) * money(r.selling_price),
    0
  );

  const cashRows = [
    ...d.salePayments.map(r => ({
      date: r.paid_at,
      type: 'Sale Payment',
      party: d.sales.find(x => x.id === r.sale_id)?.invoice_no || '',
      method: r.method,
      amount: money(r.amount),
      direction: 'In'
    })),

    ...dp.map(r => ({
      date: r.pay_date,
      type: r.party_type === 'customer'
        ? 'Due Collection'
        : 'Supplier Payment',
      party: r.party_name,
      method: r.method,
      amount: money(r.amount),
      direction: r.party_type === 'customer' ? 'In' : 'Out'
    })),

    ...d.purchasePayments.map(r => ({
      date: r.paid_at,
      type: 'Purchase Payment',
      party: d.purchases.find(x => x.id === r.purchase_id)?.supplier_name || '',
      method: r.method,
      amount: money(r.amount),
      direction: 'Out'
    })),

    ...e.map(r => ({
      date: r.expense_date,
      type: 'Expense',
      party: r.title,
      method: r.payment_method,
      amount: money(r.amount),
      direction: 'Out'
    })),

    ...ret.map(r => ({
      date: r.return_date,
      type: 'Sales Return Refund',
      party: r.reason || '',
      method: '—',
      amount: money(r.refund_amount),
      direction: 'Out'
    }))
  ].sort((a, b) =>
    String(b.date).localeCompare(String(a.date))
  );

  const cashIn = salePaymentIn + collection;

  const cashOut =
    purchasePaymentOut +
    supplierPaid +
    expense +
    refund;

  return {
    sales,
    discount,
    salePaid,
    saleDue,
    returnValue: rv,
    netSales: sales - rv,
    profit: saleProfit - rv + rc,
    netProfit: saleProfit - rv + rc - expense,
    purchase,
    purchasePaid: sum(p, 'paid'),
    purchaseDue: sum(p, 'due'),
    supplierPaid,
    collection,
    salePaymentIn,
    purchasePaymentOut,
    expense,
    refund,
    returnDueAdj: sum(ret, 'due_adjustment'),
    customerDue,
    supplierDue,
    stockQty,
    stockValue,
    stockRetail,
    cashIn,
    cashOut,
    netCashFlow: cashIn - cashOut,
    cashRows
  };
}
