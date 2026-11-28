/*
FILE: public/js/core/export.js
PURPOSE: Shared "Export PDF" for any list/report: builds a clean print view of the rows currently shown
         (respects search/filters) and opens the print dialog -> choose "Save as PDF".
         Browser print-to-PDF is used because it renders Bangla text correctly.
STATUS: written (Task 8)
*/
import { formatDateTime } from './format.js';
import { printPage } from './page-print.js';

/** File name suggestion (browsers use the page title as the PDF name). */
export function safeFilename(title, dateText) {
  const base = String(title || 'export').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, '-').replace(/^-+|-+$/g, '') || 'export';
  return dateText ? `${base}-${dateText}` : base;
}

/** columns: [{key,label,num?,format?(value,row)}], rows: objects -> array of arrays of display strings */
export function toMatrix(columns, rows) {
  return rows.map(r => columns.map(c => {
    const v = c.format ? c.format(r[c.key], r) : r[c.key];
    return v === null || v === undefined ? '' : String(v);
  }));
}

export function exportListPdf({ title, subtitle = '', columns, rows, shopName = '', now = new Date() }) {
  document.querySelectorAll('.print-root').forEach(n => n.remove());
  const root = document.createElement('div');
  root.className = 'print-root';
  const add = (tag, text, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; root.append(e); return e; };
  if (shopName) add('h1', shopName);
  add('h2', title);
  add('p', [subtitle, 'Generated: ' + formatDateTime(now.toISOString()), rows.length + ' row' + (rows.length === 1 ? '' : 's')].filter(Boolean).join('  ·  '), 'meta');

  const table = document.createElement('table');
  const thead = table.createTHead().insertRow();
  for (const c of columns) { const th = document.createElement('th'); th.textContent = c.label; if (c.num) th.className = 'num'; thead.append(th); }
  const body = table.createTBody();
  toMatrix(columns, rows).forEach(cells => {
    const tr = body.insertRow();
    cells.forEach((v, i) => { const td = tr.insertCell(); td.textContent = v; if (columns[i].num) td.className = 'num'; });
  });
  root.append(table);
  add('p', 'JR FASHION POS', 'foot');
  document.body.append(root);

  const oldTitle = document.title;
  document.title = safeFilename(title, now.toISOString().slice(0, 10));
  document.body.classList.add('print-list');
  const cleanup = () => { document.body.classList.remove('print-list'); root.remove(); document.title = oldTitle; window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  printPage(document.title);
}
