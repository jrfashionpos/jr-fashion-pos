
/* JR FASHION POS - CLEAN DASHBOARD
   Task 5.6.1
   Online Sales + Courier Settlement + Profit Audit
*/

import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el } from '../core/ui.js';
import { formatBDT } from '../core/format.js';
import { todayDhaka } from './stock-logic.js';
import * as D from './dashboard-logic.js';

const dateNow = todayDhaka();
const monthStart = dateNow.slice(0, 7) + '-01';

/* =========================
   API HELPERS
========================= */

const get = async (path, headers = {}) => {
  const token = await getAccessToken();
  return request(path, { token, headers });
};

async function all(path, limit = 1000) {
  let result = [];
  let offset = 0;

  while (true) {
    const r = await get(path, {
      Range: `${offset}-${offset + limit - 1}`,
      Prefer: 'count=exact'
    });

    if (!r.ok) {
      throw new Error(r.error || 'Data request failed');
    }

    const rows = r.data || [];

    result.push(...rows);

    if (rows.length < limit || result.length >= 10000) {
      break;
    }

    offset += rows.length;
  }

  return result;
}

const dateQuery = (table, field, from, to, select) =>
  `/rest/v1/${table}?select=${select}` +
  `&${field}=gte.${from}` +
  `&${field}=lte.${to}` +
  `&order=${field}.desc`;

/* =========================
   UI HELPERS
========================= */

function card(label, value, note, color = 'blue', href) {
  return el(
    href ? 'a' : 'div',
    {
      class: 'dash-card',
      'data-color': color,
      href: href || null,
      style: href
        ? 'display:block;text-decoration:none;color:inherit'
        : null
    },
    el('div', { class: 'dash-label' }, label),
    el('div', { class: 'dash-value' }, value),
    note
      ? el('div', { class: 'dash-note' }, note)
      : null
  );
}

function section(title, sub = '') {
  return el(
    'section',
    { class: 'dash-section' },
    el(
      'div',
      { class: 'dash-section-head' },
      el('h2', {}, title),
      sub ? el('small', {}, sub) : null
    )
  );
}

function cardGrid(items) {
  const grid = el('div', { class: 'dash-grid' });

  items.forEach(item => {
    grid.append(card(...item));
  });

  return grid;
}

function row(title, sub, value, extra) {
  return el(
    'div',
    { class: 'dash-row' },
    el(
      'div',
      { class: 'dash-row-main' },
      el('div', { class: 'dash-row-title' }, title),
      sub
        ? el('div', { class: 'dash-row-sub' }, sub)
        : null,
      extra || null
    ),
    el('div', { class: 'dash-row-value' }, value)
  );
}

function chart(rows) {
  const node = el('div', {
    class: 'dash-chart',
    'aria-label': 'Sales chart'
  });

  const max = Math.max(
    1,
    ...rows.map(x => Number(x.amount) || 0)
  );

  rows.forEach(r => {
    const value = Number(r.amount) || 0;

    const wrap = el('div', {
      class: 'dash-bar-wrap',
      title: `${r.label}: ${formatBDT(value)}`
    });

    wrap.append(
      el('div', {
        class: 'dash-bar',
        style: `height:${Math.max(2, value / max * 100)}%`
      }),
      el('div', {
        class: 'dash-bar-label'
      }, r.label)
    );

    node.append(wrap);
  });

  return node;
}

/* =========================
   QUICK MENU
========================= */

function quickMenu() {
  const links = [
    ['↩', 'Sales Return', 'return-new.html'],
    ['◷', 'Return History', 'returns.html'],
    ['🛒', 'Sale List', 'sales.html'],
    ['🛍', 'Purchase List', 'purchases.html'],
    ['৳', 'Due List', 'dues.html'],
    ['♙', 'Customer List', 'customers.html'],
    ['▥', 'Reports', 'reports.html'],
    ['▤', 'Expense List', 'expenses.html'],
    ['▣', 'Products', 'products.html'],
    ['🖨', 'Thermal Printer', 'settings.html#printer'],
    ['⚠', 'Low Stock', 'stock.html?filter=low'],
    ['＋', 'New Sale', 'pos.html']
  ];

  const grid = el('div', { class: 'dash-quick' });

  links.forEach(([icon, title, href]) => {
    grid.append(
      el(
        'a',
        { href: './' + href },
        el('span', {
          class: 'dash-quick-icon'
        }, icon),
        title
      )
    );
  });

  return grid;
}

/* =========================
   LIST HELPERS
========================= */

function showList(parent, title, rows, empty, formatter) {
  const s = section(title);
  const list = el('div', { class: 'dash-list' });

  if (!rows.length) {
    list.append(
      el('div', {
        class: 'dash-empty'
      }, empty)
    );
  } else {
    rows.slice(0, 5).forEach(r => {
      list.append(formatter(r));
    });
  }

  s.append(list);
  parent.append(s);
}

/* =========================
   RECENT DATA
========================= */

async function loadRecent() {
  const [sales, purchases, returns, expenses] =
    await Promise.all([
      all(
        '/rest/v1/sales?select=id,invoice_no,sale_date,customer_name,total,paid,due,status,created_at&order=created_at.desc&limit=5'
      ),
      all(
        '/rest/v1/purchases?select=id,supplier_name,purchase_date,total,paid,due,status,created_at&order=created_at.desc&limit=5'
      ),
      all(
        '/rest/v1/returns?select=id,return_date,refund_amount,due_adjustment,reason,status,created_at&order=created_at.desc&limit=5'
      ),
      all(
        '/rest/v1/expenses_view?select=id,title,amount,expense_date,category_name,status,created_at&order=created_at.desc&limit=5'
      )
    ]);

  return {
    sales,
    purchases,
    returns,
    expenses
  };
}

/* =========================
   BUSINESS DATA
========================= */

async function loadData(from, to) {
  const sales = all(
    dateQuery(
      'sales',
      'sale_date',
      from,
      to,
      'id,invoice_no,sale_date,customer_name,subtotal,discount,total,paid,due,cost_total,profit,status,created_at,note'
    )
  );

  const salePayments = all(
    `/rest/v1/sale_payments?select=id,sale_id,amount,method,paid_at,note&paid_at=gte.${from}T00:00:00%2B06:00&paid_at=lte.${to}T23:59:59%2B06:00&order=paid_at.desc`
  );

  const purchases = all(
    dateQuery(
      'purchases',
      'purchase_date',
      from,
      to,
      'id,supplier_name,purchase_date,subtotal,discount,total,paid,due,status,created_at'
    )
  );

  const purchasePayments = all(
    `/rest/v1/purchase_payments?select=id,purchase_id,amount,method,paid_at,note&paid_at=gte.${from}T00:00:00%2B06:00&paid_at=lte.${to}T23:59:59%2B06:00&order=paid_at.desc`
  );

  const returns = all(
    dateQuery(
      'returns',
      'return_date',
      from,
      to,
      'id,sale_id,customer_id,return_date,refund_amount,due_adjustment,reason,status,created_at'
    )
  );

  const expenses = all(
    dateQuery(
      'expenses_view',
      'expense_date',
      from,
      to,
      'id,title,amount,expense_date,category_id,category_name,payment_method,reference,status,void_reason,created_at'
    )
  );

  const duePayments = all(
    dateQuery(
      'due_payments',
      'pay_date',
      from,
      to,
      'id,party_type,party_name,amount,method,pay_date,status,receipt_no,created_at'
    )
  );

  const [
    S,
    SP,
    P,
    PP,
    R,
    E,
    DP,
    items,
    products,
    stock,
    cb,
    sb,
    customers,
    suppliers
  ] = await Promise.all([
    sales,
    salePayments,
    purchases,
    purchasePayments,
    returns,
    expenses,
    duePayments,
    all(
      '/rest/v1/return_items?select=id,return_id,product_id,product_name,qty,unit_price,unit_cost,condition'
    ),
    all(
      '/rest/v1/product_list?select=id,product_code,name,barcode,stock,selling_price,low_stock_alert,status,is_low,is_out'
    ),
    all(
      '/rest/v1/product_stock?select=product_id,stock'
    ),
    all(
      '/rest/v1/customer_balances?select=customer_id,due'
    ),
    all(
      '/rest/v1/supplier_balances?select=supplier_id,payable'
    ),
    all(
      '/rest/v1/customers?select=id,status'
    ),
    all(
      '/rest/v1/suppliers?select=id,status'
    )
  ]);

  const costProducts = await all(
    '/rest/v1/products?select=id,purchase_cost,selling_price,status'
  );

  const costs = new Map(
    costProducts.map(x => [x.id, x])
  );

  const enriched = stock.map(x => ({
    ...x,
    ...(costs.get(x.product_id) || {})
  }));

  return {
    sales: S,
    salePayments: SP,
    purchases: P,
    purchasePayments: PP,
    returns: R,
    returnItems: items,
    expenses: E,
    duePayments: DP,
    products,
    stock: enriched,
    customerBalances: cb,
    supplierBalances: sb,
    customers,
    suppliers
  };
}

/* =========================
   ONLINE SALES HELPERS
========================= */

function onlineDate(row) {
  return String(
    row.order_date ||
    row.created_at ||
    row.created_on ||
    row.date ||
    ''
  ).slice(0, 10);
}

function settledDate(row) {
  const value =
    row.received_at ||
    row.settlement_date ||
    row.created_at ||
    '';

  if (!value) return '';

  const str = String(value);

  // Date-only values must not shift to another timezone.
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  // Timestamp values use Dhaka local date.
  const date = new Date(str);

  if (Number.isNaN(date.getTime())) {
    return str.slice(0, 10);
  }

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function nonCancelled(row) {
  const status = String(row.status || '').toLowerCase();

  return ![
    'cancelled',
    'canceled',
    'void',
    'deleted',
    'returned'
  ].includes(status);
}

/*
 * Safe numeric helper:
 * null, undefined, empty string are skipped.
 * Prevents null from incorrectly becoming zero
 * before checking fallback fields.
 */

function amount(row, ...keys) {
  for (const key of keys) {
    const value = row?.[key];

    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      continue;
    }

    const number = Number(value);

    if (Number.isFinite(number)) {
      return number;
    }
  }

  return 0;
}

function hasValue(row, ...keys) {
  return keys.some(key =>
    row?.[key] !== null &&
    row?.[key] !== undefined &&
    row?.[key] !== ''
  );
}

function orderProductValue(order) {
  if (hasValue(order, 'subtotal')) {
    return amount(order, 'subtotal');
  }

  if (hasValue(order, 'product_total')) {
    return amount(order, 'product_total');
  }

  return Math.max(
    0,
    amount(
      order,
      'total',
      'grand_total',
      'total_amount',
      'amount',
      'cod_amount',
      'cod_total'
    ) -
    amount(
      order,
      'delivery_fee',
      'shipping_fee',
      'delivery_charge'
    )
  );
}

function orderDelivery(order) {
  return amount(
    order,
    'delivery_fee',
    'shipping_fee',
    'delivery_charge'
  );
}

function orderCOD(order) {
  return amount(
    order,
    'cod_amount',
    'cod_total',
    'total',
    'grand_total',
    'total_amount',
    'amount'
  );
}

function itemQuantity(item) {
  return amount(item, 'qty', 'quantity');
}

function itemCost(item) {
  if (hasValue(item, 'line_cost')) {
    return amount(item, 'line_cost');
  }

  const unitCost = hasValue(
    item,
    'unit_cost',
    'unit_cost_snapshot'
  );

  if (!unitCost) {
    return null;
  }

  return itemQuantity(item) *
    amount(item, 'unit_cost', 'unit_cost_snapshot');
}

function settlementFee(settlement) {
  return amount(
    settlement,
    'courier_fee',
    'delivery_charge'
  );
}

function settlementNet(settlement) {
  if (hasValue(settlement, 'net_received')) {
    return amount(settlement, 'net_received');
  }

  if (hasValue(settlement, 'received_amount')) {
    return amount(settlement, 'received_amount');
  }

  if (hasValue(settlement, 'amount_received')) {
    return amount(settlement, 'amount_received');
  }

  return Math.max(
    0,
    amount(
      settlement,
      'gross_cod',
      'cod_amount',
      'gross_amount'
    ) - settlementFee(settlement)
  );
}

function settlementGross(settlement) {
  return amount(
    settlement,
    'gross_cod',
    'cod_amount',
    'gross_amount'
  );
}

/* =========================
   ONLINE DATA
========================= */

async function loadOnlineData() {
  const [orders, items, settlements] =
    await Promise.all([
      all(
        '/rest/v1/online_orders?select=*'
      ),
      all(
        '/rest/v1/online_order_items?select=*'
      ),
      all(
        '/rest/v1/courier_settlements?select=*'
      )
    ]);

  return {
    orders,
    items,
    settlements
  };
}

/* =========================
   ONLINE SUMMARY
========================= */

function onlineSummary(data, from, to) {
  const orders = (data.orders || []).filter(o =>
    onlineDate(o) >= from &&
    onlineDate(o) <= to &&
    nonCancelled(o)
  );

  const orderIds = new Set(
    orders.map(o => String(o.id))
  );

  const items = (data.items || []).filter(i =>
    orderIds.has(String(i.order_id))
  );

  const itemQty = items.reduce(
    (total, item) =>
      total + itemQuantity(item),
    0
  );

  const orderValue = orders.reduce(
    (total, order) =>
      total + orderProductValue(order),
    0
  );

  const customerDelivery = orders.reduce(
    (total, order) =>
      total + orderDelivery(order),
    0
  );

  const codGross = orders.reduce(
    (total, order) =>
      total + orderCOD(order),
    0
  );

  const settlements = (data.settlements || []).filter(s =>
    orderIds.has(String(s.order_id))
  );

  const courierFee = settlements.reduce(
    (total, s) =>
      total + settlementFee(s),
    0
  );

  const received = settlements.reduce(
    (total, s) =>
      total + settlementNet(s),
    0
  );

  const grossSettled = settlements.reduce(
    (total, s) =>
      total + settlementGross(s),
    0
  );

  /* Delivered orders only */
  const delivered = orders.filter(o =>
    String(o.status || '').toLowerCase() === 'delivered'
  );

  const deliveredIds = new Set(
    delivered.map(o => String(o.id))
  );

  const deliveredItems = items.filter(i =>
    deliveredIds.has(String(i.order_id))
  );

  /*
   * Each delivered order must have its items.
   * Every item must have a valid cost.
   */

  const deliveredCostKnown =
    delivered.length === 0 ||
    delivered.every(order => {
      const orderItems = deliveredItems.filter(i =>
        String(i.order_id) === String(order.id)
      );

      return (
        orderItems.length > 0 &&
        orderItems.every(i => itemCost(i) !== null)
      );
    });

  const deliveredCost = deliveredItems.reduce(
    (total, item) => {
      const cost = itemCost(item);

      return total + (cost === null ? 0 : cost);
    },
    0
  );

  const deliveredValue = delivered.reduce(
    (total, order) =>
      total + orderProductValue(order),
    0
  );

  const deliveredDelivery = delivered.reduce(
    (total, order) =>
      total + orderDelivery(order),
    0
  );

  const deliveredSettlements = settlements.filter(s =>
    deliveredIds.has(String(s.order_id))
  );

  /*
   * Profit requires a settlement for every delivered order.
   * Missing settlement means courier fee is unknown.
   */

  const deliveredSettled =
    delivered.length === 0 ||
    delivered.every(order =>
      deliveredSettlements.some(s =>
        String(s.order_id) === String(order.id)
      )
    );

  const deliveredFees = deliveredSettlements.reduce(
    (total, settlement) =>
      total + settlementFee(settlement),
    0
  );

  const profit =
    deliveredCostKnown && deliveredSettled
      ? deliveredValue +
        deliveredDelivery -
        deliveredCost -
        deliveredFees
      : null;

  /*
   * Delivered orders without settlement.
   * Outstanding COD is based on order total.
   */

  const outstanding = delivered
    .filter(order =>
      !deliveredSettlements.some(s =>
        String(s.order_id) === String(order.id)
      )
    )
    .reduce(
      (total, order) =>
        total + orderCOD(order),
      0
    );

  /*
   * Collection totals use settlement received date,
   * not the original order date.
   */

  const receivedInPeriod = (data.settlements || []).filter(s => {
    const date = settledDate(s);

    return date >= from && date <= to;
  });

  const collectionGross = receivedInPeriod.reduce(
    (total, s) =>
      total + settlementGross(s),
    0
  );

  const collectionFees = receivedInPeriod.reduce(
    (total, s) =>
      total + settlementFee(s),
    0
  );

  const collectionReceived = receivedInPeriod.reduce(
    (total, s) =>
      total + settlementNet(s),
    0
  );

  return {
    orderCount: orders.length,
    productQty: itemQty,

    orderValue,
    customerDelivery,
    codGross,

    courierFee,
    received,
    settlementGross: grossSettled,

    outstanding,

    profit,
    profitUnknown:
      !deliveredCostKnown ||
      !deliveredSettled,

    collectionGross,
    collectionFees,
    collectionReceived,

    settledCount: settlements.length
  };
}

/* =========================
   ONLINE DASHBOARD CARDS
========================= */

function onlineCards(parent, summary, title, subtitle) {
  const s = section(title, subtitle);

  s.append(cardGrid([
    [
      'Online Order Value',
      formatBDT(summary.orderValue),
      'Non-cancelled orders in period',
      'blue'
    ],
    [
      'Online Orders',
      summary.orderCount,
      'Orders placed in period',
      'purple'
    ],
    [
      'Products Sold',
      summary.productQty.toLocaleString('en-IN'),
      'Quantity in order items',
      'teal'
    ],
    [
      'COD Gross',
      formatBDT(summary.codGross),
      'COD amount from orders',
      'orange'
    ],
    [
      'Courier Fees',
      formatBDT(summary.courierFee),
      'Fees recorded for these orders',
      'red'
    ],
    [
      'Net Collected',
      formatBDT(summary.received),
      'Net settlement received',
      'green'
    ],
    [
      'Courier Outstanding',
      formatBDT(summary.outstanding),
      'Delivered orders not yet settled',
      'orange'
    ],
    [
      'Online Profit',
      summary.profit === null
        ? 'Unknown'
        : formatBDT(summary.profit),
      summary.profitUnknown
        ? 'Missing cost or settlement data'
        : 'Delivered-order profit after courier fees',
      'teal'
    ]
  ]));

  const detail = el(
    'details',
    { class: 'dash-details' },
    el(
      'summary',
      { class: 'btn dash-more' },
      'Collection details'
    )
  );

  detail.append(cardGrid([
    [
      'Gross Settled',
      formatBDT(summary.collectionGross),
      'Settlement COD gross by received date',
      'blue'
    ],
    [
      'Courier Fees',
      formatBDT(summary.collectionFees),
      'Fees by settlement received date',
      'red'
    ],
    [
      'Net Collection',
      formatBDT(summary.collectionReceived),
      'Cash received by settlement date',
      'green'
    ]
  ]));

  s.append(detail);
  parent.append(s);
}

/* =========================
   DASHBOARD INITIALIZATION
========================= */

export async function initDashboard(ctx) {
  const page = document.querySelector('#dashboardPage');
  const refresh = document.querySelector('#refreshDashboard');

  if (!page) {
    throw new Error('Dashboard page element not found');
  }

  let busy = false;

  async function run() {
    if (busy) return;

    busy = true;

    // Remove previous refresh error.
    page.querySelectorAll('.dashboard-load-error')
      .forEach(node => node.remove());

    const currentRefresh = page.querySelector(
      '#refreshDashboard'
    );

    if (currentRefresh) {
      currentRefresh.disabled = true;
      currentRefresh.textContent = 'Loading…';
    }

    try {
      const [month, today, recent, online] =
        await Promise.all([
          loadData(monthStart, dateNow),
          loadData(dateNow, dateNow),
          loadRecent(),
          loadOnlineData()
        ]);

      render(
        page,
        month,
        today,
        recent,
        online,
        run
      );

    } catch (error) {
      const errorBox = el(
        'div',
        { class: 'alert dashboard-load-error' },
        el(
          'strong',
          {},
          'Dashboard data could not be loaded'
        ),
        String(error.message || error),
        ' Check that the setup SQL and Expenses update have been applied.'
      );

      page.append(errorBox);

    } finally {
      busy = false;

      const current = page.querySelector(
        '#refreshDashboard'
      );

      if (current) {
        current.disabled = false;
        current.textContent = '↻ Refresh';
      }
    }
  }

  if (refresh) {
    refresh.addEventListener('click', run);
  }

  await run();
}

/* =========================
   MAIN RENDER
========================= */

function render(
  page,
  monthData,
  todayData,
  recentData,
  onlineData,
  refreshRun
) {
  page.textContent = '';

  page.append(
    el(
      'div',
      { class: 'page-header' },
      el('h1', {}, 'Dashboard'),
      el(
        'button',
        {
          class: 'btn',
          id: 'refreshDashboard'
        },
        '↻ Refresh'
      )
    )
  );

  page.querySelector('#refreshDashboard')
    .addEventListener('click', refreshRun);

  const t = D.summarize(todayData);
  const m = D.summarize(monthData);

  const onlineToday = onlineSummary(
    onlineData,
    dateNow,
    dateNow
  );

  const onlineMonth = onlineSummary(
    onlineData,
    monthStart,
    dateNow
  );

  const titleDate = new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: 'Asia/Dhaka',
      weekday: 'long',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }
  ).format(
    new Date(dateNow + 'T12:00:00+06:00')
  );

  /* =========================
     TODAY OVERVIEW
  ========================= */

  const today = section(
    'Today Overview',
    titleDate
  );

  today.append(cardGrid([
    [
      'Total Sales',
      formatBDT(t.salesTotal),
      'Today’s total sales',
      'blue'
    ],
    [
      'Sale Paid',
      formatBDT(t.salePaid),
      'Paid against today’s sales',
      'green'
    ],
    [
      'New Due',
      formatBDT(t.newDue),
      'Due from today’s sales',
      'orange'
    ],
    [
      'Due Collection',
      formatBDT(t.collectionIn),
      'Customer due collected today',
      'purple'
    ],
    [
      'Cash In',
      formatBDT(t.cashIn),
      'Sales payments + due collection',
      'green'
    ],
    [
      'Profit',
      formatBDT(t.profit),
      'Profit after return adjustment',
      'teal'
    ],
    [
      'Expense',
      formatBDT(t.expense),
      'Active expenses today',
      'red'
    ],
    [
      'Purchase',
      formatBDT(t.purchasesTotal),
      'Total purchase today',
      'blue'
    ]
  ]));

  const tDetails = el(
    'details',
    { class: 'dash-details' },
    el(
      'summary',
      { class: 'btn dash-more' },
      'View all today details'
    )
  );

  tDetails.append(cardGrid([
    [
      'Sales Discount',
      formatBDT(t.discount),
      'Discount given',
      'orange'
    ],
    [
      'Net Sales',
      formatBDT(t.netSales),
      'Sales less discount & returns',
      'blue'
    ],
    [
      'Sales Return',
      formatBDT(t.returnValue),
      'Returned item value',
      'red'
    ],
    [
      'Refund Paid',
      formatBDT(t.refund),
      'Refund amount recorded',
      'red'
    ],
    [
      'Purchase Discount',
      formatBDT(t.purchaseDiscount),
      'Discount on purchases',
      'orange'
    ],
    [
      'Purchase Paid',
      formatBDT(t.purchasePaid),
      'Paid on today’s purchases',
      'green'
    ],
    [
      'Purchase Due',
      formatBDT(t.purchaseDue),
      'Due from today’s purchases',
      'orange'
    ],
    [
      'Supplier Payment',
      formatBDT(t.supplierPayment),
      'Supplier due paid today',
      'purple'
    ],
    [
      'Cash Out',
      formatBDT(t.cashOut),
      'Purchases + dues + expense + refund',
      'red'
    ],
    [
      'Net Cash Flow',
      formatBDT(t.netCashFlow),
      'Cash in less cash out',
      'teal'
    ],
    [
      'Net Profit',
      formatBDT(t.profitAfterExpense),
      'Profit less expenses',
      'green'
    ]
  ]));

  today.append(tDetails);
  page.append(today);

  /* =========================
     ONLINE TODAY
  ========================= */

  onlineCards(
    page,
    onlineToday,
    'Online Sales · Today',
    'Orders by order date; collections by settlement received date'
  );

  /* =========================
     CURRENT DUE
  ========================= */

  const cur = section(
    'Current Due',
    'Current business balance'
  );

  cur.append(cardGrid([
    [
      'Customer Due',
      formatBDT(m.customerDue),
      'All customers’ current due (opening due included) · tap to open',
      'orange',
      './dues.html'
    ],
    [
      'Supplier Due',
      formatBDT(m.supplierDue),
      'All suppliers’ current payable · tap to open',
      'red',
      './dues.html'
    ]
  ]));

  page.append(cur);

  /* =========================
     MONTH OVERVIEW
  ========================= */

  const monthTitle = new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: 'Asia/Dhaka',
      month: 'long',
      year: 'numeric'
    }
  ).format(
    new Date(dateNow + 'T12:00:00+06:00')
  );

  const mo = section(
    'Month Overview',
    monthTitle + ' · month to date'
  );

  mo.append(cardGrid([
    [
      'Total Sales',
      formatBDT(m.salesTotal),
      'Month’s total sales',
      'blue'
    ],
    [
      'Sale Paid',
      formatBDT(m.salePaid),
      'Paid from this month’s sales',
      'green'
    ],
    [
      'New Due',
      formatBDT(m.newDue),
      'Due from this month’s sales',
      'orange'
    ],
    [
      'Due Collection',
      formatBDT(m.collectionIn),
      'Collected this month',
      'purple'
    ],
    [
      'Cash In',
      formatBDT(m.cashIn),
      'Sales payments + collection',
      'green'
    ],
    [
      'Profit',
      formatBDT(m.profit),
      'Profit after return adjustment',
      'teal'
    ],
    [
      'Expense',
      formatBDT(m.expense),
      'Month’s expenses',
      'red'
    ],
    [
      'Purchase',
      formatBDT(m.purchasesTotal),
      'Month’s purchases',
      'blue'
    ]
  ]));

  const mDetails = el(
    'details',
    { class: 'dash-details' },
    el(
      'summary',
      { class: 'btn dash-more' },
      'View all monthly details'
    )
  );

  mDetails.append(cardGrid([
    [
      'Sales Discount',
      formatBDT(m.discount),
      'Month discount',
      'orange'
    ],
    [
      'Net Sales',
      formatBDT(m.netSales),
      'After discounts & returns',
      'blue'
    ],
    [
      'Sales Return',
      formatBDT(m.returnValue),
      'Month returns',
      'red'
    ],
    [
      'Refund Paid',
      formatBDT(m.refund),
      'Refunds recorded',
      'red'
    ],
    [
      'Purchase Discount',
      formatBDT(m.purchaseDiscount),
      'Discount on purchases',
      'orange'
    ],
    [
      'Purchase Paid',
      formatBDT(m.purchasePaid),
      'Paid on purchases',
      'green'
    ],
    [
      'Purchase Due',
      formatBDT(m.purchaseDue),
      'New purchase due',
      'orange'
    ],
    [
      'Supplier Payment',
      formatBDT(m.supplierPayment),
      'Supplier due payments',
      'purple'
    ],
    [
      'Cash Out',
      formatBDT(m.cashOut),
      'Total cash outflow',
      'red'
    ],
    [
      'Net Cash Flow',
      formatBDT(m.netCashFlow),
      'Cash in less cash out',
      'teal'
    ],
    [
      'Net Profit',
      formatBDT(m.profitAfterExpense),
      'After expenses',
      'green'
    ]
  ]));

  mo.append(mDetails);
  page.append(mo);

  /* =========================
     ONLINE MONTH
  ========================= */

  onlineCards(
    page,
    onlineMonth,
    'Online Sales · Month to Date',
    'Current month · orders and received settlements shown separately'
  );

  /* =========================
     BUSINESS POSITION
  ========================= */

  const bp = section(
    'Business Position',
    'Current inventory & records'
  );

  bp.append(cardGrid([
    [
      'Stock Quantity',
      m.stockQty.toLocaleString('en-IN'),
      'Current units in stock',
      'blue'
    ],
    [
      'Stock Value',
      formatBDT(m.stockValue),
      'At purchase cost',
      'purple'
    ],
    [
      'Stock at Selling Price',
      formatBDT(m.stockRetail),
      'Potential sales value',
      'teal'
    ],
    [
      'Products',
      m.productCount,
      'Active & inactive products',
      'blue'
    ],
    [
      'Active Products',
      m.activeProductCount,
      'Available products',
      'green'
    ],
    [
      'Low Stock',
      m.low.length,
      'At/below alert level',
      'orange'
    ],
    [
      'Out of Stock',
      m.out.length,
      'Zero or negative stock',
      'red'
    ],
    [
      'Sales Count',
      m.salesCount,
      'Month to date',
      'blue'
    ],
    [
      'Purchase Count',
      m.purchaseCount,
      'Month to date',
      'purple'
    ],
    [
      'Return Count',
      m.returnCount,
      'Month to date',
      'orange'
    ],
    [
      'Expense Count',
      m.expenseCount,
      'Month to date',
      'red'
    ],
    [
      'Customers',
      monthData.customers.length,
      'Customer records',
      'teal'
    ],
    [
      'Suppliers',
      monthData.suppliers.length,
      'Supplier records',
      'purple'
    ]
  ]));

  page.append(bp);

  /* =========================
     SALES TREND
  ========================= */

  const chartSec = section(
    'Sales Trend',
    'Daily sales · this month'
  );

  chartSec.append(
    chart(dailyBars(monthData.sales, dateNow))
  );

  page.append(chartSec);

  /* =========================
     RECENT SALES
  ========================= */

  showList(
    page,
    'Recent Sales',
    recentData.sales,
    'No sales yet',
    r => row(
      r.invoice_no,
      r.customer_name,
      formatBDT(r.total),
      el(
        'span',
        {
          class: 'dash-badge ' +
            (r.due > 0 ? 'warn' : '')
        },
        r.due > 0 ? 'Due' : 'Paid'
      )
    )
  );

  /* =========================
     RECENT PURCHASES
  ========================= */

  showList(
    page,
    'Recent Purchases',
    recentData.purchases,
    'No purchases yet',
    r => row(
      r.supplier_name || 'Purchase',
      r.purchase_date,
      formatBDT(r.total),
      el(
        'span',
        { class: 'dash-badge' },
        r.due > 0 ? 'Due' : 'Paid'
      )
    )
  );

  /* =========================
     RECENT RETURNS
  ========================= */

  showList(
    page,
    'Recent Returns',
    recentData.returns,
    'No returns recorded',
    r => row(
      r.customer_id
        ? 'Customer Return'
        : 'Return',
      r.return_date,
      formatBDT(
        Number(r.refund_amount || 0) +
        Number(r.due_adjustment || 0)
      ),
      el(
        'span',
        { class: 'dash-badge' },
        r.status || ''
      )
    )
  );

  /* =========================
     RECENT EXPENSES
  ========================= */

  showList(
    page,
    'Recent Expenses',
    recentData.expenses,
    'No expenses recorded',
    r => row(
      r.title,
      r.category_name || r.expense_date,
      formatBDT(r.amount),
      el(
        'span',
        { class: 'dash-badge' },
        r.status || ''
      )
    )
  );

  /* =========================
     STOCK ALERTS
  ========================= */

  const alert = section(
    'Stock Alerts',
    'Reorder & availability'
  );

  const alertList = el(
    'div',
    { class: 'dash-list' }
  );

  const allAlerts = [
    ...m.out.map(r => ({
      ...r,
      kind: 'Out of stock'
    })),
    ...m.low.map(r => ({
      ...r,
      kind: 'Low stock'
    }))
  ].slice(0, 8);

  if (!allAlerts.length) {
    alertList.append(
      el(
        'div',
        { class: 'dash-empty' },
        'No low or out-of-stock items.'
      )
    );
  } else {
    allAlerts.forEach(r => {
      alertList.append(
        row(
          r.name,
          (r.product_code || '') +
            ' · ' +
            r.kind,
          `${Number(r.stock || 0).toLocaleString()} pcs`,
          el(
            'span',
            {
              class: 'dash-badge ' +
                (r.is_out ? 'danger' : 'warn')
            },
            r.kind
          )
        )
      );
    });
  }

  alert.append(
    alertList,
    el(
      'a',
      {
        class: 'btn dash-more',
        href: './stock.html'
      },
      'Open Stock Management'
    )
  );

  page.append(alert);

  /* =========================
     DUE ALERTS
  ========================= */

  const dues = section(
    'Due Alerts',
    'Current outstanding balances'
  );

  dues.append(cardGrid([
    [
      'Customer Due',
      formatBDT(m.customerDue),
      'Receivable',
      'orange',
      './dues.html'
    ],
    [
      'Supplier Due',
      formatBDT(m.supplierDue),
      'Payable',
      'red',
      './dues.html'
    ]
  ]));

  dues.append(
    el(
      'a',
      {
        class: 'btn dash-more',
        href: './dues.html'
      },
      'Open Due Management'
    )
  );

  page.append(dues);

  /* =========================
     QUICK MENU
  ========================= */

  const q = section(
    'Quick Menu',
    'Frequently used options'
  );

  q.append(quickMenu());
  page.append(q);
}

/* =========================
   DAILY SALES CHART
========================= */

function dailyBars(sales, now) {
  const map = new Map();

  for (const sale of sales) {
    const date = String(sale.sale_date || '').slice(0, 10);

    if (!date) continue;

    map.set(
      date,
      (map.get(date) || 0) +
      (Number(sale.total) || 0)
    );
  }

  const current = new Date(
    now + 'T12:00:00+06:00'
  );

  const start = new Date(current);

  start.setDate(
    current.getDate() -
    Math.min(13, current.getDate() - 1)
  );

  const out = [];

  for (
    let i = 0;
    i <= current.getDate() - start.getDate();
    i++
  ) {
    const date = new Date(start);

    date.setDate(start.getDate() + i);

    const label = new Intl.DateTimeFormat(
      'en-GB',
      {
        timeZone: 'Asia/Dhaka',
        day: '2-digit'
      }
    ).format(date);

    const key = new Intl.DateTimeFormat(
      'en-CA',
      {
        timeZone: 'Asia/Dhaka'
      }
    ).format(date);

    out.push({
      label,
      amount: map.get(key) || 0
    });
  }

  return out;
}
