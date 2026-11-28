/*
FILE: public/js/core/photo-upload.js
PURPOSE: Make a chosen picture small (JPEG), then add it to / delete it from the Supabase "product-photos" bucket.
*/
import { getConfig } from './config.js';
import { getAccessToken } from './auth.js';
import { BUCKET, fitSize, photoUrl } from '../modules/online-logic.js';

export const urlOf = path => photoUrl(getConfig().url, path);

export async function shrinkImage(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = src;
    try { await img.decode(); } catch { throw new Error('This file is not a picture that can be opened. Use a JPG or PNG photo.'); }
    const { width, height } = fitSize(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.82));
    if (!blob) throw new Error('Could not prepare the photo.');
    return blob;
  } finally { URL.revokeObjectURL(src); }
}

async function call(path, options) {
  const cfg = getConfig(), token = await getAccessToken();
  let res;
  try {
    res = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${path}`, { ...options, signal: AbortSignal.timeout(60000),
      headers: { apikey: cfg.key, Authorization: 'Bearer ' + token, ...options.headers } });
  } catch { throw new Error('Cannot reach the server. Check your internet.'); }
  if (!res.ok) {
    let msg = ''; try { msg = (await res.json()).message || ''; } catch { /* no body */ }
    throw new Error(/bucket not found/i.test(msg) ? 'Photo storage is missing. Run 013_online_products.sql in Supabase.' : msg || 'Photo storage error ' + res.status);
  }
}

/** -> storage path of the new photo */
export async function uploadPhoto(productId, file) {
  const blob = await shrinkImage(file);
  const id = globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2);
  const path = `${productId}/${id}.jpg`;
  await call(path, { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg' } });
  return path;
}
export const deletePhoto = path => call(path, { method: 'DELETE', headers: {} });
