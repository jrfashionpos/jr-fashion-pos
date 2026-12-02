// Run: node tests/unit/router.test.mjs   (no dependencies)
import { readFileSync, existsSync } from 'node:fs';
import { MENU } from '../../public/js/core/router.js';
import { formatBDT, formatDateTime, formatDate, timeAgo } from '../../public/js/core/format.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };

const order = ['Dashboard','POS / New Sale','Sales','Online Orders','Products','Online Products','Landing Pages','Customer Reviews','Shop Slider','Shop Settings','Categories','Stock Management','Purchases','Customers','Suppliers','Due Management','Returns','Expenses','Reports','Backup & Restore','Settings'];
t('menu has the 21 items in order', JSON.stringify(MENU.map(m => m.label)) === JSON.stringify(order));
t('menu keys unique', new Set(MENU.map(m => m.key)).size === 21);
t('menu hrefs unique', new Set(MENU.map(m => m.href)).size === 21);
for (const m of MENU) {
  const p = `public/pages/${m.href}`;
  t(`page exists: ${m.href}`, existsSync(p));
  const html = existsSync(p) ? readFileSync(p, 'utf8') : '';
  const mod = html.match(/src="\.\.\/js\/modules\/([\w-]+\.js)"/);
  const code = mod ? readFileSync('public/js/modules/' + mod[1], 'utf8') : html;
  t(`page boots with its own key: ${m.key}`, code.includes(`boot('${m.key}')`));
  t(`page loads layout.css and the app shell: ${m.key}`, html.includes('layout.css') && (html.includes('core/app.js') || code.includes('core/app.js')));
}

t('BDT whole number, lakh grouping', formatBDT(1234567) === '৳ 12,34,567');
t('BDT decimals', formatBDT(1234.5) === '৳ 1,234.50');
t('BDT invalid', formatBDT('abc') === '৳ —');
t('Dhaka time (UTC+6)', formatDateTime('2026-11-21T12:46:15.588Z').includes('06:46'));
t('date only', formatDate('2026-11-21T12:46:15Z') === '21 Nov 2026');
t('invalid date', formatDateTime('nope') === '—');
const now = Date.parse('2026-11-22T12:00:00Z');
t('timeAgo just now', timeAgo('2026-11-22T11:59:40Z', now) === 'just now');
t('timeAgo minutes', timeAgo('2026-11-22T11:30:00Z', now) === '30 min ago');
t('timeAgo hours', timeAgo('2026-11-22T07:00:00Z', now) === '5 h ago');
t('timeAgo days', timeAgo('2026-11-20T12:00:00Z', now) === '2 days ago');
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
