/*
FILE: public/js/modules/setup.js
PURPOSE: Logic of pages/setup.html: validate URL + key, test connection, save, continue to login.
STATUS: written (Task 3)
*/
import { normalizeUrl, classifyKey, getConfig, saveConfig, clearConfig, hasBuiltInConfig } from '../core/config.js';
import { checkSetup } from '../core/supabase-client.js';

const $ = id => document.getElementById(id);
let tested = null; // {url,key} that passed the test

function setBusy(b) { $('testBtn').disabled = b; $('testBtn').textContent = b ? 'Testing…' : 'Test connection'; }

function showResult(kind, lines) {
  const box = $('result');
  box.className = 'card ' + (kind === 'ok' ? 'res-ok' : 'res-bad');
  box.textContent = '';
  for (const t of lines) { const p = document.createElement('p'); p.textContent = t; box.append(p); }
  box.classList.remove('hidden');
}

function lockSave() { tested = null; $('saveBtn').disabled = true; }

async function onTest() {
  lockSave();
  $('urlErr').textContent = ''; $('keyErr').textContent = '';
  const u = normalizeUrl($('url').value);
  const k = classifyKey($('key').value);
  if (!u.ok) $('urlErr').textContent = u.error;
  if (!k.ok) $('keyErr').textContent = k.error;
  if (!u.ok || !k.ok) { $('result').classList.add('hidden'); return; }

  setBusy(true);
  const r = await checkSetup({ url: u.url, key: k.key });
  setBusy(false);

  if (!r.ok) { showResult('bad', ['✖ ' + r.message]); return; }
  tested = { url: u.url, key: k.key };
  $('saveBtn').disabled = false;
  showResult('ok', [
    '✔ Project reached',
    '✔ Setup SQL found (version ' + r.data.schema_version + ')',
    r.data.has_owner ? '✔ This shop already has an owner: sign in next.' : '• No owner yet: you will create the owner account next.',
  ]);
}

function onSave() {
  if (!tested) return;
  saveConfig(tested);
  location.href = './login.html';
}

function init() {
  const cur = getConfig();
  if (cur) {
    $('current').classList.remove('hidden');
    $('currentUrl').textContent = cur.url + (hasBuiltInConfig() ? '  (built into this app: js/shop-config.js)' : '');
    if (hasBuiltInConfig()) $('resetBtn').classList.add('hidden');
  }
  $('testBtn').addEventListener('click', onTest);
  $('saveBtn').addEventListener('click', onSave);
  $('url').addEventListener('input', lockSave);
  $('key').addEventListener('input', lockSave);
  $('resetBtn').addEventListener('click', () => $('modal').classList.remove('hidden'));
  $('mCancel').addEventListener('click', () => $('modal').classList.add('hidden'));
  $('mConfirm').addEventListener('click', () => { clearConfig(); location.reload(); });
}
init();
