
/*
FILE: public/js/modules/shop-settings.js
PURPOSE: Shop Settings + Courier Management
*/
import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog } from '../core/ui.js';
import { urlOf, uploadPhoto, deletePhoto } from '../core/photo-upload.js';
import { settingsRow, homeLayout, DEFAULT_RETURN_POLICY } from '../shop/shop-logic.js';

const empty = (title, text) =>
  el('div', { class: 'empty' }, el('strong', {}, title), text);

const card = (title, ...kids) =>
  el('section', { class: 'card', style: 'margin-bottom:var(--s4)' },
    el('h3', {}, title), ...kids);

async function init() {
  const ctx = await boot('shop-settings');
  if (!ctx) return;

  const page = document.querySelector('.page');
  page.replaceChildren(
    el('div', { class: 'page-header' }, el('h1', {}, 'Shop Settings'))
  );

  if (ctx.offline) {
    page.append(empty('You are offline', 'Settings can be changed only while online.'));
    return;
  }

  const token = await getAccessToken();
  const r = await request('/rest/v1/online_shop?select=*&id=eq.1', { token });

  if (!r.ok) {
    page.append(empty(
      'Could not load',
      r.networkError ? 'Cannot reach the server.' :
      r.status === 404 ? 'Run online shop SQL migrations, then reload.' : r.error
    ));
    return;
  }

  const form = {
    ...(r.data[0] || { is_open: false, return_policy: DEFAULT_RETURN_POLICY })
  };

  let saved = { logo: form.logo || null, banner: form.banner || null, offer_photo: form.offer_photo || null };
  let dirty = false;
  let busy = 0;

  window.addEventListener('beforeunload', e => {
    if (dirty) e.preventDefault();
  });

  const field = (key, label, attrs = {}, help) => {
    const input = el(attrs.rows ? 'textarea' : 'input', {
      class: attrs.rows ? 'textarea' : 'input',
      id: 'sh_' + key,
      ...attrs
    });
    input.value = form[key] ?? '';
    input.addEventListener('input', () => {
      form[key] = input.value;
      dirty = true;
    });
    return el('div', { class: 'field' },
      el('label', { class: 'label', for: 'sh_' + key }, label),
      input,
      help ? el('p', { class: 'help' }, help) : null
    );
  };

  const picture = (key, label, help) => {
    const box = el('div', {});
    const file = el('input', {
      class: 'input', type: 'file', accept: 'image/*', id: 'sh_' + key
    });

    const draw = () => {
      box.replaceChildren(
        ...(form[key] ? [
          el('img', {
            class: 'shop-pic',
            src: urlOf(form[key]),
            alt: label
          }),
          el('button', {
            class: 'btn btn-sm',
            type: 'button',
            onclick: () => set(null)
          }, 'Remove ' + label.toLowerCase())
        ] : [])
      );
    };

    const set = path => {
      if (form[key] && form[key] !== saved[key]) {
        deletePhoto(form[key]).catch(() => {});
      }
      form[key] = path;
      dirty = true;
      draw();
    };

    file.addEventListener('change', async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;

      busy++;
      file.disabled = true;
      try {
        set(await uploadPhoto('shop', f));
      } catch (e) {
        toast(e.message || 'Could not upload photo.', 'error');
      }
      busy--;
      file.disabled = false;
    });

    draw();

    return card(label,
      el('p', { class: 'help' }, help),
      box,
      el('label', { class: 'label', for: 'sh_' + key }, 'Choose photo'),
      file
    );
  };

  const open = el('input', { type: 'checkbox', id: 'sh_open' });
  open.checked = !!form.is_open;
  open.addEventListener('change', () => {
    form.is_open = open.checked;
    dirty = true;
  });

  const errors = el('div', { class: 'alert hidden', role: 'alert' });
  const saveBtn = el('button', {
    class: 'btn btn-primary',
    type: 'button'
  }, 'Save');

  saveBtn.addEventListener('click', async () => {
    if (busy) {
      toast('Please wait for photo upload to finish.', 'error');
      return;
    }

    const res = settingsRow(form);
    errors.replaceChildren(
      ...(res.ok ? [] : res.errors.map(e => el('p', {}, e)))
    );
    errors.classList.toggle('hidden', res.ok);
    if (!res.ok) return;

    saveBtn.disabled = true;
    const w = await request('/rest/v1/online_shop?on_conflict=id', {
      method: 'POST',
      body: res.row,
      token,
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation'
      }
    });
    saveBtn.disabled = false;

    if (!w.ok || !w.data || !w.data[0]) {
      toast(w.networkError ? 'Cannot reach server. Nothing was saved.' :
        w.error || 'Not saved.', 'error');
      return;
    }

    for (const k of ['logo', 'banner', 'offer_photo']) {
      if (saved[k] && saved[k] !== res.row[k]) {
        deletePhoto(saved[k]).catch(() => {});
      }
    }

    saved = { logo: res.row.logo, banner: res.row.banner, offer_photo: res.row.offer_photo };
    dirty = false;
    toast(res.row.is_open ? 'Saved. Shop is open.' : 'Saved. Shop is closed.', 'ok');
  });

  // BANNER FROM A PRODUCT
  const list = await request('/rest/v1/online_products?select=product_id,products(name,product_code)&is_online=eq.true&order=updated_at.desc&limit=500', { token });
  const bannerSelect = el('select', { class: 'select', id: 'sh_banner_product' },
    el('option', { value: '' }, 'No product (photo only)'),
    (list.ok ? list.data : []).map(x => el('option', { value: x.product_id },
      `${x.products?.name || 'Product'} (${x.products?.product_code || ''})`)));
  // a saved product that is not in the list must not be lost by pressing Save
  if (form.banner_product && ![...bannerSelect.options].some(o => o.value === form.banner_product)) {
    bannerSelect.append(el('option', { value: form.banner_product }, 'Saved product (not online now)'));
  }
  bannerSelect.value = form.banner_product || '';
  bannerSelect.addEventListener('change', () => { form.banner_product = bannerSelect.value; dirty = true; });

  const bannerCard = picture('banner', 'Banner', 'Choose a product: tapping the banner opens it. Without a photo here, the product photo is the banner. Press Save after changing.');
  bannerCard.append(el('div', { class: 'field' },
    el('label', { class: 'label', for: 'sh_banner_product' }, 'Banner product'), bannerSelect,
    list.ok ? null : el('p', { class: 'help' }, 'Could not load the product list. Reload the page.')));

  // HOME PAGE SECTIONS: switch on/off, move by dragging or with the arrows
  const NAMES = { slider: 'Top slider', banner: 'Banner', offers: 'Offer slider', categories: 'Categories',
    perks: 'Cash on delivery and charges', new: 'New arrival', best: 'Best seller', popular: 'Popular products', videos: 'Videos' };
  form.home_sections = homeLayout(form.home_sections);
  const sectionList = el('div', {}), rows = new Map(), spoken = el('p', { class: 'help', role: 'status' });
  const arrange = () => {
    form.home_sections.forEach((x, i) => {
      const r = rows.get(x.key);
      sectionList.append(r.node);
      r.up.disabled = i === 0;
      r.down.disabled = i === form.home_sections.length - 1;
    });
  };
  const move = (key, to) => {
    const list = form.home_sections, from = list.findIndex(x => x.key === key);
    if (to < 0 || to >= list.length || to === from) return;
    list.splice(to, 0, ...list.splice(from, 1));
    dirty = true;
    arrange();
    spoken.textContent = `${NAMES[key]} moved to place ${to + 1}. Press Save.`;
  };
  const place = key => form.home_sections.findIndex(x => x.key === key);
  for (const x of form.home_sections) {
    const check = el('input', { type: 'checkbox' });
    check.checked = x.on;
    check.addEventListener('change', () => { x.on = check.checked; dirty = true; });
    const arrow = (text, label, step) => el('button', { class: 'btn btn-sm', type: 'button', 'aria-label': `${label} ${NAMES[x.key]}`,
      onclick: () => move(x.key, place(x.key) + step) }, text);
    const up = arrow('↑', 'Move up', -1), down = arrow('↓', 'Move down', 1);
    const handle = el('span', { 'aria-hidden': 'true', title: 'Drag',
      style: 'touch-action:none;user-select:none;cursor:grab;display:grid;place-items:center;min-width:32px;min-height:var(--tap);font-size:20px' }, '≡');
    const node = el('div', { style: 'display:flex;align-items:center;gap:var(--s2);padding:var(--s2) 0' }, handle,
      el('label', { style: 'display:flex;flex:1;min-width:0;align-items:center;gap:var(--s2);min-height:var(--tap)' }, check, el('span', {}, NAMES[x.key])),
      up, down);
    handle.addEventListener('pointerdown', start => {
      start.preventDefault();
      node.style.opacity = '.5';
      const drag = e => {
        const to = form.home_sections.findIndex(o => {
          const b = rows.get(o.key).node.getBoundingClientRect();
          return e.clientY >= b.top && e.clientY <= b.bottom;
        });
        if (to >= 0) move(x.key, to);
      };
      const stop = () => {
        node.style.opacity = '';
        window.removeEventListener('pointermove', drag);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
      };
      window.addEventListener('pointermove', drag);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    });
    rows.set(x.key, { node, up, down });
  }
  arrange();
  const sectionsCard = card('Home page sections',
    el('p', { class: 'help' }, 'Tick = shown. Drag ≡ or use the arrows to change the order, then press Save. "All products" is always shown at the bottom.'),
    sectionList, spoken);

  page.append(
    card('Online shop',
      el('label', {
        for: 'sh_open',
        style: 'display:flex;gap:var(--s2);align-items:center;min-height:var(--tap)'
      }, open, el('span', {}, 'Shop is open (customers can see products)')),
      el('p', { class: 'help' }, 'While closed, visitors see coming soon. Save first.'),
      el('a', { class: 'btn btn-sm', href: '../index.html?shop=1' }, 'View shop')
    ),

    card('Name and contact',
      field('shop_name', 'Shop name', { maxlength: 60 }, 'Empty = the name in Settings.'),
      field('phone', 'Phone for orders', { inputmode: 'tel', maxlength: 20 }),
      field('whatsapp', 'WhatsApp number', { inputmode: 'tel', maxlength: 20 }),
      field('address', 'Address', { rows: 2, maxlength: 300 }),
      field('facebook', 'Facebook page link', {
        type: 'url', maxlength: 200,
        placeholder: 'https://facebook.com/...'
      })
    ),

    card('Delivery charge',
      field('delivery_inside', 'Inside Dhaka district (৳)', {
        type: 'text', inputmode: 'decimal', maxlength: 8
      }),
      field('delivery_outside', 'Outside Dhaka district (৳)', {
        type: 'text', inputmode: 'decimal', maxlength: 8
      }, 'Customers can order online only after BOTH are filled in. Write 0 for free delivery.')
    ),

    picture('logo', 'Logo', 'A small square picture shown beside the shop name.'),
    sectionsCard,
    bannerCard,

    card('Return policy',
      field('return_policy', 'Shown at the bottom of the shop', {
        rows: 4, maxlength: 1500
      })
    ),

    errors,
    el('div', { class: 'btn-row' }, saveBtn)
  );

  // COURIER MANAGEMENT
  const courierCard = card('Courier Management');
  const courierHelp = el('p', {
    class: 'help'
  }, 'Add courier companies here. These names will be available when managing orders.');

  const courierName = el('input', {
    class: 'input',
    type: 'text',
    maxlength: 80,
    placeholder: 'Courier name (e.g. Pathao)'
  });

  const courierPhone = el('input', {
    class: 'input',
    type: 'tel',
    maxlength: 25,
    placeholder: 'Courier phone (optional)'
  });

  const courierWebsite = el('input', {
    class: 'input',
    type: 'url',
    maxlength: 200,
    placeholder: 'Website (optional)'
  });

  const courierSave = el('button', {
    class: 'btn btn-primary',
    type: 'button'
  }, 'Add Courier');

  const courierList = el('div', {});
  let editingId = null;

  const loadCouriers = async () => {
    courierList.replaceChildren(el('p', { class: 'muted' }, 'Loading couriers...'));

    const result = await request(
      '/rest/v1/online_couriers?select=*&order=sort_order.asc,name.asc',
      { token }
    );

    if (!result.ok) {
      courierList.replaceChildren(
        el('p', { class: 'help' },
          result.error || 'Could not load couriers. Check Task 1 migration.')
      );
      return;
    }

    courierList.replaceChildren();

    if (!result.data.length) {
      courierList.append(empty('No couriers added', 'Add your first courier above.'));
      return;
    }

    result.data.forEach(courier => {
      const name = el('strong', {}, courier.name);
      const details = el('div', { style: 'flex:1;min-width:0' },
        name,
        el('p', { class: 'help' },
          [courier.phone, courier.website].filter(Boolean).join(' • ') || 'No contact details'
        ),
        el('p', { class: 'help' }, courier.active ? 'Active' : 'Inactive')
      );

      const edit = el('button', {
        class: 'btn btn-sm',
        type: 'button',
        onclick: () => {
          editingId = courier.id;
          courierName.value = courier.name || '';
          courierPhone.value = courier.phone || '';
          courierWebsite.value = courier.website || '';
          courierSave.textContent = 'Update Courier';
          courierName.focus();
        }
      }, 'Edit');

      const toggle = el('button', {
        class: 'btn btn-sm',
        type: 'button',
        onclick: async () => {
          toggle.disabled = true;
          const updated = await request(
            '/rest/v1/online_couriers?id=eq.' + encodeURIComponent(courier.id),
            {
              method: 'PATCH',
              body: { active: !courier.active },
              token,
              headers: { Prefer: 'return=minimal' }
            }
          );
          if (!updated.ok) {
            toast(updated.error || 'Could not update courier.', 'error');
          } else {
            toast('Courier status updated.', 'ok');
            await loadCouriers();
          }
          toggle.disabled = false;
        }
      }, courier.active ? 'Deactivate' : 'Activate');

      const remove = el('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: async () => {
        if (!await confirmDialog({ title: `Delete "${courier.name}"?`, confirmText: 'Delete',
          message: 'It is removed from the courier list. Saved orders keep the courier name.' })) return;
        remove.disabled = true;
        const gone = await request('/rest/v1/online_couriers?id=eq.' + encodeURIComponent(courier.id),
          { method: 'DELETE', token, headers: { Prefer: 'return=representation' } });
        if (!gone.ok || !gone.data?.length) { remove.disabled = false; toast(gone.error || 'Courier not deleted.', 'error'); return; }
        if (editingId === courier.id) resetCourierForm();
        toast('Courier deleted.', 'ok');
        await loadCouriers();
      } }, 'Delete');

      courierList.append(
        el('div', {
          style: 'display:flex;flex-wrap:wrap;align-items:center;gap:var(--s2);padding:var(--s3) 0;border-bottom:1px solid var(--border)'
        }, details, edit, toggle, remove)
      );
    });
  };

  const resetCourierForm = () => {
    editingId = null;
    courierName.value = '';
    courierPhone.value = '';
    courierWebsite.value = '';
    courierSave.textContent = 'Add Courier';
  };

  courierSave.addEventListener('click', async () => {
    const name = courierName.value.trim();
    if (!name) {
      toast('Courier name is required.', 'error');
      courierName.focus();
      return;
    }

    courierSave.disabled = true;

    const body = {
      name,
      phone: courierPhone.value.trim() || null,
      website: courierWebsite.value.trim() || null
    };

    const result = editingId
      ? await request(
          '/rest/v1/online_couriers?id=eq.' + encodeURIComponent(editingId),
          {
            method: 'PATCH',
            body,
            token,
            headers: { Prefer: 'return=minimal' }
          }
        )
      : await request('/rest/v1/online_couriers', {
          method: 'POST',
          body,
          token,
          headers: { Prefer: 'return=minimal' }
        });

    courierSave.disabled = false;

    if (!result.ok) {
      toast(result.error || 'Could not save courier.', 'error');
      return;
    }

    toast(editingId ? 'Courier updated.' : 'Courier added.', 'ok');
    resetCourierForm();
    await loadCouriers();
  });

  courierCard.append(
    courierHelp,
    el('div', { class: 'field' },
      el('label', { class: 'label' }, 'Courier name'),
      courierName
    ),
    el('div', { class: 'field' },
      el('label', { class: 'label' }, 'Phone number'),
      courierPhone
    ),
    el('div', { class: 'field' },
      el('label', { class: 'label' }, 'Website'),
      courierWebsite
    ),
    el('div', { class: 'btn-row' }, courierSave),
    el('hr', { style: 'margin:var(--s3) 0;border:0;border-top:1px solid var(--border)' }),
    el('h4', {}, 'Courier list'),
    courierList
  );

  page.append(courierCard);
  await loadCouriers();
}

init();
