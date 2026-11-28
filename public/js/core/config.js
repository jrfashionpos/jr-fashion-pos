/*
FILE: public/js/core/config.js
PURPOSE: Stores THIS shop's Supabase Project URL + Publishable key in the browser, and validates them.
         Refuses secret / service_role keys. Nothing secret is ever stored.
STATUS: written (Task 3)
*/
import { SHOP_CONFIG } from '../shop-config.js';

export const STORAGE_KEY = 'jrpos.connection.v1';
export const EXPECTED_SCHEMA_MAJOR = 1; // Setup SQL "1.x.x" is compatible with this app

/** Accepts "abcd.supabase.co" or "https://abcd.supabase.co/". Returns {ok,url} or {ok:false,error}. */
export function normalizeUrl(input) {
  let v = String(input ?? '').trim();
  if (!v) return { ok: false, error: 'Enter the Project URL.' };
  if (/^http:\/\//i.test(v)) return { ok: false, error: 'The Project URL must start with https://' };
  if (!/^https:\/\//i.test(v)) v = 'https://' + v;
  let u;
  try { u = new URL(v); } catch { return { ok: false, error: 'This is not a valid URL.' }; }
  if (/(^|\.)supabase\.com$/i.test(u.hostname)) {
    return { ok: false, error: 'That is the Supabase dashboard link. Use the Project URL from Project Settings → API (it looks like https://xxxx.supabase.co).' };
  }
  if (u.pathname !== '/' && u.pathname !== '') {
    return { ok: false, error: 'Use only the base URL, for example https://xxxx.supabase.co (nothing after the .co).' };
  }
  return { ok: true, url: u.origin };
}

function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return decodeURIComponent(escape(atob(s)));
}

const SECRET_MSG = 'This is a SECRET key. Never put it in the app. Use the Publishable (anon) key instead.';

/** Accepts only publishable / anon keys. Rejects secret & service_role keys. */
export function classifyKey(input) {
  const k = String(input ?? '').replace(/\s+/g, '');
  if (!k) return { ok: false, error: 'Enter the Publishable key.' };
  if (/^sb_secret_/i.test(k)) return { ok: false, secret: true, error: SECRET_MSG };
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(k)) return { ok: true, key: k, kind: 'publishable' };
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(b64urlDecode(parts[1]));
      if (payload.role === 'service_role') return { ok: false, secret: true, error: SECRET_MSG };
      if (payload.role === 'anon') return { ok: true, key: k, kind: 'anon' };
    } catch { /* fall through */ }
  }
  return { ok: false, error: 'This does not look like a Supabase Publishable (anon) key.' };
}

/** The connection written in js/shop-config.js, if it is filled in AND valid (secret keys are refused). */
export function getBuiltInConfig(cfg = SHOP_CONFIG) {
  if (!cfg || !String(cfg.url || '').trim() || !String(cfg.key || '').trim()) return null;
  const u = normalizeUrl(cfg.url), k = classifyKey(cfg.key);
  return u.ok && k.ok ? { url: u.url, key: k.key } : null;
}
export const hasBuiltInConfig = () => !!getBuiltInConfig();

/** Built-in connection (shop-config.js) wins; otherwise what was typed on the Setup screen in this browser. */
export function getConfig() {
  const built = getBuiltInConfig();
  if (built) return built;
  try {
    const c = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (c && typeof c.url === 'string' && typeof c.key === 'string') return { url: c.url, key: c.key };
  } catch { /* ignore */ }
  return null;
}

export function saveConfig({ url, key }) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ url, key, savedAt: new Date().toISOString() }));
}

export function clearConfig() {
  localStorage.removeItem(STORAGE_KEY);
}
