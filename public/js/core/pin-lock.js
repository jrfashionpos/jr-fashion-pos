/*
FILE: public/js/core/pin-lock.js
PURPOSE: PIN lock of the POS on THIS device. The PIN is kept only as a salted hash in localStorage.
         Asked when the app is opened again, or after 2 minutes in the background.
*/
import { el } from './ui.js';
import { signOut } from './auth.js';

const KEY = 'jrpos.pin.v1', OPEN = 'jrpos.pin.open', HIDDEN = 'jrpos.pin.hidden', TRIES = 'jrpos.pin.tries';
const AWAY_MS = 120000;

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const hasPin = () => !!read();
export const validPin = p => /^\d{4,6}$/.test(p);

async function hash(pin, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}
export async function setPin(pin) {
  const salt = crypto.randomUUID();
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await hash(pin, salt) }));
  sessionStorage.setItem(OPEN, '1');
}
export function removePin() { localStorage.removeItem(KEY); localStorage.removeItem(TRIES); }

/** {ok} or {ok:false, error}. 5 wrong PINs = wait 30 seconds. */
export async function checkPin(pin) {
  const saved = read();
  if (!saved) return { ok: true };
  let t = {}; try { t = JSON.parse(localStorage.getItem(TRIES)) || {}; } catch { /* start again */ }
  if (t.until > Date.now()) return { ok: false, error: '৩০ সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।' };
  if (await hash(pin, saved.salt) === saved.hash) { localStorage.removeItem(TRIES); return { ok: true }; }
  const n = (t.n || 0) + 1;
  localStorage.setItem(TRIES, JSON.stringify(n >= 5 ? { n: 0, until: Date.now() + 30000 } : { n }));
  return { ok: false, error: 'PIN ভুল হয়েছে।' };
}

const away = () => { const at = Number(sessionStorage.getItem(HIDDEN)); return at && Date.now() - at > AWAY_MS; };

let waiting = null;
function showLock() {
  if (waiting) return waiting;
  waiting = new Promise(done => {
    const input = el('input', { class: 'input', type: 'password', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', 'aria-label': 'PIN', style: 'text-align:center;font-size:24px;letter-spacing:8px' });
    const msg = el('p', { role: 'alert', style: 'color:#a3271f;min-height:24px;margin:8px 0' });
    const open = el('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'খুলুন');
    const forgot = el('button', { class: 'btn btn-block', type: 'button', style: 'margin-top:12px' }, 'PIN ভুলে গেছি');
    const form = el('form', { style: 'width:100%;max-width:300px;text-align:center' }, el('h2', {}, '🔒 PIN দিন'), input, msg, open, forgot);
    const screen = el('div', { role: 'dialog', 'aria-modal': 'true', style: 'position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:24px;background:#fff;color:#111827' }, form);
    const rest = [...document.body.children];
    rest.forEach(n => { n.inert = true; });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const r = await checkPin(input.value);
      input.value = '';
      if (!r.ok) { msg.textContent = r.error; input.focus(); return; }
      sessionStorage.setItem(OPEN, '1'); sessionStorage.removeItem(HIDDEN);
      rest.forEach(n => { n.inert = false; });
      screen.remove(); waiting = null; done();
    });
    forgot.addEventListener('click', async () => {
      if (forgot.dataset.sure !== '1') { forgot.dataset.sure = '1'; msg.textContent = 'আবার চাপলে লগ আউট হবে। ইমেইল-পাসওয়ার্ড দিয়ে ঢুকতে হবে।'; return; }
      await signOut(); removePin(); location.replace(new URL('../../pages/login.html', import.meta.url).href);
    });
    document.body.append(screen);
    input.focus();
  });
  return waiting;
}

let watching = false;
/** Called by boot() before any private page is drawn. */
export async function ensureUnlocked() {
  if (!watching) {
    watching = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (!waiting) sessionStorage.setItem(HIDDEN, String(Date.now())); }
      else if (hasPin() && away()) { sessionStorage.removeItem(OPEN); showLock(); }
    });
  }
  if (hasPin() && (!sessionStorage.getItem(OPEN) || away())) { sessionStorage.removeItem(OPEN); await showLock(); }
}
