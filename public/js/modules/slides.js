/*
FILE: public/js/modules/slides.js
PURPOSE: Shop Slider page (admin). Photo and video slides for the top of the online shop home page. A slide has no text:
         the photo or video fills the slider. Optionally a slide opens one product. Videos play muted on the shop with a
         sound button for the customer. Table: shop_slides (029_shop_slides.sql). Photos go to "product-photos", videos
         to "landing-videos" (027). The shop shows the first 8 visible slides; with no slide it shows the ticked products.
*/
import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { getConfig } from '../core/config.js';
import { el, toast, confirmDialog } from '../core/ui.js';
import { urlOf, uploadPhoto, deletePhoto } from '../core/photo-upload.js';
import { uploadVideo, removeVideoFile } from '../core/video-upload.js';
import * as L from './landing-logic.js';

const SLIDES = '/rest/v1/shop_slides', FOLDER = 'slides', SHOWN = 8;
const get = async path => request(path, { token: await getAccessToken() });
const send = async (path, method, body) => request(path, { method, body, token: await getAccessToken(), headers: { Prefer: 'return=representation' } });
const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
const empty = (title, text) => el('div', { class: 'empty' }, el('strong', {}, title), text);
const field = (label, input, hint) => el('div', { class: 'field' }, el('label', { class: 'label' }, label), input, hint ? el('small', { class: 'muted' }, hint) : null);
const card = (title, ...kids) => el('section', { class: 'card', style: 'margin-bottom:var(--s4)' }, el('h3', {}, title), ...kids);
const shortError = r => r.networkError ? 'Cannot reach the server. Nothing was saved.' : r.error || 'Not saved.';
const loadError = r => empty('Could not load', r.networkError ? 'Cannot reach the server.'
  : (r.status === 404 || /shop_slides/.test((r.data && r.data.message) || '')) ? 'Run supabase/updates/029_shop_slides.sql in Supabase, then reload.' : r.error);
const dropFile = path => L.isVideoPath(path) ? removeVideoFile(path) : deletePhoto(path).catch(() => {});

/** -> {ok:true,row} or {ok:false,errors[]} (the database checks the same rules again) */
function build(f) {
  const errors = [];
  const order = Number(String(f.sort_order || '0').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).trim() || 0);
  if (!f.photo && !f.video_path) errors.push('Add a photo or a video.');
  if (f.video_path && !L.isVideoPath(f.video_path)) errors.push('Uploaded video: not valid. Remove it and upload again.');
  if (!Number.isInteger(order) || order < -999 || order > 999) errors.push('Order: use a whole number from -999 to 999.');
  return errors.length ? { ok: false, errors }
    : { ok: true, row: { photo: f.photo || null, video_path: f.video_path || null, product_id: f.product_id || null, is_visible: !!f.is_visible, sort_order: order } };
}

function editor(host, saved, products, reload) {
  const f = { photo: saved?.photo || '', video_path: saved?.video_path || '', product_id: saved?.product_id || '',
    is_visible: saved ? saved.is_visible !== false : true, sort_order: String(saved?.sort_order ?? 0) };
  const added = new Set(); let busy = false;
  const err = el('div', { class: 'card hidden', role: 'alert', style: 'border-color:var(--danger);margin-bottom:var(--s3)' });
  const status = el('p', { class: 'muted', role: 'status' }, ''), view = el('div', {});
  const photoFile = el('input', { class: 'input', type: 'file', accept: 'image/*' });
  const videoFile = el('input', { class: 'input', type: 'file', accept: 'video/mp4,video/webm,video/quicktime' });
  const order = el('input', { class: 'input', inputmode: 'numeric', maxlength: 4 });
  order.value = f.sort_order; order.addEventListener('input', () => { f.sort_order = order.value; });
  const product = el('select', { class: 'select' }, el('option', { value: '' }, 'No product (the slide does not open anything)'),
    products.map(x => el('option', { value: x.product_id }, `${x.products?.name || 'Product'} (${x.products?.product_code || ''})`)));
  if (f.product_id && ![...product.options].some(o => o.value === f.product_id)) product.append(el('option', { value: f.product_id }, 'Saved product (not online now)'));
  product.value = f.product_id; product.addEventListener('change', () => { f.product_id = product.value; });
  const visible = el('input', { type: 'checkbox', id: 'slVisible' }); visible.checked = f.is_visible;
  visible.addEventListener('change', () => { f.is_visible = visible.checked; });

  function draw() {
    view.replaceChildren(...(f.photo ? [el('img', { class: 'sl-preview', src: urlOf(f.photo), alt: 'Slide photo' })]
      : f.video_path ? [el('video', { class: 'sl-preview', controls: true, playsinline: true, preload: 'metadata', src: L.videoUrl(getConfig().url, f.video_path) })] : []),
      ...(f.photo || f.video_path ? [el('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: () => { f.photo = ''; f.video_path = ''; status.textContent = 'Removed. Add a new photo or video, then press Save.'; draw(); } }, 'Remove')] : []));
    photoFile.disabled = videoFile.disabled = busy;
  }
  photoFile.addEventListener('change', async () => {
    const chosen = photoFile.files && photoFile.files[0]; photoFile.value = '';
    if (!chosen) return;
    if (chosen.type && !chosen.type.startsWith('image/')) { toast('Please select an image file.', 'error'); return; }
    busy = true; draw(); status.textContent = 'Preparing and uploading photo...';
    try { const p = await uploadPhoto(FOLDER, chosen); added.add(p); f.photo = p; f.video_path = ''; status.textContent = 'Photo added. Press Save to keep it.'; }
    catch (e) { status.textContent = 'Upload failed: ' + (e && e.message ? e.message : 'could not upload'); toast(status.textContent, 'error'); }
    finally { busy = false; draw(); }
  });
  videoFile.addEventListener('change', async () => {
    const chosen = videoFile.files && videoFile.files[0]; videoFile.value = '';
    if (!chosen) return;
    const bad = L.checkVideoFile(chosen);
    if (bad) { status.textContent = bad; toast(bad, 'error'); return; }
    busy = true; draw(); status.textContent = 'Uploading video... 0%';
    try {
      const p = await uploadVideo(L.videoPathFor(uuid(), uuid(), chosen.type), chosen, n => { status.textContent = 'Uploading video... ' + n + '%'; });
      added.add(p); f.video_path = p; f.photo = ''; status.textContent = 'Video uploaded. Press Save to keep it.';
    } catch (e) { status.textContent = 'Upload failed: ' + (e && e.message ? e.message : 'could not upload'); toast(status.textContent, 'error'); }
    finally { busy = false; draw(); }
  });
  const cancel = async () => { for (const p of added) if (p !== saved?.photo && p !== saved?.video_path) await dropFile(p); host.replaceChildren(); };
  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save slide');
  save.addEventListener('click', async () => {
    const res = build(f);
    err.replaceChildren(...(res.ok ? [] : res.errors.map(t => el('p', {}, t)))); err.classList.toggle('hidden', res.ok);
    if (!res.ok) return;
    save.disabled = true;
    try {
      const r = saved ? await send(SLIDES + '?id=eq.' + saved.id, 'PATCH', res.row) : await send(SLIDES, 'POST', res.row);
      if (!r.ok || !r.data || !r.data[0]) { toast(shortError(r), 'error'); return; }
      for (const old of new Set([...added, saved?.photo, saved?.video_path].filter(Boolean))) if (old !== f.photo && old !== f.video_path) await dropFile(old);
      toast('Slide saved.', 'ok'); host.replaceChildren(); await reload();
    } finally { save.disabled = false; }
  });
  host.replaceChildren(card(saved ? 'Edit slide' : 'New slide',
    el('p', { class: 'muted' }, 'A slide is one photo OR one video, and the whole picture is shown with no text added. Any shape works; the slider follows the picture (from 3:4 tall to 16:9 wide, anything beyond is trimmed a little). Use the same shape for all slides so the slider does not change height. A video must be mp4, webm or mov, up to 25 MB, about 10 to 20 seconds is best.'),
    view, field('Photo', photoFile), field('Or a video', videoFile), status,
    field('Opens this product when tapped (optional)', product),
    field('Order', order, 'Smaller number shows first (0, 1, 2...).'),
    el('label', { class: 'btn-row', for: 'slVisible', style: 'align-items:center' }, visible, el('span', {}, 'Show to customers')), err,
    el('div', { class: 'btn-row' }, save, el('button', { class: 'btn', type: 'button', onclick: cancel }, 'Cancel'))));
  draw(); host.scrollIntoView({ block: 'nearest' });
}

function row(x, host, products, reload) {
  const toggle = async () => { const r = await send(SLIDES + '?id=eq.' + x.id, 'PATCH', { is_visible: !x.is_visible }); if (!r.ok) toast(shortError(r), 'error'); else await reload(); };
  const del = async () => {
    if (!await confirmDialog({ title: 'Delete this slide?', message: 'It disappears from the shop home page.', confirmText: 'Delete' })) return;
    const r = await send(SLIDES + '?id=eq.' + x.id, 'DELETE');
    if (!r.ok) { toast(shortError(r), 'error'); return; }
    await dropFile(x.photo || x.video_path);
    await reload();
  };
  const thumb = x.photo ? el('img', { class: 'sl-thumb', src: urlOf(x.photo), alt: '' })
    : el('video', { class: 'sl-thumb', muted: true, playsinline: true, preload: 'metadata', src: L.videoUrl(getConfig().url, x.video_path) + '#t=0.1' });
  const linked = products.find(p => p.product_id === x.product_id);
  return el('div', { class: 'card', style: 'margin-bottom:var(--s3)' },
    el('div', { class: 'sl-row' }, thumb, el('div', { class: 'sl-main' },
      el('strong', {}, x.photo ? 'Photo' : 'Video'),
      el('div', { class: 'muted' }, x.product_id ? 'Opens: ' + (linked?.products?.name || 'a product') : 'Opens nothing'),
      el('div', {}, el('span', { class: 'badge ' + (x.is_visible ? 'badge-ok' : 'badge-warn') }, x.is_visible ? 'Shown' : 'Hidden'), ' Order ' + x.sort_order))),
    el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => editor(host, x, products, reload) }, 'Edit'),
      el('button', { class: 'btn btn-sm', type: 'button', onclick: toggle }, x.is_visible ? 'Hide' : 'Show'),
      el('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: del }, 'Delete')));
}

async function init() {
  const ctx = await boot('slides');
  if (!ctx) return;
  const page = document.querySelector('.page');
  page.replaceChildren(el('div', { class: 'page-header' }, el('h1', {}, 'Shop Slider')));
  if (ctx.offline) { page.append(empty('You are offline', 'Slides can be changed only while online.')); return; }
  page.append(el('div', { class: 'card', style: 'margin-bottom:var(--s3)' },
    el('p', { class: 'muted' }, `Photos and videos for the top of your online shop home page. The shop shows the first ${SHOWN} visible slides. While there is no visible slide, the shop shows the products ticked \"Show in the top slider\" (Online Products), as before.`)));
  const token = await getAccessToken();
  const list = await request('/rest/v1/online_products?select=product_id,products(name,product_code)&is_online=eq.true&order=updated_at.desc&limit=500', { token });
  const products = list.ok ? list.data : [];
  const host = el('div', {}), items = el('div', {});
  const reload = async () => {
    const r = await get(SLIDES + '?select=*&order=sort_order.asc,created_at.asc&limit=100');
    items.replaceChildren(...(!r.ok ? [loadError(r)] : r.data.length ? r.data.map(x => row(x, host, products, reload)) : [empty('No slides yet', 'Press "+ Add slide".')]));
  };
  page.append(el('div', { class: 'btn-row', style: 'margin-bottom:var(--s3)' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => editor(host, null, products, reload) }, '+ Add slide')), host, items);
  await reload();
}
init();
