
/*
FILE: public/js/modules/online-products.js
PURPOSE: Online Products page.
PHOTOS: Upload one image at a time, preview and save.
*/

import { discountPercent } from '../shop/shop-logic.js';
import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast } from '../core/ui.js';
import { formatBDT } from '../core/format.js';
import { urlOf, uploadPhoto, deletePhoto } from '../core/photo-upload.js';
import * as PL from './products-logic.js';
import * as O from './online-logic.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const get = async path =>
  request(path, { token: await getAccessToken() });

const empty = (title, text) =>
  el('div', { class: 'empty' },
    el('strong', {}, title),
    text
  );

const missingTable = r =>
  r.status === 404 ||
  /online_products/.test((r.data && r.data.message) || '');

const loadError = r =>
  empty(
    'Could not load',
    r.networkError
      ? 'Cannot reach the server.'
      : missingTable(r)
        ? 'Run supabase/updates/013_online_products.sql in Supabase, then reload.'
        : r.error
  );

/* ---------- PRODUCT LIST ---------- */

async function showList(page) {
  let onlyOnline = false;
  let pageNo = 1;
  let seq = 0;
  let timer;

  const search = el('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Search name or code',
    style: 'align-self:stretch',
    'aria-label': 'Search products'
  });

  const list = el('div', {});
  const pager = el('div', { class: 'btn-row' });

  const tabs = el(
    'div',
    { class: 'chips', style: 'margin-top:var(--s3)' },
    ['All products', 'Online now'].map((label, i) =>
      el('button', {
        class: 'btn btn-sm',
        type: 'button',
        'aria-pressed': String(i === 0),
        onclick: e => {
          onlyOnline = i === 1;
          pageNo = 1;

          tabs.querySelectorAll('button').forEach(b =>
            b.setAttribute(
              'aria-pressed',
              String(b === e.currentTarget)
            )
          );

          load();
        }
      }, label)
    )
  );

  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      pageNo = 1;
      load();
    }, 300);
  });

  page.append(
    el('div', { class: 'card', style: 'display:flex;flex-direction:column;align-items:flex-start;gap:var(--s3);margin-bottom:var(--s3)' },
      el('p', { class: 'muted' },
        'Choose a product to add photos and sizes. Open or close the shop in Shop Settings.'
      ),
      el('a', {
        class: 'btn btn-sm',
        href: '../index.html?shop=1'
      }, 'View shop'),
      search,
      tabs,
      el('a', {
        class: 'btn btn-sm',
        href: './product-form.html'
      }, '+ New product (saved in Products)')
    ),
    list,
    pager
  );

  async function load() {
    const my = ++seq;
    const size = 25;

    let path = PL.buildQuery({
      q: search.value,
      sort: 'newest',
      page: pageNo,
      pageSize: size
    });

    let saved = null;

    if (onlyOnline) {
      const o = await get(
        '/rest/v1/online_products?select=*&is_online=eq.true&order=updated_at.desc&limit=300'
      );

      if (my !== seq) return;

      if (!o.ok) {
        list.replaceChildren(loadError(o));
        return;
      }

      saved = o.data;

      if (!saved.length) {
        list.replaceChildren(
          empty('Nothing is online yet', 'Open "All products" and choose one.')
        );
        pager.replaceChildren();
        return;
      }

      path += '&id=in.(' +
        saved.map(r => r.product_id).join(',') +
        ')';
    }

    const p = await get(path);

    if (my !== seq) return;

    if (!p.ok) {
      list.replaceChildren(loadError(p));
      return;
    }

    if (!saved && p.data.length) {
      const o = await get(
        '/rest/v1/online_products?select=*&product_id=in.(' +
        p.data.map(r => r.id).join(',') +
        ')'
      );

      if (my !== seq) return;

      if (!o.ok) {
        list.replaceChildren(loadError(o));
        return;
      }

      saved = o.data;
    }

    const by = new Map(
      (saved || []).map(r => [r.product_id, r])
    );

    list.replaceChildren(
      ...(p.data.length
        ? p.data.map(r => {
            const o = by.get(r.id);

            return el(
              'button',
              {
                class: 'list-card op-row',
                type: 'button',
                onclick: () => {
                  location.href =
                    './online-products.html?id=' + r.id;
                }
              },
              o && o.photos[0]
                ? el('img', {
                    class: 'op-thumb',
                    src: urlOf(o.photos[0]),
                    alt: '',
                    loading: 'lazy'
                  })
                : el('span', {
                    class: 'op-thumb',
                    'aria-hidden': 'true'
                  }),
              el('span', { class: 'op-main' },
                el('strong', {}, r.name),
                el('br'),
                el('span', { class: 'muted' },
                  r.product_code + ' · ' +
                  formatBDT(r.selling_price) + ' · stock ' +
                  PL.fmtQty(r.stock)
                )
              ),
              el('span', {
                class: 'badge ' +
                  (o && o.is_online
                    ? 'badge-ok'
                    : o
                      ? 'badge-warn'
                      : '')
              },
                o && o.is_online
                  ? 'Online'
                  : o
                    ? 'Off'
                    : 'Not added'
              )
            );
          })
        : [
            empty('No product found', 'Try another name or code.')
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
            }, '← Previous')
          : null,

        p.data.length === size
          ? el('button', {
              class: 'btn',
              type: 'button',
              onclick: () => {
                pageNo++;
                load();
              }
            }, 'Next →')
          : null
      ].filter(Boolean)
    );
  }

  load();
}

/* ---------- PRODUCT EDITOR ---------- */

async function showEditor(page, id) {
  const back = el('a', {
    class: 'btn',
    href: './online-products.html'
  }, '← Online Products');

  page.querySelector('.page-header').append(back);

  if (!UUID.test(id)) {
    page.append(
      empty('Product not found', 'The link is not valid.')
    );
    return;
  }

  const [pR, oR, cR, usedR] = await Promise.all([
    get(PL.buildQuery({ pageSize: 25 }) + '&id=eq.' + id),

    get('/rest/v1/online_products?select=*&product_id=eq.' + id),

    get('/rest/v1/categories?select=name&status=eq.active&order=name.asc'),

    get('/rest/v1/online_products?select=online_category&online_category=not.is.null&limit=500')
  ]);

  const bad = [pR, oR, cR, usedR].find(r => !r.ok);

  if (bad) {
    page.append(loadError(bad));
    return;
  }

  const product = pR.data[0];

  if (!product) {
    page.append(
      empty('Product not found', 'It may have been removed.')
    );
    return;
  }

  const form = O.formFrom(oR.data[0]);

  let savedPhotos = [...form.photos];
  let dirty = false;
  let uploading = false;

  const changed = () => {
    dirty = true;
  };

  window.addEventListener('beforeunload', e => {
    if (dirty) e.preventDefault();
  });

  const card = (title, ...kids) =>
    el('section', {
      class: 'card',
      style: 'margin-bottom:var(--s4)'
    },
      el('h3', {}, title),
      ...kids
    );

  /* ---------- PHOTOS ---------- */

  const grid = el('div', { class: 'photo-grid' });

  const progress = el('p', {
    class: 'muted',
    role: 'status'
  }, '');

  const file = el('input', {
    class: 'input',
    type: 'file',
    accept: 'image/*',
    multiple: false,
    id: 'opPhotos'
  });

  function drawPhotos() {
    grid.replaceChildren(
      ...form.photos.map((path, i) =>
        el('div', { class: 'photo-cell' },
          el('img', {
            src: urlOf(path),
            alt: 'Photo ' + (i + 1)
          }),

          i === 0
            ? el('span', {
                class: 'badge badge-ok'
              }, 'Main photo')
            : el('button', {
                class: 'btn btn-sm btn-block',
                type: 'button',
                onclick: () => {
                  O.makeMain(form, path);
                  changed();
                  drawPhotos();
                }
              }, 'Make main'),

          el('button', {
            class: 'btn btn-sm btn-block',
            type: 'button',
            'aria-label': 'Remove photo ' + (i + 1),
            onclick: () => {
              O.removePhoto(form, path);
              changed();
              drawPhotos();
              drawOnline();

              if (!savedPhotos.includes(path)) {
                deletePhoto(path).catch(() => {});
              }
            }
          }, 'Remove')
        )
      )
    );

    file.disabled =
      uploading || form.photos.length >= O.MAX_PHOTOS;
  }

  file.addEventListener('change', async () => {
    const chosen = file.files && file.files[0];

    file.value = '';

    if (!chosen) return;

    if (form.photos.length >= O.MAX_PHOTOS) {
      toast('Maximum 8 photos allowed.', 'error');
      return;
    }

    if (
      chosen.type &&
      !chosen.type.startsWith('image/')
    ) {
      toast('Please select an image file.', 'error');
      return;
    }

    uploading = true;
    saveBtn.disabled = true;
    drawPhotos();

    progress.textContent = 'Preparing and uploading photo...';

    try {
      const uploadedPath = await uploadPhoto(id, chosen);

      form.photos.push(uploadedPath);

      changed();
      drawPhotos();
      drawOnline();

      progress.textContent =
        'Photo uploaded successfully. Press Save to save product details.';

      toast('Photo uploaded successfully. Press Save.', 'ok');

    } catch (error) {
      const message =
        error && error.message
          ? error.message
          : 'Could not upload the photo.';

      progress.textContent = 'Upload failed: ' + message;

      toast(message, 'error');

    } finally {
      uploading = false;
      saveBtn.disabled = false;
      drawPhotos();
    }
  });

  /* ---------- SIZES ---------- */

  const sizeInput = el('input', { class: 'input', id: 'opSizes', maxlength: 600, autocomplete: 'off',
    placeholder: 'M, L, XL  or  28, 29, 30' });
  const sizePreview = el('div', { class: 'chips', style: 'margin-top:var(--s3)', 'aria-live': 'polite' });
  sizeInput.value = form.sizes_text;

  function drawSizes() {
    const sizes = O.parseSizes(form.sizes_text);
    sizePreview.replaceChildren(...(sizes.length
      ? sizes.map(s => el('span', { class: 'badge badge-info' }, s))
      : [el('span', { class: 'muted' }, 'No size')]));
  }

  sizeInput.addEventListener('input', () => {
    form.sizes_text = sizeInput.value;
    changed();
    drawSizes();
  });

  /* ---------- CATEGORY ---------- */

  const names = [
    ...new Set([
      ...cR.data.map(c => c.name),
      ...usedR.data.map(r => r.online_category),
      form.category
    ].filter(Boolean))
  ];

  const NEW = '\u0000new';

  const catSel = el('select', {
    class: 'select',
    'aria-label': 'Online category'
  },
    el('option', {
      value: ''
    }, 'Same as POS (' +
      (product.category_name || 'Uncategorized') + ')'),

    names.map(n =>
      el('option', { value: n }, n)
    ),

    el('option', {
      value: NEW
    }, '+ Write a new category')
  );

  catSel.value = form.category;

  const catNew = el('input', {
    class: 'input hidden',
    maxlength: 60,
    placeholder: 'New online category',
    'aria-label': 'New online category',
    style: 'margin-top:var(--s2)'
  });

  catSel.addEventListener('change', () => {
    const isNew = catSel.value === NEW;

    catNew.classList.toggle('hidden', !isNew);

    form.category = isNew ? catNew.value : catSel.value;

    changed();

    if (isNew) catNew.focus();
  });

  catNew.addEventListener('input', () => {
    form.category = catNew.value;
    changed();
  });

  /* ---------- DESCRIPTION ---------- */

  const desc = el('textarea', {
    class: 'textarea',
    rows: 4,
    maxlength: 2000,
    'aria-label': 'Online description'
  });

  desc.value = form.description;

  desc.addEventListener('input', () => {
    form.description = desc.value;
    changed();
  });

  /* ---------- ONLINE STATUS ---------- */

  const online = el('input', {
    type: 'checkbox',
    id: 'opOnline'
  });

  const drawOnline = () => {
    online.checked = form.is_online;
  };

  online.addEventListener('change', () => {
    form.is_online = online.checked;
    changed();
  });

  const popular = el('input', { type: 'checkbox', id: 'opPopular' });
  popular.checked = form.is_popular;
  popular.addEventListener('change', () => { form.is_popular = popular.checked; changed(); });

  const slider = el('input', { type: 'checkbox', id: 'opSlider' });
  slider.checked = form.in_slider;
  slider.addEventListener('change', () => { form.in_slider = slider.checked; changed(); });

  const offerField = (key, label, attrs) => {
    const input = el('input', { class: 'input', id: 'op_' + key, ...attrs });
    input.value = form[key];
    input.addEventListener('input', () => { form[key] = input.value; changed(); drawOfferNote(); });
    return el('div', { class: 'field' }, el('label', { class: 'label', for: 'op_' + key }, label), input);
  };

  const offerNote = el('p', { class: 'help', role: 'status' });
  function drawOfferNote() {
    const price = Number(String(form.offer_price).trim()), regular = Number(product.selling_price);
    const percent = price > 0 ? discountPercent(regular, price) : 0;
    offerNote.textContent = price > 0 && price < regular
      ? `Selling price ৳${regular}. Discount: ${percent}% (customer saves ৳${Math.round((regular - price) * 100) / 100}).`
      : `Selling price ৳${regular}.`;
  }
  drawOfferNote();

  /* ---------- SAVE ---------- */

  const errors = el('div', {
    class: 'alert hidden',
    role: 'alert'
  });

  const saveBtn = el('button', {
    class: 'btn btn-primary',
    type: 'button'
  }, 'Save');

  saveBtn.addEventListener('click', async () => {
    const res = O.buildRow(id, form, product.selling_price);

    errors.replaceChildren(
      ...(res.ok
        ? []
        : res.errors.map(e => el('p', {}, e)))
    );

    errors.classList.toggle('hidden', res.ok);

    if (!res.ok) return;

    saveBtn.disabled = true;
    file.disabled = true;

    try {
      const r = await request(
        '/rest/v1/online_products?on_conflict=product_id',
        {
          method: 'POST',
          body: res.row,
          token: await getAccessToken(),
          headers: {
            Prefer: 'resolution=merge-duplicates,return=representation'
          }
        }
      );

      if (!r.ok || !r.data || !r.data[0]) {
        toast(
          r.networkError
            ? 'Cannot reach the server. Nothing was saved.'
            : r.error || 'Not saved.',
          'error'
        );
        return;
      }

      const gone = savedPhotos.filter(
        p => !res.row.photos.includes(p)
      );

      savedPhotos = [...res.row.photos];
      dirty = false;

      gone.forEach(p =>
        deletePhoto(p).catch(() => {})
      );

      toast(
        res.row.is_online
          ? 'Saved. Marked as online.'
          : 'Saved. Not shown online.',
        'ok'
      );

    } catch (error) {
      toast(
        error?.message || 'Could not save product.',
        'error'
      );

    } finally {
      saveBtn.disabled = false;
      drawPhotos();
    }
  });

  /* ---------- PAGE ---------- */

  page.append(
    card(
      product.name,

      el('p', { class: 'muted' },
        'Code ' + product.product_code +
        ' · ' + formatBDT(product.selling_price) +
        ' · stock ' + PL.fmtQty(product.stock)
      ),

      el('p', { class: 'help' },
        'Name, price and stock come from Products.'
      ),

      el('a', {
        class: 'btn btn-sm',
        href: './product-form.html?id=' + id
      }, 'Edit in Products'),

      product.status !== 'active'
        ? el('p', { class: 'error' },
            'This product is Inactive in Products.')
        : null
    ),

    card(
      'Photos',
      el('p', { class: 'help' },
        'Add up to 8 photos one at a time. JPG, PNG and WEBP images are supported. The main photo is shown first.'
      ),
      grid,
      el('label', {
        class: 'label',
        for: 'opPhotos'
      }, 'Add one photo'),
      file,
      progress
    ),

    card('Sizes',
      el('label', { class: 'label', for: 'opSizes' }, 'Write the sizes, with a comma between them'),
      sizeInput,
      el('p', { class: 'help' }, 'Leave empty if the product has no size.'),
      sizePreview
    ),

    card('Category', catSel, catNew),

    card('Offer',
      offerField('offer_price', 'Offer price (৳)', { inputmode: 'decimal', maxlength: 12 }),
      offerNote,
      offerField('offer_ends', 'Last day of the offer', { type: 'date' }),
      el('p', { class: 'help' }, 'Empty price = no offer. Empty date = until you remove it. Only online orders use the offer price.')
    ),

    card('Description', desc),

    card(
      'Online',
      el('label', {
        for: 'opOnline',
        style: 'display:flex;gap:var(--s2);align-items:center;min-height:var(--tap)'
      },
        online,
        el('span', {},
          'Show this product in the online shop'
        )
      ),
      el('label', { for: 'opSlider', style: 'display:flex;gap:var(--s2);align-items:center;min-height:var(--tap)' },
        slider, el('span', {}, 'Show in the top slider of the shop (main photo, up to 8 products)')),
      el('label', { for: 'opPopular', style: 'display:flex;gap:var(--s2);align-items:center;min-height:var(--tap)' },
        popular, el('span', {}, 'Show in "Popular products" on the shop home page'))
    ),

    errors,

    el('div', { class: 'btn-row' },
      saveBtn,
      el('a', {
        class: 'btn',
        href: './online-products.html'
      }, 'Back')
    )
  );

  drawPhotos();
  drawSizes();
  drawOnline();
}

/* ---------- INITIALIZE ---------- */

async function init() {
  const ctx = await boot('online-products');

  if (!ctx) return;

  const page = document.querySelector('.page');

  page.replaceChildren(
    el('div', { class: 'page-header' },
      el('h1', {}, 'Online Products')
    )
  );

  if (ctx.offline) {
    page.append(
      empty(
        'You are offline',
        'Online products can be changed only while online.'
      )
    );
    return;
  }

  const id = new URLSearchParams(location.search).get('id');

  if (id) {
    showEditor(page, id);
  } else {
    showList(page);
  }
}

init();
