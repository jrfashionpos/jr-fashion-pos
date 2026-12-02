/*
FILE: public/js/core/video-upload.js
PURPOSE: Add a video file to / delete it from the Supabase "landing-videos" bucket (027_landing_video_upload.sql).
         Used by Landing Pages and Customer Reviews (admin). Customers only watch videos by their public address.
*/
import { getConfig } from './config.js';
import { getAccessToken } from './auth.js';
import { request } from './supabase-client.js';
import { isVideoPath } from '../modules/landing-logic.js';

const base = () => String(getConfig().url).replace(/\/+$/, '') + '/storage/v1/object/landing-videos/';
async function headers() { return { apikey: getConfig().key, Authorization: 'Bearer ' + await getAccessToken() }; }

/** -> the storage path; onProgress gets 0..100 */
export async function uploadVideo(path, file, onProgress) {
  const h = await headers();
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', base() + path);
    Object.entries(h).forEach(([k, v]) => x.setRequestHeader(k, v));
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

/** delete a video file, but only when no landing page, no shop video and no slide uses it any more (copies share the file) */
export async function removeVideoFile(path) {
  try {
    if (!isVideoPath(path)) return;
    const token = await getAccessToken();
    for (const table of ['landing_pages', 'shop_videos', 'shop_slides']) {
      const used = await request(`/rest/v1/${table}?select=id&video_path=eq.${path}&limit=1`, { token });
      if (!used.ok || used.data.length) return;          // still used (or cannot check): keep the file
    }
    await fetch(base() + path, { method: 'DELETE', headers: await headers() });
  } catch { /* a leftover file is harmless */ }
}
