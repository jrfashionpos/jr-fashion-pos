/*
FILE: public/js/core/router.js
PURPOSE: The 22-item main menu (single source of truth) + nav builder + mobile drawer controller.
         Drawer: opens/closes, closes after choosing a page, Esc closes, locks page scroll,
         keeps keyboard focus sane, and hides the closed drawer from screen readers/keyboard.
STATUS: written (Task 5)
*/
import { el } from './ui.js';

export const MENU = [
  { key: 'dashboard',  label: 'Dashboard',        href: 'dashboard.html' },
  { key: 'pos',        label: 'POS / New Sale',   href: 'pos.html' },
  { key: 'sales',      label: 'Sales',            href: 'sales.html' },
  { key: 'online-orders', label: 'Online Orders', href: 'online-orders.html' },
  { key: 'products',   label: 'Products',         href: 'products.html' },
  { key: 'online-products', label: 'Online Products', href: 'online-products.html' },
  { key: 'landing-pages', label: 'Landing Pages', href: 'landing-pages.html' },
  { key: 'reviews', label: 'Customer Reviews', href: 'reviews.html' },
  { key: 'slides', label: 'Shop Slider', href: 'slides.html' },
  { key: 'videos', label: 'Shop Videos', href: 'videos.html' },
  { key: 'shop-settings', label: 'Shop Settings', href: 'shop-settings.html' },
  { key: 'categories', label: 'Categories',       href: 'categories.html' },
  { key: 'stock',      label: 'Stock Management', href: 'stock.html' },
  { key: 'purchases',  label: 'Purchases',        href: 'purchases.html' },
  { key: 'customers',  label: 'Customers',        href: 'customers.html' },
  { key: 'suppliers',  label: 'Suppliers',        href: 'suppliers.html' },
  { key: 'dues',       label: 'Due Management',   href: 'dues.html' },
  { key: 'returns',    label: 'Returns',          href: 'returns.html' },
  { key: 'expenses',   label: 'Expenses',         href: 'expenses.html' },
  { key: 'reports',    label: 'Reports',          href: 'reports.html' },
  { key: 'backup',     label: 'Backup & Restore', href: 'backup.html' },
  { key: 'settings',   label: 'Settings',         href: 'settings.html' },
];

export function buildNav(activeKey) {
  return el('nav', { class: 'nav', 'aria-label': 'Main menu' },
    MENU.map(m => el('a', { href: './' + m.href, 'aria-current': m.key === activeKey ? 'page' : false }, m.label)));
}

export function createDrawer({ sidebar, backdrop, menuBtn }) {
  const mq = window.matchMedia('(min-width: 900px)');
  let isOpen = false;

  function apply() {
    sidebar.classList.toggle('open', isOpen);
    backdrop.classList.toggle('open', isOpen);
    document.body.classList.toggle('nav-open', isOpen);
    menuBtn.setAttribute('aria-expanded', String(isOpen));
    sidebar.inert = !mq.matches && !isOpen;   // closed drawer on a phone is not reachable
  }
  function open() { isOpen = true; apply(); const first = sidebar.querySelector('a'); if (first) first.focus(); }
  function close(returnFocus = true) {
    const was = isOpen; isOpen = false; apply();
    if (was && returnFocus && !mq.matches) menuBtn.focus();
  }

  menuBtn.addEventListener('click', () => (isOpen ? close() : open()));
  backdrop.addEventListener('click', () => close());
  sidebar.addEventListener('click', e => { if (e.target.closest('a')) close(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen) close(); });
  mq.addEventListener('change', () => { isOpen = false; apply(); });
  apply();
  return { open, close };
}
