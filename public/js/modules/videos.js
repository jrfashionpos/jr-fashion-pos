/*
FILE: public/js/modules/videos.js
PURPOSE: Shop Videos page (admin). Videos (uploaded file or YouTube / Facebook link) are written ONCE here. Customers see them in
         their own "Videos" section on the online shop home page (place it in Shop Settings > Home page sections),
         not inside Customer Reviews. Table: shop_videos (028_shop_reviews.sql). Rules: reviews-logic.js.
*/
import { boot } from '../core/app.js';
import { request } from '../core/supabase-client.js';
import { getAccessToken } from '../core/auth.js';
import { getConfig } from '../core/config.js';
import { el, toast, confirmDialog } from '../core/ui.js';
import { uploadVideo, removeVideoFile } from '../core/video-upload.js';
import * as L from './landing-logic.js';
import * as R from './reviews-logic.js';

const VIDEOS = '/rest/v1/shop_videos';
const get = async path => request(path, { token: await getAccessToken() });
const send = async (path, method, body) => request(path, { method, body, token: await getAccessToken(), headers: { Prefer: 'return=representation' } });
const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
const empty = (title, text) => el('div', { class: 'empty' }, el('strong', {}, title), text);
const loadError = r => empty('Could not load', r.networkError ? 'Cannot reach the server.'
  : (r.status === 404 || /shop_videos/.test((r.data && r.data.message) || '')) ? 'Run supabase/updates/028_shop_reviews.sql in Supabase, then reload.' : r.error);
const field = (label, input, hint) => el('div', { class: 'field' }, el('label', { class: 'label' }, label), input, hint ? el('small', { class: 'muted' }, hint) : null);
const card = (title, ...kids) => el('section', { class: 'card', style: 'margin-bottom:var(--s4)' }, el('h3', {}, title), ...kids);
const shortError = r => r.networkError ? 'Cannot reach the server. Nothing was saved.' : r.error || 'Not saved.';

function bindInput(form, key, input, after) {
  input.value = form[key]; input.addEventListener('input', () => { form[key] = input.value; if (after) after(); }); return input;
}
function errorBox() { return el('div', { class: 'card hidden', role: 'alert', style: 'border-color:var(--danger);margin-bottom:var(--s3)' }); }
function showErrors(box, list) { box.replaceChildren(...list.map(t => el('p', {}, t))); box.classList.toggle('hidden', !list.length); if (list.length) box.scrollIntoView({ block: 'nearest' }); }
const visibleBox = (form, id) => {
  const c = el('input', { type: 'checkbox', id }); c.checked = form.is_visible; c.addEventListener('change', () => { form.is_visible = c.checked; });
  return el('label', { class: 'btn-row', for: id, style: 'align-items:center' }, c, el('span', {}, 'Show to customers'));
};

/* ---------- videos ---------- */
function videoEditor(host, saved, reload) {
  const f = R.videoForm(saved), added = new Set(); let busy = false;
  const err = errorBox();
  const title = bindInput(f, 'title', el('input', { class: 'input', maxlength: R.MAX_TITLE, placeholder: 'e.g. কাপড়ের মান দেখুন (optional)' }));
  const note = el('p', { class: 'muted', role: 'status' }, '');
  const link = bindInput(f, 'video_url', el('input', { class: 'input', type: 'url', maxlength: 300, autocomplete: 'off', autocapitalize: 'none', placeholder: 'https://www.youtube.com/watch?v=...' }), () => {
    const v = f.video_url.trim(); note.textContent = !v ? '' : L.parseVideo(v) ? 'Video link is OK.' : 'This is not a YouTube or Facebook video link.';
  });
  const order = bindInput(f, 'sort_order', el('input', { class: 'input', inputmode: 'numeric', maxlength: 4 }));
  const view = el('div', {}), status = el('p', { class: 'muted', role: 'status' }, '');
  const file = el('input', { class: 'input', type: 'file', accept: 'video/mp4,video/webm,video/quicktime' });
  function drawVideo() {
    view.replaceChildren(...(f.video_path ? [el('video', { controls: true, playsinline: true, preload: 'metadata', src: L.videoUrl(getConfig().url, f.video_path), style: 'width:100%;max-height:300px;border-radius:8px;background:#000;margin-bottom:var(--s2)' }),
      el('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: () => { f.video_path = ''; status.textContent = 'Video removed. Press Save to keep this change.'; drawVideo(); } }, 'Remove uploaded video')] : []));
    file.disabled = busy;
  }
  file.addEventListener('change', async () => {
    const chosen = file.files && file.files[0]; file.value = '';
    if (!chosen) return;
    const bad = L.checkVideoFile(chosen);
    if (bad) { status.textContent = bad; toast(bad, 'error'); return; }
    busy = true; drawVideo(); status.textContent = 'Uploading video... 0%';
    try {
      const p = await uploadVideo(L.videoPathFor(uuid(), uuid(), chosen.type), chosen, n => { status.textContent = 'Uploading video... ' + n + '%'; });
      added.add(p); f.video_path = p; status.textContent = 'Video uploaded. Press Save to keep it.';
    } catch (e) { status.textContent = 'Upload failed: ' + (e && e.message ? e.message : 'could not upload'); toast(status.textContent, 'error'); }
    finally { busy = false; drawVideo(); }
  });
  const save = el('button', { class: 'btn btn-primary', type: 'button' }, 'Save video');
  save.addEventListener('click', async () => {
    const res = R.buildVideo(f); showErrors(err, res.ok ? [] : res.errors);
    if (!res.ok) return;
    save.disabled = true;
    try {
      const r = saved ? await send(VIDEOS + '?id=eq.' + saved.id, 'PATCH', res.row) : await send(VIDEOS, 'POST', res.row);
      if (!r.ok || !r.data || !r.data[0]) { toast(shortError(r), 'error'); return; }
      for (const old of new Set([...added, saved && saved.video_path].filter(Boolean))) if (old !== f.video_path) await removeVideoFile(old);
      toast('Video saved.', 'ok'); host.replaceChildren(); await reload();
    } finally { save.disabled = false; }
  });
  host.replaceChildren(card(saved ? 'Edit video' : 'New video',
    el('p', { class: 'muted' }, 'Upload a short video from your phone (mp4, webm or mov, up to 25 MB, about 30 seconds is best), or paste a YouTube / Facebook link. If you add both, the uploaded video is shown.'),
    field('Title (optional)', title), view, field('Upload a video', file), status, field('Or paste a video link', link), note,
    field('Order', order, 'Smaller number shows first (0, 1, 2...).'), visibleBox(f, 'vdVisible'), err,
    el('div', { class: 'btn-row' }, save, el('button', { class: 'btn', type: 'button', onclick: () => host.replaceChildren() }, 'Cancel'))));
  drawVideo(); host.scrollIntoView({ block: 'nearest' });
}

function videoRow(x, host, reload) {
  const toggle = async () => { const r = await send(VIDEOS + '?id=eq.' + x.id, 'PATCH', { is_visible: !x.is_visible }); if (!r.ok) toast(shortError(r), 'error'); else await reload(); };
  const del = async () => {
    if (!await confirmDialog({ title: 'Delete this video?', message: 'It disappears from the shop home page.', confirmText: 'Delete' })) return;
    const r = await send(VIDEOS + '?id=eq.' + x.id, 'DELETE');
    if (!r.ok) { toast(shortError(r), 'error'); return; }
    if (x.video_path) await removeVideoFile(x.video_path);
    await reload();
  };
  return el('div', { class: 'card', style: 'margin-bottom:var(--s3)' },
    el('div', { class: 'rv-main' }, el('strong', {}, x.title || 'Video'), el('div', { class: 'muted' }, x.video_path ? 'Uploaded video' : 'Video link'),
      el('div', {}, el('span', { class: 'badge ' + (x.is_visible ? 'badge-ok' : 'badge-warn') }, x.is_visible ? 'Shown' : 'Hidden'))),
    el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => videoEditor(host, x, reload) }, 'Edit'),
      el('button', { class: 'btn btn-sm', type: 'button', onclick: toggle }, x.is_visible ? 'Hide' : 'Show'),
      el('button', { class: 'btn btn-sm btn-danger', type: 'button', onclick: del }, 'Delete')));
}

/* ---------- page ---------- */
async function init() {
  const ctx = await boot('videos');
  if (!ctx) return;
  const page = document.querySelector('.page');
  page.replaceChildren(el('div', { class: 'page-header' }, el('h1', {}, 'Shop Videos')));
  if (ctx.offline) { page.append(empty('You are offline', 'Videos can be changed only while online.')); return; }
  page.append(el('div', { class: 'card', style: 'margin-bottom:var(--s3)' },
    el('p', { class: 'muted' }, 'Videos show in their own "Videos" section on your online shop home page, separate from Customer Reviews. Move or switch the section on and off in Shop Settings > Home page sections. Only one video plays at a time.'),
    el('a', { class: 'btn btn-sm', href: './shop-settings.html' }, 'Shop Settings')));
  const vidHost = el('div', {}), vidList = el('div', {});
  const reload = async () => {
    const b = await get(VIDEOS + '?select=*&order=sort_order.asc,created_at.desc&limit=100');
    vidList.replaceChildren(...(!b.ok ? [loadError(b)] : b.data.length ? b.data.map(x => videoRow(x, vidHost, reload)) : [empty('No videos yet', 'Press "+ Add video".')]));
  };
  page.append(el('div', { class: 'btn-row', style: 'margin-bottom:var(--s3)' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => videoEditor(vidHost, null, reload) }, '+ Add video')), vidHost, vidList);
  await reload();
}
init();
