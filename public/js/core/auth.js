/*
FILE: public/js/core/auth.js
PURPOSE: Sign up / sign in / sign out (Supabase Auth over plain fetch), session refresh,
         claim_ownership(), and requireAuth() - the guard every private page calls first.
STATUS: written (Task 4)
*/
import { getConfig } from './config.js';
import { request, rpc, setTokenProvider } from './supabase-client.js';

const SESSION_KEY = 'jrpos.session.v1';

export function getSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (s && s.access_token && s.refresh_token) return s;
  } catch { /* ignore */ }
  return null;
}
function saveSession(t) {
  const s = {
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: t.expires_at || Math.floor(Date.now() / 1000) + (t.expires_in || 3600),
    user: { id: t.user && t.user.id, email: t.user && t.user.email },
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  return s;
}
export function clearSession() { localStorage.removeItem(SESSION_KEY); }

function friendly(r) {
  if (r.networkError) return 'Cannot reach the server. Check your internet and try again.';
  const d = r.data || {};
  const code = d.error_code || d.code || '';
  const msg = String(d.msg || d.message || d.error_description || '');
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return 'Wrong email or password.';
  if (code === 'email_not_confirmed' || /not confirmed/i.test(msg)) return 'Please confirm your email first (check your inbox), then sign in.';
  if (code === 'user_already_exists' || /already registered/i.test(msg)) return 'This email already has an account. Use Sign in.';
  if (code === 'weak_password' || /password/i.test(msg) && /(short|least|weak)/i.test(msg)) return 'Password is too weak. Use at least 8 characters.';
  if (code === 'signup_disabled' || /signups? (not allowed|disabled)/i.test(msg)) return 'New sign-ups are turned off for this shop.';
  if (r.status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') return 'Too many attempts. Wait a minute and try again.';
  return msg || r.error || 'Something went wrong. Please try again.';
}

export async function signIn(email, password) {
  const r = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: String(email).trim(), password } });
  if (!r.ok || !r.data || !r.data.access_token) return { ok: false, error: friendly(r) };
  return { ok: true, session: saveSession(r.data) };
}

/** Returns {ok, session} when signed in at once, or {ok, needsConfirmation:true} when the project requires email confirmation. */
export async function signUp(email, password) {
  const r = await request('/auth/v1/signup', { method: 'POST', body: { email: String(email).trim(), password } });
  if (!r.ok) return { ok: false, error: friendly(r) };
  if (r.data && r.data.access_token) return { ok: true, session: saveSession(r.data) };
  return { ok: true, needsConfirmation: true };
}

async function refresh(sess) {
  const r = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: sess.refresh_token } });
  if (r.ok && r.data && r.data.access_token) return saveSession(r.data);
  if (r.networkError) return sess;       // offline: keep the old session for now
  clearSession();                         // refresh token rejected: must sign in again
  return null;
}

/** Valid access token, refreshed when it is about to expire. null = not signed in. */
export async function getAccessToken() {
  let s = getSession();
  if (!s) return null;
  if (s.expires_at - Math.floor(Date.now() / 1000) < 60) s = await refresh(s);
  return s ? s.access_token : null;
}
setTokenProvider(getAccessToken);

export async function signOut() {
  const s = getSession();
  if (s) await request('/auth/v1/logout', { method: 'POST', token: s.access_token });
  clearSession();
}

export async function isOwner() {
  const r = await rpc('is_owner');
  return r.ok ? { ok: true, owner: r.data === true } : { ok: false, ...r };
}

/** First signed-in user becomes the owner. Safe to call again. */
export async function claimOwnership() {
  const r = await rpc('claim_ownership');
  return r.ok ? { ok: true, owner: r.data === true } : { ok: false, error: r.error };
}

const pageUrl = name => new URL(`../../pages/${name}.html`, import.meta.url).href;

/** Call first on every private page. Returns {user, offline?} or null (and redirects). */
export async function requireAuth() {
  if (!getConfig()) { location.replace(pageUrl('setup')); return null; }
  const token = await getAccessToken();
  if (!token) { location.replace(pageUrl('login')); return null; }
  const o = await isOwner();
  const s = getSession();
  if (!o.ok) {
    if (o.networkError) return { user: s && s.user, offline: true };
    if (o.status === 401) { clearSession(); location.replace(pageUrl('login')); return null; }
    return { user: s && s.user, error: o.error };
  }
  if (!o.owner) { await signOut(); location.replace(pageUrl('login') + '?reason=not_owner'); return null; }
  return { user: s && s.user };
}
