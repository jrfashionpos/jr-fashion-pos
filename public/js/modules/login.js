/*
FILE: public/js/modules/login.js
PURPOSE: Logic of pages/login.html: Sign in, or (only while the shop has no owner) create the owner account.
STATUS: written (Task 4)
*/
import { getConfig } from '../core/config.js';
import { checkSetup } from '../core/supabase-client.js';
import { signIn, signUp, signOut, claimOwnership, isOwner, getAccessToken } from '../core/auth.js';

const $ = id => document.getElementById(id);
let mode = 'signin';
let hasOwner = true;

const msg = (text, kind = 'bad') => { const b = $('msg'); b.textContent = text; b.className = 'card ' + (kind === 'ok' ? 'res-ok' : 'res-bad'); b.classList.toggle('hidden', !text); };
const busy = on => { $('submit').disabled = on; $('submit').textContent = on ? 'Please wait…' : (mode === 'signin' ? 'Sign in' : 'Create owner account'); };

function setMode(m) {
  mode = m;
  $('confirmField').classList.toggle('hidden', m !== 'signup');
  $('tabIn').setAttribute('aria-pressed', m === 'signin');
  $('tabUp').setAttribute('aria-pressed', m === 'signup');
  $('password').autocomplete = m === 'signin' ? 'current-password' : 'new-password';
  $('title').textContent = m === 'signin' ? 'Sign in' : 'Create the owner account';
  $('hint').textContent = m === 'signup' ? 'This shop has no owner yet. The first account you create here becomes the owner.' : '';
  msg(''); busy(false);
}

async function goDashboard() { location.replace('./dashboard.html'); }

async function afterSignIn() {
  if (!hasOwner) { const c = await claimOwnership(); if (!c.ok) return msg('Could not set up the owner account: ' + c.error); }
  const o = await isOwner();
  if (o.ok && !o.owner) { await signOut(); return msg('This account is not the owner of this shop. Sign in with the owner account.'); }
  if (!o.ok) return msg(o.networkError ? 'Cannot reach the server.' : (o.error || 'Could not verify the account.'));
  goDashboard();
}

async function onSubmit(e) {
  e.preventDefault();
  const email = $('email').value.trim(), password = $('password').value;
  if (!email || !password) return msg('Enter your email and password.');
  if (mode === 'signup') {
    if (password.length < 8) return msg('Use at least 8 characters for the password.');
    if (password !== $('password2').value) return msg('The two passwords do not match.');
  }
  busy(true); msg('');
  if (mode === 'signup') {
    const r = await signUp(email, password);
    if (!r.ok) { busy(false); return msg(r.error); }
    if (r.needsConfirmation) { busy(false); setMode('signin'); return msg('Account created. Open the confirmation email, tap the link, then come back and sign in. (Tip: you can turn off "Confirm email" in Supabase → Authentication.)', 'ok'); }
    await afterSignIn(); busy(false); return;
  }
  const r = await signIn(email, password);
  if (!r.ok) { busy(false); return msg(r.error); }
  await afterSignIn(); busy(false);
}

async function init() {
  if (!getConfig()) return location.replace('./setup.html');
  $('shopUrl').textContent = getConfig().url;
  if (new URLSearchParams(location.search).get('reason') === 'not_owner') msg('That account is not the owner of this shop.');

  if (await getAccessToken()) { const o = await isOwner(); if (o.ok && o.owner) return goDashboard(); }

  const st = await checkSetup();
  if (!st.ok) { $('form').classList.add('hidden'); return msg(st.message + ' You can change the connection below.'); }
  hasOwner = st.data.has_owner;
  $('tabs').classList.toggle('hidden', hasOwner);
  $('form').addEventListener('submit', onSubmit);
  $('tabIn').addEventListener('click', () => setMode('signin'));
  $('tabUp').addEventListener('click', () => setMode('signup'));
  $('toggleEye').addEventListener('click', () => { const p = $('password'); p.type = p.type === 'password' ? 'text' : 'password'; });
  setMode(hasOwner ? 'signin' : 'signup');
}
init();
