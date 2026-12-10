/*
FILE: public/js/core/app.js
PURPOSE: Boot for every private page:  const ctx = await boot('products');
         checks connection + sign-in (requireAuth), then builds the shared shell around the page:
         top bar, drawer/sidebar with the 15 menu items, and the footer
         (Online/Offline, last sync, last backup, owner, Logout).
STATUS: written (Task 5)
*/
import { requireAuth, signOut, getAccessToken } from './auth.js';
import { request } from './supabase-client.js';
import { el, confirmDialog } from './ui.js';
import { buildNav, createDrawer, MENU } from './router.js';
import { watchOnline, getLastSync, markSynced } from './sync-status.js';
import { formatDateTime, timeAgo } from './format.js';
import { createQuickNav } from './quick-nav.js';
import { ensureUnlocked } from './pin-lock.js';

const DEFAULT_NAME = 'JR FASHION POS';

async function authedGet(path) {
  const token = await getAccessToken();
  return request(path, { token });
}

async function loadShop() {
  const r = await authedGet('/rest/v1/settings?select=shop_name,label_shop_name,label_width_mm,label_height_mm&id=eq.1');
  if (r.ok) { markSynced(); return (r.data && r.data[0]) || null; }
  return null;
}

/** null = never backed up, undefined = unknown (offline/error), string = ISO time of last backup */
async function loadLastBackup() {
  const r = await authedGet('/rest/v1/backup_jobs?select=created_at&kind=eq.export&status=eq.done&order=created_at.desc&limit=1');
  if (!r.ok) return undefined;
  markSynced();
  return (r.data && r.data[0] && r.data[0].created_at) || null;
}

export async function boot(activeKey) {
  const who = await requireAuth();
  if (!who) return null;
  await ensureUnlocked();

  const shop = who.offline ? null : await loadShop();
  const shopName = (shop && shop.shop_name) || DEFAULT_NAME;
  const item = MENU.find(m => m.key === activeKey);
  document.title = (item ? item.label + ' - ' : '') + shopName;

  const app = document.querySelector('.app') || document.body;
  const menuBtn = el('button', { class: 'menu-btn', id: 'menuBtn', 'aria-label': 'Open menu', 'aria-controls': 'sidebar', 'aria-expanded': 'false' }, '☰');
  const topbar = el('header', { class: 'topbar' }, menuBtn, el('span', { class: 'topbar-title' }, item ? item.label : shopName));
  const backdrop = el('div', { class: 'backdrop' });

  const dot = el('span', { class: 'status-dot' });
  const onlineText = el('span', {}, 'Online');
  const syncText = el('div', {}, 'Last sync: —');
  const backupText = el('div', {}, 'Last backup: —');
  const logout = el('button', { class: 'btn btn-sm btn-block', onclick: async () => {
    if (await confirmDialog({ title: 'Sign out?', message: 'You will need to sign in again on this device.', confirmText: 'Sign out', danger: false })) {
      await signOut(); location.replace('./login.html');
    }
  } }, 'Log out');

  const footer = el('div', { class: 'sidebar-footer' },
    el('div', {}, dot, onlineText), syncText, backupText,
    el('div', { class: 'owner', title: (who.user && who.user.email) || '' }, 'Owner: ' + ((who.user && who.user.email) || '—')),
    logout);
  const sidebar = el('aside', { class: 'sidebar', id: 'sidebar' },
    el('div', { class: 'brand' }, shopName), buildNav(activeKey), footer);

  app.prepend(topbar, backdrop, sidebar);
  createDrawer({ sidebar, backdrop, menuBtn });
  createQuickNav(activeKey);

  const refreshSync = () => { const t = getLastSync(); syncText.textContent = 'Last sync: ' + (t ? timeAgo(t) : '—'); };
  watchOnline(on => { dot.className = 'status-dot' + (on ? '' : ' offline'); onlineText.textContent = on ? 'Online' : 'Offline'; refreshSync(); });
  refreshSync();
  setInterval(refreshSync, 30000);

  loadLastBackup().then(t => {
    if (t === undefined) return;
    backupText.textContent = t ? 'Last backup: ' + formatDateTime(t) : 'No backup yet';
    if (!t) backupText.style.color = 'var(--warn)';
    refreshSync();
  });

  return { user: who.user, offline: !!who.offline, shop };
}
