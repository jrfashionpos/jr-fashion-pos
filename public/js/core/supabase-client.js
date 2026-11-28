/*
FILE: public/js/core/supabase-client.js
PURPOSE: All talking to this shop's Supabase project, using plain fetch (no library needed):
         request() generic call, rpc() database functions, checkSetup() Setup-SQL check.
         A token provider (set by auth.js) adds the signed-in user's token automatically.
STATUS: written (Task 3 + 4)
*/
import { getConfig, EXPECTED_SCHEMA_MAJOR } from './config.js';

let tokenProvider = null;
export function setTokenProvider(fn) { tokenProvider = fn; }

/** Never throws. Returns { ok, status, data, range?, networkError?, error? }  (range = Content-Range header, e.g. "0-24/312") */
export async function request(path, { method = 'GET', body, token, headers = {}, cfg = getConfig(),
  fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  if (!cfg) return { ok: false, status: 0, data: null, error: 'Not connected.', noConfig: true };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const h = { apikey: cfg.key, 'Content-Type': 'application/json', ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  try {
    const res = await fetchImpl(cfg.url + path, {
      method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal,
    });
    let data = null;
    try { data = await res.json(); } catch { /* empty or non-JSON body */ }
    const error = res.ok ? null : (data && (data.message || data.msg || data.error_description || data.error)) || `Error ${res.status}`;
    const range = (res.headers && typeof res.headers.get === 'function' && res.headers.get('content-range')) || null;
    return { ok: res.ok, status: res.status, data, error, range };
  } catch {
    return { ok: false, status: 0, data: null, networkError: true, error: 'Cannot reach the server.' };
  } finally {
    clearTimeout(timer);
  }
}

/** Call a database function as the signed-in user (token added automatically). */
export async function rpc(name, args = {}) {
  const token = tokenProvider ? await tokenProvider() : null;
  return request(`/rest/v1/rpc/${name}`, { method: 'POST', body: args, token });
}

/**
 * Calls the public function get_setup_status() created by JR_POS_SETUP.sql.
 * Returns { ok, code, message, data? }.
 * codes: ok | no_config | network | bad_key | not_setup | wrong_project | server | version
 */
export async function checkSetup(cfg = getConfig(), { timeoutMs = 10000, fetchImpl = globalThis.fetch } = {}) {
  if (!cfg) return { ok: false, code: 'no_config', message: 'Not connected yet.' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(`${cfg.url}/rest/v1/rpc/get_setup_status`, {
      method: 'POST',
      headers: { apikey: cfg.key, 'Content-Type': 'application/json' },
      body: '{}',
      signal: ctrl.signal,
    });
  } catch {
    return { ok: false, code: 'network', message: 'Cannot reach this project. Check the URL and your internet. A free project that was idle may be paused: open it in the Supabase dashboard and restore it.' };
  } finally {
    clearTimeout(timer);
  }

  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }

  if (res.status === 401 || res.status === 403) {
    return { ok: false, code: 'bad_key', message: 'The project rejected this key. Copy the Publishable (anon) key again from Project Settings → API.' };
  }
  if (res.status === 404) {
    const missingFn = body && (body.code === 'PGRST202' || /Could not find the function/i.test(body.message || ''));
    return missingFn
      ? { ok: false, code: 'not_setup', message: 'Connected, but the setup is not done. Run JR_POS_SETUP.sql in the SQL Editor of this project, wait a minute, then test again.' }
      : { ok: false, code: 'wrong_project', message: 'This address is not a Supabase project API. Check the Project URL.' };
  }
  if (!res.ok) {
    return { ok: false, code: 'server', message: `The project returned an error (${res.status}). Try again in a minute.` };
  }

  const version = body && body.schema_version;
  if (!version) return { ok: false, code: 'not_setup', message: 'Connected, but the setup data is missing. Run JR_POS_SETUP.sql again.' };
  const major = parseInt(String(version).split('.')[0], 10);
  if (major !== EXPECTED_SCHEMA_MAJOR) {
    return { ok: false, code: 'version', message: `This project uses setup version ${version}, but the app needs version ${EXPECTED_SCHEMA_MAJOR}.x. Run the matching update SQL.`, data: body };
  }
  return { ok: true, code: 'ok', message: 'Connected.', data: { schema_version: version, has_owner: !!body.has_owner } };
}
