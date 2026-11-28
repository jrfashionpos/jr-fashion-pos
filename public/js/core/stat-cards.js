/*
FILE: public/js/core/stat-cards.js
PURPOSE: Summary cards at the top of Products, Stock, Purchases, Suppliers and Customers (above the search box).
         const cards = statCards('customers');  page.append(cards, ...);   cards.refresh() reloads the numbers.
         Cards always show the whole shop (not the current search/filter).
STATUS: written (v0.21.0)
*/
import { rpc } from './supabase-client.js';
import { el } from './ui.js';
import { CARD_SETS, buildCards } from './stat-cards-logic.js';

export function statCards(pageKey) {
  const box = el('div', { class: 'stats-grid', 'aria-label': 'Summary' });
  const draw = stats => {
    box.replaceChildren(...buildCards(pageKey, stats).map(c =>
      el('div', { class: 'stat' }, el('div', { class: 'stat-label' }, c.label), el('div', { class: 'stat-value ' + c.tone }, c.text))));
  };
  box.refresh = async () => {
    const r = await rpc('list_page_stats', { p_page: pageKey });
    draw(r.ok ? r.data : null); // numbers missing -> "—" (Setup SQL 1.16.0 not run yet, or offline)
  };
  draw(null);
  box.refresh();
  return box;
}
export { CARD_SETS };
