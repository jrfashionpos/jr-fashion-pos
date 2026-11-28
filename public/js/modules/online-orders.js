// FILE: public/js/modules/online-orders.js
// JR FASHION POS
// Task 5.6.11 - Online Orders Null Display Fix
// Courier Settlement Logic Preserved

import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, openModal } from '../core/ui.js';
import { formatBDT, formatDateTime, formatDate } from '../core/format.js';
import { urlOf } from '../core/photo-upload.js';
import { telLink, waLink } from '../shop/shop-logic.js';
import { ordersQuery, STATUS, PAGE_SIZE } from './online-orders-logic.js';

const empty = (title, text) =>
  el('div', { class: 'empty' },
    el('strong', {}, title),
    text
  );

const STATUS_OPTIONS = [
  ['pending', 'Pending'],
  ['confirmed', 'Confirmed'],
  ['processing', 'Processing'],
  ['shipping', 'Shipping / Delivery-তে'],
  ['delivered', 'Delivered'],
  ['cancelled', 'Cancelled'],
  ['returned', 'Returned']
];

const DELIVERY_OPTIONS = [
  ['courier', 'Courier Delivery'],
  ['own_delivery', 'Own Delivery'],
  ['customer_pickup', 'Customer Pickup']
];

// --------------------------------------------------
// SAFE DATA HELPERS
// --------------------------------------------------

function cleanText(value, fallback = '') {
  if (value === null || value === undefined) return fallback;

  const text = String(value).trim();

  if (
    !text ||
    /^(null|undefined|nan|nullnull)$/i.test(text)
  ) {
    return fallback;
  }

  return text;
}

function safeDateTime(value) {
  const text = cleanText(value);

  if (!text) return '—';

  const date = new Date(text);

  if (Number.isNaN(date.getTime())) return '—';

  return formatDateTime(date.toISOString());
}

function safeDate(value) {
  const text = cleanText(value);

  if (!text) return '—';

  const date = new Date(text);

  if (Number.isNaN(date.getTime())) return '—';

  return formatDate(date.toISOString());
}

function money(value) {
  const amount = Number(value);

  return formatBDT(
    Number.isFinite(amount) ? amount : 0
  );
}

function historyStatus(value) {
  const status = cleanText(value);

  if (!status) return 'Unknown';

  return STATUS[status]?.[0] || status;
}

function dhakaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const get = type =>
    parts.find(p => p.type === type)?.value;

  return `${get('year')}-${get('month')}-${get('day')}`;
}

function makeSelect(options, selected) {
  const select = el('select', { class: 'input' });

  options.forEach(([value, label]) => {
    const option = el('option', { value }, label);
    option.value = value;
    option.selected = value === selected;
    select.append(option);
  });

  return select;
}

// --------------------------------------------------
// ORDER HISTORY
// --------------------------------------------------

async function showOrderHistory(order, token) {
  const orderNo = cleanText(order.order_no, '—');

  const content = el(
    'div',
    {},
    el('p', { class: 'muted' }, 'Loading order history...')
  );

  const modal = openModal({
    title: 'Order History — ON-' + orderNo,
    content
  });

  modal.footer.append(
    el('button', {
      class: 'btn',
      type: 'button',
      onclick: modal.close
    }, 'Close')
  );

  const result = await request(
    '/rest/v1/online_order_activity?select=*&order_id=eq.' +
      encodeURIComponent(order.id) +
      '&order=created_at.asc',
    { token }
  );

  if (!result.ok) {
    content.replaceChildren(
      empty(
        'History could not load',
        result.error || 'Please try again.'
      )
    );
    return;
  }

  const records = result.data || [];

  if (!records.length) {
    content.replaceChildren(
      empty(
        'No history available',
        'No activity has been recorded yet.'
      )
    );
    return;
  }

  content.replaceChildren(
    el('div', { class: 'order-history' },

      ...records.map((item, index) => {
        const activity = cleanText(item.activity_type);

        const title =
          activity === 'created'
            ? 'Order Created'
            : activity === 'status_changed'
              ? 'Status Changed'
              : cleanText(activity, 'Order Activity');

        const oldStatus = cleanText(item.old_status);
        const newStatus = cleanText(item.new_status);
        const description = cleanText(item.description);

        return el('div', {
          class: 'list-card',
          style: 'margin-bottom:var(--s2);padding:var(--s3)'
        },

          el('div', { class: 'row' },
            el('strong', {}, title),
            el('span', { class: 'muted' }, '#' + (index + 1))
          ),

          item.created_at
            ? el('div', { class: 'muted' },
                safeDateTime(item.created_at)
              )
            : null,

          oldStatus || newStatus
            ? el('div', { style: 'margin-top:var(--s2)' },

                oldStatus
                  ? el('span', {
                      class: 'badge badge-warn'
                    }, historyStatus(oldStatus))
                  : null,

                oldStatus && newStatus ? ' → ' : '',

                newStatus
                  ? el('span', {
                      class: 'badge badge-info'
                    }, historyStatus(newStatus))
                  : null
              )
            : null,

          description
            ? el('p', {
                style: 'margin-top:var(--s2)'
              }, description)
            : null
        );
      })
    )
  );
}

// --------------------------------------------------
// COURIER SETTLEMENT
// --------------------------------------------------

function settlementSection(order, token, reload) {
  const section = el('div', {
    class: 'settlement-section',
    style: [
      'margin-top:var(--s3)',
      'padding:var(--s3)',
      'border:1px solid var(--border)',
      'border-radius:var(--radius)',
      'min-width:0',
      'overflow:hidden'
    ].join(';')
  });

  async function loadSettlement() {
    const result = await request(
      '/rest/v1/courier_settlements?select=*&order_id=eq.' +
        encodeURIComponent(order.id) +
        '&limit=1',
      { token }
    );

    if (!result.ok) {
      section.replaceChildren(
        el('h3', {}, 'Courier Settlement'),
        empty(
          'Could not load settlement',
          result.error || 'Try again.'
        )
      );
      return;
    }

    const record = result.data?.[0];

    if (record) {
      const reference = cleanText(
        record.reference || record.transaction_reference
      );

      const note = cleanText(record.note);

      section.replaceChildren(
        el('h3', {}, 'Courier Settlement'),

        el('span', {
          class: 'badge badge-success'
        }, 'Payment Received'),

        el('div', {
          class: 'row',
          style: 'margin-top:var(--s2)'
        },
          el('span', {}, 'Gross COD'),
          el('strong', {}, money(record.gross_cod))
        ),

        el('div', { class: 'row' },
          el('span', {}, 'Courier Fee'),
          el('strong', {}, money(record.courier_fee))
        ),

        el('div', { class: 'row' },
          el('span', {}, 'Net Received'),
          el('strong', {}, money(record.net_received))
        ),

        el('div', {
          class: 'row',
          style: [
            'align-items:flex-start',
            'gap:12px',
            'min-width:0'
          ].join(';')
        },
          el('span', {}, 'Received Date'),

          el('strong', {
            style: [
              'text-align:right',
              'white-space:nowrap',
              'line-height:1.5'
            ].join(';')
          }, safeDate(record.received_at))
        ),

        reference
          ? el('p', {
              class: 'help',
              style: 'overflow-wrap:anywhere'
            }, 'Reference: ' + reference)
          : null,

        note
          ? el('p', {
              class: 'help',
              style: 'overflow-wrap:anywhere'
            }, 'Note: ' + note)
          : null,

        el('p', { class: 'help' },
          'Payment has already been recorded for this order.'
        )
      );

      return;
    }

    showSettlementForm();
  }

  function showSettlementForm() {
    const gross = Number(order.total || 0);

    const feeInput = el('input', {
      class: 'input',
      type: 'number',
      inputmode: 'decimal',
      min: '0',
      step: '0.01',
      placeholder: 'Courier charge'
    });

    feeInput.value = '0';

    const dateInput = el('input', {
      class: 'input',
      type: 'date'
    });

    dateInput.value = dhakaToday();

    const referenceInput = el('input', {
      class: 'input',
      type: 'text',
      maxlength: 150,
      placeholder: 'Transaction / reference number (optional)'
    });

    const noteInput = el('textarea', {
      class: 'input',
      rows: 2,
      maxlength: 1000,
      placeholder: 'Settlement note (optional)'
    });

    const netValue = el('strong', {}, money(gross));

    feeInput.addEventListener('input', () => {
      const fee = Number(feeInput.value || 0);
      netValue.textContent = money(gross - fee);
    });

    const message = el('p', { class: 'help' });

    const saveButton = el('button', {
      class: 'btn btn-primary',
      type: 'button'
    }, 'Confirm Payment Received');

    saveButton.addEventListener('click', async () => {
      const fee = Number(feeInput.value || 0);

      if (!Number.isFinite(fee) || fee < 0 || fee > gross) {
        message.textContent =
          'Please enter a valid courier charge.';
        feeInput.focus();
        return;
      }

      if (!dateInput.value) {
        message.textContent = 'Please select received date.';
        dateInput.focus();
        return;
      }

      const receivedAt = new Date(
        dateInput.value + 'T12:00:00+06:00'
      ).toISOString();

      saveButton.disabled = true;
      saveButton.textContent = 'Saving...';
      message.textContent = '';

      const result = await request(
        '/rest/v1/rpc/record_courier_settlement',
        {
          method: 'POST',
          token: await getAccessToken(),
          body: {
            p_order_id: order.id,
            p_courier_fee: fee,
            p_received_at: receivedAt,
            p_reference: cleanText(referenceInput.value) || null,
            p_note: cleanText(noteInput.value) || null
          }
        }
      );

      saveButton.disabled = false;
      saveButton.textContent = 'Confirm Payment Received';

      if (!result.ok) {
        message.textContent =
          result.error || 'Could not save settlement.';
        return;
      }

      message.textContent =
        'Payment received successfully.';

      await loadSettlement();
      await reload();
    });

    section.replaceChildren(
      el('h3', {}, 'Courier Payment / COD Settlement'),

      el('div', { class: 'row' },
        el('span', {}, 'Total COD'),
        el('strong', {}, money(gross))
      ),

      el('div', { class: 'field' },
        el('label', { class: 'label' }, 'Courier Charge'),
        feeInput
      ),

      el('div', { class: 'row' },
        el('span', {}, 'Net Money Received'),
        netValue
      ),

      el('div', { class: 'field' },
        el('label', { class: 'label' }, 'Payment Received Date'),
        dateInput
      ),

      el('div', { class: 'field' },
        el('label', { class: 'label' }, 'Reference Number'),
        referenceInput
      ),

      el('div', { class: 'field' },
        el('label', { class: 'label' }, 'Settlement Note'),
        noteInput
      ),

      el('p', { class: 'help' },
        'টাকা বাস্তবে পাওয়ার পর Confirm করবেন।'
      ),

      saveButton,
      message
    );
  }

  section.append(
    el('h3', {}, 'Courier Settlement'),
    el('p', { class: 'muted' }, 'Loading settlement...')
  );

  loadSettlement();

  return section;
}

// --------------------------------------------------
// ORDER CARD
// --------------------------------------------------

function orderCard(o, couriers, token, reload) {
  const status = cleanText(o.status, 'pending');
  const [label, cls] = STATUS[status] || [status, ''];

  // Clean customer information
  const orderNo = cleanText(o.order_no, '—');
  const customerName = cleanText(o.customer_name, 'Customer');
  const mobile = cleanText(o.mobile);
  const address = [
    cleanText(o.address),
    cleanText(o.district)
  ].filter(Boolean).join(', ') || '—';

  const customerNote = cleanText(o.note);

  const items = [...(o.online_order_items || [])]
    .sort((a, b) =>
      cleanText(a.product_name).localeCompare(
        cleanText(b.product_name)
      )
    );

  const statusSelect = makeSelect(
    STATUS_OPTIONS,
    status
  );

  const deliverySelect = makeSelect(
    DELIVERY_OPTIONS,
    cleanText(o.delivery_method, 'courier')
  );

  const courierSelect = el('select', {
    class: 'input'
  });

  courierSelect.append(
    el('option', { value: '' }, 'Select courier')
  );

  couriers.filter(c => c.active).forEach(c => {
    const name = cleanText(c.name);

    if (!name) return;

    const option = el('option', { value: name }, name);
    option.selected = name === cleanText(o.courier_name);
    courierSelect.append(option);
  });

  const trackingInput = el('input', {
    class: 'input',
    type: 'text',
    maxlength: 100,
    placeholder: 'Tracking / Consignment Number'
  });

  trackingInput.value = cleanText(o.tracking_number);

  const adminNote = el('textarea', {
    class: 'input',
    rows: 2,
    maxlength: 1000,
    placeholder: 'Admin note (optional)'
  });

  adminNote.value = cleanText(o.admin_note);

  const courierField = el('div', { class: 'field' },
    el('label', { class: 'label' }, 'Courier company'),
    courierSelect
  );

  const trackingField = el('div', { class: 'field' },
    el('label', { class: 'label' }, 'Tracking number'),
    trackingInput
  );

  const updateDeliveryFields = () => {
    const isCourier = deliverySelect.value === 'courier';

    courierField.style.display = isCourier ? '' : 'none';
    trackingField.style.display = isCourier ? '' : 'none';
  };

  deliverySelect.addEventListener(
    'change',
    updateDeliveryFields
  );

  updateDeliveryFields();

  const saveButton = el('button', {
    class: 'btn btn-primary',
    type: 'button'
  }, 'Save Order Update');

  const historyButton = el('button', {
    class: 'btn',
    type: 'button',
    onclick: () => showOrderHistory(o, token)
  }, 'View Order History');

  const message = el('p', { class: 'help' });

  saveButton.addEventListener('click', async () => {
    const newStatus = statusSelect.value;
    const deliveryMethod = deliverySelect.value;

    if (deliveryMethod === 'courier' && !courierSelect.value) {
      message.textContent =
        'Please select a courier company.';
      courierSelect.focus();
      return;
    }

    if (
      newStatus === 'shipping' &&
      deliveryMethod === 'courier' &&
      !trackingInput.value.trim()
    ) {
      message.textContent =
        'Please enter tracking number before dispatch.';
      trackingInput.focus();
      return;
    }

    const now = new Date().toISOString();

    const body = {
      status: newStatus,
      delivery_method: deliveryMethod,

      courier_name: deliveryMethod === 'courier'
        ? courierSelect.value
        : null,

      tracking_number: deliveryMethod === 'courier'
        ? trackingInput.value.trim() || null
        : null,

      admin_note: adminNote.value.trim() || null
    };

    if (newStatus === 'confirmed' && !o.confirmed_at) {
      body.confirmed_at = now;
    }

    if (newStatus === 'shipping' && !o.shipped_at) {
      body.shipped_at = now;
    }

    if (newStatus === 'delivered' && !o.delivered_at) {
      body.delivered_at = now;
    }

    if (newStatus === 'cancelled' && !o.cancelled_at) {
      body.cancelled_at = now;
    }

    saveButton.disabled = true;
    saveButton.textContent = 'Saving...';
    message.textContent = '';

    const result = await request(
      '/rest/v1/online_orders?id=eq.' +
        encodeURIComponent(o.id),
      {
        method: 'PATCH',
        body,
        token,
        headers: { Prefer: 'return=minimal' }
      }
    );

    saveButton.disabled = false;
    saveButton.textContent = 'Save Order Update';

    if (!result.ok) {
      message.textContent =
        result.error || 'Could not update order.';
      return;
    }

    message.textContent = 'Order updated successfully.';

    await reload();
  });

  // Customer contact buttons
  const contactButtons = [];

  if (mobile && mobile !== '—') {
    contactButtons.push(
      el('a', {
        class: 'btn btn-sm',
        href: telLink(mobile)
      }, '📞 Call'),

      el('a', {
        class: 'btn btn-sm',
        href: waLink(mobile),
        target: '_blank',
        rel: 'noopener'
      }, 'WhatsApp')
    );
  }

  // Build order card
  const article = el('article', {
    class: 'list-card order-card'
  },

    el('div', { class: 'row' },
      el('span', { class: 'title' }, 'ON-' + orderNo),
      el('span', { class: 'badge ' + cls }, label)
    ),

    el('div', { class: 'muted' },
      safeDateTime(o.created_at)
    ),

    el('div', {},
      el('strong', {}, customerName)
    ),

    mobile
      ? el('div', {}, mobile)
      : el('div', { class: 'muted' }, 'Mobile: —'),

    el('div', {}, address),

    customerNote
      ? el('div', { class: 'help' },
          'Customer Note: ' + customerNote
        )
      : null,

    contactButtons.length
      ? el('div', { class: 'btn-row' }, ...contactButtons)
      : null,

    // Order Items
    ...items.map(i => {
      const productName = cleanText(i.product_name, 'Product');
      const productCode = cleanText(i.product_code);
      const size = cleanText(i.size);
      const qty = Number(i.qty || 0);
      const photo = urlOf(i.photo);

      return el('div', {
        class: 'order-item'
      },

        el('button', {
          type: 'button',
          class: 'order-photo',
          'aria-label': 'Show photo of ' + productName,

          onclick: () => {
            const modal = openModal({
              title: productName,

              content: el('img', {
                class: 'order-big',
                src: photo,
                alt: productName
              })
            });

            modal.footer.append(
              el('button', {
                class: 'btn',
                type: 'button',
                onclick: modal.close
              }, 'Close')
            );
          }
        },

          el('img', {
            src: photo,
            alt: '',
            loading: 'lazy'
          })
        ),

        el('div', { class: 'order-main' },

          el('strong', {}, productName),

          productCode
            ? el('div', { class: 'muted' },
                'Code ' + productCode
              )
            : null,

          el('div', {},
            (size ? 'Size ' + size + ' · ' : '') +
            qty + ' pcs × ' + formatBDT(i.price) +
            ' = ' + formatBDT(i.line_total)
          )
        )
      );
    }),

    // Order Amounts
    el('div', { class: 'row muted' },
      el('span', {}, 'Products'),
      el('span', {}, money(o.subtotal))
    ),

    el('div', { class: 'row muted' },
      el('span', {}, 'Delivery charge'),
      el('span', {}, money(o.delivery_charge))
    ),

    el('div', { class: 'row' },
      el('strong', {}, 'Total (collect)'),
      el('strong', {}, money(o.total))
    ),

    el('hr', {
      style: 'margin:var(--s3) 0;border:0;border-top:1px solid var(--border)'
    }),

    // Order Management
    el('h3', {}, 'Order Management'),

    el('div', { class: 'field' },
      el('label', { class: 'label' }, 'Order Status'),
      statusSelect
    ),

    el('div', { class: 'field' },
      el('label', { class: 'label' }, 'Delivery Method'),
      deliverySelect
    ),

    courierField,
    trackingField,

    el('div', { class: 'field' },
      el('label', { class: 'label' }, 'Admin Note'),
      adminNote
    ),

    el('div', { class: 'btn-row' },
      saveButton,
      historyButton
    ),

    message
  );

  // Keep existing settlement behavior
  if (['delivered', 'returned'].includes(status)) {
    article.append(
      el('hr', {
        style: 'margin:var(--s3) 0;border:0;border-top:1px solid var(--border)'
      }),

      settlementSection(o, token, reload)
    );
  }

  return article;
}

// --------------------------------------------------
// INIT
// --------------------------------------------------

async function init() {
  const ctx = await boot('online-orders');

  if (!ctx) return;

  const page = document.querySelector('.page');

  page.replaceChildren(
    el('div', { class: 'page-header' },
      el('h1', {}, 'Online Orders')
    )
  );

  if (ctx.offline) {
    page.append(
      empty(
        'You are offline',
        'Online orders can be seen only while online.'
      )
    );
    return;
  }

  const token = await getAccessToken();

  let pageNo = 1;
  let seq = 0;
  let timer;
  let couriers = [];

  const search = el('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Name, mobile or order number',
    'aria-label': 'Search orders'
  });

  const list = el('div', {});
  const pager = el('div', { class: 'btn-row' });

  const courierResult = await request(
    '/rest/v1/online_couriers?select=id,name,active,sort_order&order=sort_order.asc,name.asc',
    { token }
  );

  if (courierResult.ok) {
    couriers = courierResult.data || [];
  }

  search.addEventListener('input', () => {
    clearTimeout(timer);

    timer = setTimeout(() => {
      pageNo = 1;
      load();
    }, 300);
  });

  page.append(
    el('div', {
      class: 'btn-row',
      style: 'margin-bottom:var(--s3)'
    },

      search,

      el('button', {
        class: 'btn',
        type: 'button',
        onclick: () => load()
      }, '↻ Refresh')
    ),

    list,
    pager
  );

  async function load() {
    const my = ++seq;

    list.replaceChildren(
      el('p', { class: 'muted' }, 'Loading orders...')
    );

    const r = await request(
      ordersQuery({
        q: search.value,
        page: pageNo
      }),
      {
        token: await getAccessToken()
      }
    );

    if (my !== seq) return;

    if (!r.ok) {
      pager.replaceChildren();

      list.replaceChildren(
        empty(
          'Could not load',

          r.networkError
            ? 'Cannot reach the server.'
            : r.status === 404
              ? 'Run SQL migrations 015, 016 and 017, then reload.'
              : r.error
        )
      );

      return;
    }

    list.replaceChildren(
      ...(r.data.length
        ? r.data.map(o =>
            orderCard(o, couriers, token, load)
          )
        : [
            empty(
              search.value ? 'No order found' : 'No orders yet',

              search.value
                ? 'Try another word.'
                : 'New orders from the online shop appear here.'
            )
          ])
    );

    pager.replaceChildren(
      ...[
        pageNo > 1
          ? el('button', {
              class: 'btn',
              type: 'button',

              onclick: () => {
                pageNo--;
                load();
              }
            }, '← Newer')
          : null,

        r.data.length === PAGE_SIZE
          ? el('button', {
              class: 'btn',
              type: 'button',

              onclick: () => {
                pageNo++;
                load();
              }
            }, 'Older →')
          : null
      ].filter(Boolean)
    );
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      load();
    }
  });

  load();
}

init();