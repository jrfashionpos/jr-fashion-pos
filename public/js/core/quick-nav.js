/*
FILE: public/js/core/quick-nav.js
PURPOSE: Bottom "Quick navigation" bar on every private page. Scrolling UP shows it, scrolling DOWN hides it.
         Shows ALL menu pages (from MENU); scrolls sideways on phones and centres the current page.
*/
import { el } from './ui.js';
import { MENU } from './router.js';

// Every menu page, in menu order. Short labels so they fit; the bar scrolls sideways on small screens.
const ICON = { dashboard: '🏠', pos: '🧾', sales: '📈', products: '👕', 'online-orders': '🛍️', 'online-products': '🌐', 'shop-settings': '🏪', reviews: '⭐', slides: '🖼️', categories: '🏷️', stock: '📦', purchases: '🛒',
  customers: '👥', suppliers: '🚚', dues: '💳', returns: '↩️', expenses: '💸', reports: '📊', backup: '💾', settings: '⚙️' };
const SHORT = { dashboard: 'Home', pos: 'POS', stock: 'Stock', dues: 'Dues', 'online-orders': 'Orders', 'online-products': 'Online', 'shop-settings': 'Shop', backup: 'Backup' };

export function createQuickNav(activeKey) {
  const links = MENU.map(m => el('a', { href: './' + m.href, 'data-key': m.key, 'aria-current': m.key === activeKey ? 'page' : false },
    el('span', { class: 'qn-icon', 'aria-hidden': 'true' }, ICON[m.key] || '•'), el('span', { class: 'qn-label' }, SHORT[m.key] || m.label.replace(' Management', '').replace(' / New Sale', '').replace('Backup & Restore', 'Backup'))));
  const bar = el('nav', { class: 'quick-nav', 'aria-label': 'Quick navigation' }, links);
  document.body.append(bar);
  const cur = bar.querySelector('[aria-current="page"]');   // open page is centred in the bar
  if (cur) bar.scrollLeft = cur.offsetLeft - (bar.clientWidth - cur.offsetWidth) / 2;
  document.body.classList.add('has-qnav');
  // Floating "new sale" bubble: stays on screen on every private page except the POS itself
  if (activeKey !== 'pos' && MENU.some(m => m.key === 'pos'))
    document.body.append(el('a', { class: 'pos-fab', href: './' + MENU.find(m => m.key === 'pos').href, 'aria-label': 'POS Sale' },
      el('span', { 'aria-hidden': 'true' }, '🧾'), el('small', {}, 'POS')));

  let shown = true, lastY = window.scrollY, ticking = false;
  const set = on => { if (on === shown) return; shown = on; bar.classList.toggle('hidden', !on); document.body.classList.toggle('qnav-visible', on); };
  document.body.classList.add('qnav-visible');
  const THRESH = 8;
  window.addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      const y = Math.max(0, window.scrollY), d = y - lastY;
      const atBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 2;
      if (y <= 0 || (d < -THRESH)) set(true);          // top of page, or scrolling up
      else if (d > THRESH && !atBottom) set(false);    // scrolling down
      if (Math.abs(d) > THRESH || y <= 0) lastY = y;
      ticking = false;
    });
  }, { passive: true });
  // Typing on a phone: keyboard opens -> keep the bar out of the way
  document.addEventListener('focusin', e => { if (e.target.matches('input,textarea,select')) bar.classList.add('kb'); });
  document.addEventListener('focusout', () => bar.classList.remove('kb'));
  return bar;
}
