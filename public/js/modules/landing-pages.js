/*
FILE: public/js/modules/landing-pages.js
PURPOSE: Landing Pages page (admin). List of pages with orders per page, and the editor: choose an online product,
         choose / upload photos, headline, benefits, video link, customer reviews, TikTok Pixel, page address, on/off,
         upload a video from the phone, copy the page, copy the link for ads.
         Customers see the page at /lp.html?s=<address> (public/lp.html). Table: landing_pages (025_landing_pages.sql).
*/
import { boot } from '../core/app.js';
import { getConfig } from '../core/config.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { el, toast, confirmDialog } from '../core/ui.js';
import { formatBDT } from '../core/format.js';
import { urlOf, uploadPhoto } from '../core/photo-upload.js';
import * as L from './landing-logic.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const get = async path => request(path, { token: await getAccessToken() });
const send = async (path, method, body) => request(path, { method, body, token: await getAccessToken(), headers: { Prefer: 'return=representation' } });
const empty = (title, text) => el('div', { class: 'empty' }, el('strong', {}, title), text);
const loadError = r => empty('Could not load', r.networkError ? 'Cannot reach the server.'
  : (r.status === 404 || /landing_pages|landing_stats|video_url|video_path|reviews/.test((r.data && r.data.message) || ''))
    ? 'Run supabase/updates/025, 026 and 027 (landing pages, extras, video upload) in Supabase, then reload.' : r.error);
/* ---------- video files (bucket "landing-videos"; 027_landing_video_upload.sql) ---------- */
const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
async function storageHeaders() {
  const token = await getAccessToken();
  return { apikey: getConfig().key, Authorization: 'Bearer ' + token };
}
async function uploadVideo(path, file, onProgress) {
  const cfg = getConfig(), headers = await storageHeaders();
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', String(cfg.url).replace(/\/+$/, '') + '/storage/v1/object/landing-videos/' + path);
    Object.entries(headers).forEach(([k, v]) => x.setRequestHeader(k, v));
    x.setRequestHeader('Content-Type', file.type); x.setRequestHeader('cache-control', 'max-age=31536000');
    x.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    x.onerror = () => reject(new Error('Cannot reach the server.'));
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) { resolve(path); return; }
      let m = ''; try { m = JSON.parse(x.responseText).message || ''; } catch { m = ''; }
      reject(new Error(/exceeded|too large|size/i.test(m) ? 'The server refused this size. Try a shorter video.' : /bucket/i.test(m) ? 'Run supabase/updates/027_landing_video_upload.sql first.' : m || 'Upload failed (' + x.status + ').'));
    };
    x.send(file);
  });
}
/** delete a video file, but only when no landing page uses it any more (copies share the file) */
async function removeVideoFile(path) {
  try {
    if (!L.isVideoPath(path)) return;
    const used = await get('/rest/v1/landing_pages?select=id&video_path=eq.' + path + '&limit=1');
    if (!used.ok || used.data.length) return;
    await fetch(String(getConfig().url).replace(/\/+$/, '') + '/storage/v1/object/landing-videos/' + path, { method: 'DELETE', headers: await storageHeaders() });
  } catch { /* a leftover file is harmless */ }
}
const pageUrl = slug => L.landingUrl(location.origin, slug);
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copied.', 'ok'); } catch { window.prompt('Copy this link:', text); }
}

/* ---------- LIST ---------- */
async function showList(page) {
  page.append(el('div', { class: 'card', style: 'margin-bottom:var(--s3);display:flex;flex-direction:column;align-items:flex-start;gap:var(--s3)' },
    el('p', { class: 'muted' }, 'Make a page for one online product, then use its link in your Facebook / TikTok ad. Customers order on the page (cash on delivery) and the order appears in Online Orders.'),
    el('a', { class: 'btn btn-primary', href: './landing-pages.html?new=1' }, '+ New landing page')));
  const list = el('div', {});
  page.append(list);
  const [r, s] = await Promise.all([
    get('/rest/v1/landing_pages?select=id,slug,headline,photos,is_active,products(name,product_code)&order=updated_at.desc&limit=200'),
    request('/rest/v1/rpc/landing_stats', { method: 'POST', body: {}, token: await getAccessToken() })]);
  if (!r.ok) { list.replaceChildren(loadError(r)); return; }
  if (!r.data.length) { list.replaceChildren(empty('No landing pages yet', 'Press "+ New landing page" to make the first one.')); return; }
  const stats = new Map((s.ok && Array.isArray(s.data) ? s.data : []).map(x => [x.landing_id, x]));
  list.replaceChildren(...r.data.map(x => {
    const st = stats.get(x.id), link = pageUrl(x.slug);
    return el('div', { class: 'card', style: 'margin-bottom:var(--s3)' },
      el('div', { class: 'lp-row' }, x.photos[0] ? el('img', { class: 'lp-thumb', src: urlOf(x.photos[0]), alt: '' }) : el('span', { class: 'lp-thumb' }),
        el('div', { class: 'lp-main' }, el('strong', {}, x.headline), el('div', { class: 'muted' }, (x.products && x.products.name) || 'Product removed'),
          el('div', {}, el('span', { class: 'badge ' + (x.is_active ? 'badge-ok' : 'badge-warn') }, x.is_active ? 'On' : 'Draft'), ' ',
            el('span', { class: 'muted' }, st ? `${st.orders} order${Number(st.orders) === 1 ? '' : 's'} · ${formatBDT(st.revenue)}` : 'No orders yet')))),
      el('div', { class: 'btn-row' }, el('a', { class: 'btn btn-sm', href: './landing-pages.html?id=' + x.id }, 'Edit'),
        el('a', { class: 'btn btn-sm', href: './landing-pages.html?copy=' + x.id }, 'Copy page'),
        el('button', { class: 'btn btn-sm', type: 'button', onclick: () => copy(link) }, 'Copy link'),
        el('a', { class: 'btn btn-sm', href: link, target: '_blank', rel: 'noopener' }, 'Open')));
  }));
}

/* ---------- EDITOR ---------- */
const PRODUCT_QUERY = '/rest/v1/online_products?select=product_id,photos,online_category,products(name,product_code,selling_price)&is_online=eq.true&order=updated_at.desc&limit=300';

async function pickProduct(page) {
  const search = el('input', { class: 'input', type: 'search', placeholder: 'Search name, code or category', 'aria-label': 'Search products' });
  const list = el('div', {});
  page.append(el('div', { class: 'card', style: 'margin-bottom:var(--s3)' }, el('p', { class: 'muted' },
    'Choose the product for this page. Only products that are ON in Online Products are listed (they have photos).'), search), list);
  const r = await get(PRODUCT_QUERY);
  if (!r.ok) { list.replaceChildren(loadError(r)); return; }
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = r.data.filter(x => x.products && (!q || [x.products.name, x.products.product_code, x.online_category].some(v => String(v || '').toLowerCase().includes(q))));
    list.replaceChildren(...(rows.length ? rows.map(x => el('button', { class: 'card lp-row', type: 'button', onclick: () => { page.replaceChildren(); startEditor(page, null, x); } },
      x.photos[0] ? el('img', { class: 'lp-thumb', src: urlOf(x.photos[0]), alt: '' }) : el('span', { class: 'lp-thumb' }),
      el('span', { class: 'lp-main' }, el('strong', {}, x.products.name), el('span', { class: 'muted' }, ' · ' + (x.products.product_code || '') + (x.online_category ? ' · ' + x.online_category : '')),
        el('div', {}, formatBDT(x.products.selling_price))))) : [empty('No online product found', 'Turn a product ON in Online Products first (it needs at least one photo).')]));
  };
  search.addEventListener('input', draw);
  draw();
}

function field(label, input, hint) {
  return el('div', { class: 'field' }, el('label', { class: 'label' }, label), input, hint ? el('small', { class: 'muted' }, hint) : null);
}

function startEditor(page, saved, online, template) {
  const product = online.products || {};
  const productId = saved ? saved.product_id : template ? template.product_id : online.product_id;
  page.append(el('div', { class: 'page-header' }, el('h1', {}, saved ? 'Edit landing page' : template ? 'Copy of a landing page' : 'New landing page'), el('a', { class: 'btn', href: './landing-pages.html' }, '← Landing Pages')));
  const form = saved ? L.formFrom(saved) : template ? L.copyForm(template) : L.formFrom({ headline: product.name || '', photos: (online.photos || []).slice(0, L.MAX_PHOTOS),
    slug: L.slugify(product.name, 'product-' + (product.product_code || '')) });
  let uploaded = [], dirty = !!template, uploading = false, slugTouched = !!saved;
  const changed = () => { dirty = true; };
  window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
  const card = (title, ...kids) => el('section', { class: 'card', style: 'margin-bottom:var(--s4)' }, el('h3', {}, title), ...kids);
  const bind = (input, key, after) => { input.value = form[key]; input.addEventListener('input', () => { form[key] = input.value; changed(); if (after) after(); }); return input; };

  if (template) page.append(el('div', { class: 'card', style: 'margin-bottom:var(--s3)' }, el('p', {}, 'This is a copy. Change what you want, check the page address, then press Save. The copy is OFF until you turn it on.')));
  page.append(el('p', { class: 'muted' }, 'Product: ', el('strong', {}, product.name || ''), ' ', (product.product_code || ''), ' · price and offer come from Online Products.'));

  /* texts */
  const headline = bind(el('input', { class: 'input', maxlength: 120, placeholder: 'e.g. Eid special Panjabi – only 850 Tk' }), 'headline');
  const sub = bind(el('input', { class: 'input', maxlength: 200, placeholder: 'One short line under the headline (optional)' }), 'subheadline');
  const benefits = el('textarea', { class: 'input', rows: 5, maxlength: 900, placeholder: 'One benefit per line, up to 8\nসুতি কাপড়, গরমে আরামদায়ক\nরং না উঠার গ্যারান্টি' });
  benefits.value = form.benefits_text; benefits.addEventListener('input', () => { form.benefits_text = benefits.value; changed(); });
  const button = bind(el('input', { class: 'input', maxlength: 30, placeholder: L.DEFAULT_BUTTON }), 'button_text');
  page.append(card('Page text', field('Headline', headline), field('Sub-headline', sub), field('Benefits (one per line)', benefits), field('Button text', button, 'Leave empty to use "' + L.DEFAULT_BUTTON + '".')));

  /* photos */
  const grid = el('div', { class: 'lp-photo-grid' }), status = el('p', { class: 'muted', role: 'status' }, '');
  const file = el('input', { class: 'input', type: 'file', accept: 'image/*', id: 'lpFile' });
  const pool = () => [...new Set([...(online.photos || []), ...uploaded, ...form.photos])];
  function drawPhotos() {
    grid.replaceChildren(...pool().map(path => {
      const at = form.photos.indexOf(path);
      return el('button', { class: 'lp-pick', type: 'button', 'aria-pressed': String(at >= 0), 'aria-label': at >= 0 ? 'Photo ' + (at + 1) + ' chosen. Tap to remove.' : 'Tap to choose this photo',
        onclick: () => { form.photos = L.togglePhoto(form.photos, path); changed(); drawPhotos(); } },
        el('img', { src: urlOf(path), alt: '' }), at >= 0 ? el('span', { class: 'lp-no' }, at === 0 ? 'Main' : String(at + 1)) : null);
    }));
    file.disabled = uploading || form.photos.length >= L.MAX_PHOTOS;
  }
  file.addEventListener('change', async () => {
    const chosen = file.files && file.files[0]; file.value = '';
    if (!chosen) return;
    if (form.photos.length >= L.MAX_PHOTOS) { toast('Maximum 8 photos.', 'error'); return; }
    if (chosen.type && !chosen.type.startsWith('image/')) { toast('Please select an image file.', 'error'); return; }
    uploading = true; drawPhotos(); status.textContent = 'Preparing and uploading photo...';
    try {
      const path = await uploadPhoto(productId, chosen);
      uploaded.push(path); form.photos = L.togglePhoto(form.photos, path); changed();
      status.textContent = 'Photo added. Press Save to keep it.';
    } catch (e) { status.textContent = 'Upload failed: ' + (e && e.message ? e.message : 'could not upload'); toast(status.textContent, 'error'); }
    finally { uploading = false; drawPhotos(); }
  });
  const clearBtn = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { form.photos = []; changed(); drawPhotos(); } }, 'Clear my choice and start again');
  page.append(card('Photos', el('p', { class: 'muted' }, 'Tap the photos to show on the page, in the order you tap. The first photo you tap is the main photo (tap a chosen photo again to remove it). Add new photos from your phone too (they are saved only for this page).'),
    grid, clearBtn, field('Add a photo', file), status));

  /* video: file from the phone, or a YouTube / Facebook link */
  const videoNote = el('p', { class: 'muted', role: 'status' }, '');
  const video = bind(el('input', { class: 'input', type: 'url', maxlength: 300, autocomplete: 'off', autocapitalize: 'none', placeholder: 'https://www.youtube.com/watch?v=...' }), 'video_url', () => {
    const v = form.video_url.trim();
    videoNote.textContent = !v ? '' : L.parseVideo(v) ? 'Video link is OK.' : 'This is not a YouTube or Facebook video link.';
  });
  const videoFile = el('input', { class: 'input', type: 'file', accept: 'video/mp4,video/webm,video/quicktime', id: 'lpVideoFile' });
  const videoView = el('div', {}), videoStatus = el('p', { class: 'muted', role: 'status' }, '');
  const uploadedVideos = new Set(); let videoBusy = false;
  function drawVideo() {
    videoView.replaceChildren(...(form.video_path ? [
      el('video', { controls: true, playsinline: true, preload: 'metadata', src: L.videoUrl(getConfig().url, form.video_path), style: 'width:100%;max-height:300px;border-radius:8px;background:#000;margin-bottom:var(--s2)' }),
      el('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: () => { form.video_path = ''; changed(); videoStatus.textContent = 'Video removed. Press Save to keep this change.'; drawVideo(); } }, 'Remove uploaded video')] : []));
    videoFile.disabled = videoBusy;
  }
  videoFile.addEventListener('change', async () => {
    const chosen = videoFile.files && videoFile.files[0]; videoFile.value = '';
    if (!chosen) return;
    const bad = L.checkVideoFile(chosen);
    if (bad) { videoStatus.textContent = bad; toast(bad, 'error'); return; }
    videoBusy = true; drawVideo(); videoStatus.textContent = 'Uploading video... 0%';
    try {
      const path = await uploadVideo(L.videoPathFor(productId, uuid(), chosen.type), chosen, n => { videoStatus.textContent = 'Uploading video... ' + n + '%'; });
      uploadedVideos.add(path); form.video_path = path; changed();
      videoStatus.textContent = 'Video uploaded. Press Save to keep it.';
    } catch (e) { videoStatus.textContent = 'Upload failed: ' + (e && e.message ? e.message : 'could not upload'); toast(videoStatus.textContent, 'error'); }
    finally { videoBusy = false; drawVideo(); }
  });
  page.append(card('Video (optional)', el('p', { class: 'muted' }, 'Upload a short video from your phone (mp4, webm or mov, up to 25 MB, about 30 seconds is best), or paste a YouTube / Facebook link. The video plays on the page, below the benefits. If you add both, the uploaded video is shown.'),
    videoView, field('Upload a video', videoFile), videoStatus, field('Or paste a video link', video), videoNote));
  drawVideo();

  /* customer reviews: written lines + screenshots */
  const reviews = el('textarea', { class: 'input', rows: 6, maxlength: 4000, placeholder: 'One review per line: Name | Comment | Stars (optional)\nরহিম | কাপড় খুব ভালো, সাইজ ঠিক আছে | 5\nকরিম | দ্রুত ডেলিভারি পেয়েছি' });
  reviews.value = form.reviews_text; reviews.addEventListener('input', () => { form.reviews_text = reviews.value; changed(); });
  const shots = el('div', { class: 'lp-photo-grid' }), shotStatus = el('p', { class: 'muted', role: 'status' }, '');
  const shotFile = el('input', { class: 'input', type: 'file', accept: 'image/*', id: 'lpShot' });
  let shotBusy = false;
  function drawShots() {
    shots.replaceChildren(...form.review_photos.map((path, i) => el('button', { class: 'lp-pick', type: 'button', 'aria-pressed': 'true', 'aria-label': 'Screenshot ' + (i + 1) + '. Tap to remove.',
      onclick: () => { form.review_photos = form.review_photos.filter(x => x !== path); changed(); drawShots(); } },
      el('img', { src: urlOf(path), alt: '' }), el('span', { class: 'lp-no' }, '✕'))));
    shotFile.disabled = shotBusy || form.review_photos.length >= L.MAX_REVIEW_PHOTOS;
  }
  shotFile.addEventListener('change', async () => {
    const chosen = shotFile.files && shotFile.files[0]; shotFile.value = '';
    if (!chosen) return;
    if (form.review_photos.length >= L.MAX_REVIEW_PHOTOS) { toast('Maximum ' + L.MAX_REVIEW_PHOTOS + ' screenshots.', 'error'); return; }
    if (chosen.type && !chosen.type.startsWith('image/')) { toast('Please select an image file.', 'error'); return; }
    shotBusy = true; drawShots(); shotStatus.textContent = 'Preparing and uploading screenshot...';
    try {
      const path = await uploadPhoto(productId, chosen);
      form.review_photos = [...form.review_photos, path]; changed();
      shotStatus.textContent = 'Screenshot added. Press Save to keep it.';
    } catch (e) { shotStatus.textContent = 'Upload failed: ' + (e && e.message ? e.message : 'could not upload'); toast(shotStatus.textContent, 'error'); }
    finally { shotBusy = false; drawShots(); }
  });
  page.append(card('Customer reviews (optional)', el('p', { class: 'muted' }, 'Write one review per line like this:  Name | Comment | Stars. Stars (1 to 5) are optional. Up to ' + L.MAX_REVIEWS + ' reviews. Use only real reviews from your customers.'),
    field('Written reviews', reviews),
    el('p', { class: 'muted' }, 'You can also add screenshots of real customer messages (WhatsApp / Messenger). Up to ' + L.MAX_REVIEW_PHOTOS + '. Hide phone numbers and profile photos before uploading. Tap a screenshot to remove it.'),
    shots, field('Add a screenshot', shotFile), shotStatus));
  drawShots();

  /* page address, pixel, on/off */
  const slug = el('input', { class: 'input', maxlength: 60, autocapitalize: 'none', autocomplete: 'off', placeholder: 'red-panjabi' });
  slug.value = form.slug; slug.addEventListener('input', () => { form.slug = slug.value.trim().toLowerCase(); slugTouched = true; changed(); drawLink(); });
  const link = el('div', { class: 'lp-link' }), linkRow = el('div', { class: 'btn-row' });
  function drawLink() {
    const ok = L.isSlug(form.slug), u = ok ? pageUrl(form.slug) : '';
    link.textContent = ok ? u : 'Write a page address (3 to 60 small English letters, numbers, hyphens).';
    linkRow.replaceChildren(...(ok ? [el('button', { class: 'btn btn-sm', type: 'button', onclick: () => copy(u) }, 'Copy link'),
      el('a', { class: 'btn btn-sm', href: u, target: '_blank', rel: 'noopener' }, 'Open / preview')] : []));
  }
  const pixel = bind(el('input', { class: 'input', maxlength: 40, autocomplete: 'off', placeholder: 'Optional' }), 'tiktok_pixel');
  const active = el('input', { type: 'checkbox', id: 'lpActive' }); active.checked = form.is_active;
  active.addEventListener('change', () => { form.is_active = active.checked; changed(); });
  page.append(card('Page link', field('Page address', slug, 'Small English letters, numbers and hyphens, for example red-panjabi.'), link, linkRow),
    card('Tracking', el('p', { class: 'muted' }, 'The Facebook Pixel of your shop works on every landing page automatically.'), field('TikTok Pixel ID (optional)', pixel, 'Only if you advertise on TikTok. Leave empty otherwise.')),
    card('Show to customers', el('label', { class: 'btn-row', for: 'lpActive', style: 'align-items:center' }, active, el('span', {}, 'This page is ON (customers can open it)')),
      el('p', { class: 'muted' }, 'A page that is not ON can be previewed only by you while signed in. Customers can order only while the shop is open (Shop Settings).')));
  drawPhotos(); drawLink();

  /* save / delete */
  const errors = el('div', { class: 'card hidden', role: 'alert', style: 'border-color:var(--danger);margin-bottom:var(--s3)' });
  const saveBtn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save');
  saveBtn.addEventListener('click', async () => {
    const res = L.buildRow(productId, form);
    errors.replaceChildren(...(res.ok ? [] : res.errors.map(t => el('p', {}, t)))); errors.classList.toggle('hidden', res.ok);
    if (!res.ok) { errors.scrollIntoView({ block: 'nearest' }); return; }
    saveBtn.disabled = true;
    try {
      const r = saved ? await send('/rest/v1/landing_pages?id=eq.' + saved.id, 'PATCH', res.row) : await send('/rest/v1/landing_pages', 'POST', res.row);
      if (!r.ok || !r.data || !r.data[0]) {
        const dup = r.status === 409 || /duplicate|unique/i.test(r.error || '');
        toast(r.networkError ? 'Cannot reach the server. Nothing was saved.' : dup ? 'This page address is already used. Change it and save again.' : r.error || 'Not saved.', 'error'); return;
      }
      dirty = false; toast('Landing page saved.', 'ok');
      for (const old of new Set([...uploadedVideos, saved && saved.video_path].filter(Boolean))) if (old !== form.video_path) await removeVideoFile(old);
      if (!saved) location.replace('./landing-pages.html?id=' + r.data[0].id);
    } finally { saveBtn.disabled = false; }
  });
  const actions = [saveBtn];
  if (saved) actions.push(el('button', { class: 'btn btn-danger', type: 'button', onclick: async () => {
    if (!await confirmDialog({ title: 'Delete this landing page?', message: 'The link will stop working. Orders already placed stay in Online Orders.', confirmText: 'Delete' })) return;
    const r = await send('/rest/v1/landing_pages?id=eq.' + saved.id, 'DELETE');
    if (!r.ok) { toast(r.error || 'Not deleted.', 'error'); return; }
    if (saved.video_path) await removeVideoFile(saved.video_path);
    dirty = false; location.replace('./landing-pages.html');
  } }, 'Delete'));
  page.append(errors, el('div', { class: 'btn-row' }, ...actions));
}

async function showEditor(page, id, asCopy) {
  if (!UUID.test(id)) { page.append(empty('Page not found', 'The link is not valid.')); return; }
  const r = await get('/rest/v1/landing_pages?select=*&id=eq.' + id);
  if (!r.ok) { page.append(loadError(r)); return; }
  if (!r.data[0]) { page.append(empty('Page not found', 'It may have been deleted.')); return; }
  const o = await get('/rest/v1/online_products?select=product_id,photos,online_category,products(name,product_code,selling_price)&product_id=eq.' + r.data[0].product_id);
  if (!o.ok) { page.append(loadError(o)); return; }
  page.replaceChildren();
  const online = o.data[0] || { product_id: r.data[0].product_id, photos: [], products: {} };
  if (asCopy) startEditor(page, null, online, r.data[0]); else startEditor(page, r.data[0], online);
}

async function init() {
  const ctx = await boot('landing-pages');
  if (!ctx) return;
  const page = document.querySelector('.page');
  page.replaceChildren(el('div', { class: 'page-header' }, el('h1', {}, 'Landing Pages')));
  if (ctx.offline) { page.append(empty('You are offline', 'Landing pages can be changed only while online.')); return; }
  const q = new URLSearchParams(location.search), id = q.get('id');
  if (id) { page.replaceChildren(); await showEditor(page, id); }
  else if (q.get('copy')) { page.replaceChildren(); await showEditor(page, q.get('copy'), true); }
  else if (q.get('new')) { page.replaceChildren(el('div', { class: 'page-header' }, el('h1', {}, 'New landing page'), el('a', { class: 'btn', href: './landing-pages.html' }, '← Landing Pages'))); await pickProduct(page); }
  else await showList(page);
}
init();
