/*
FILE: public/js/core/print.js
PURPOSE: Barcode LABEL printing UI. One dialog for everywhere (Products list, after saving a product):
         preview -> copies -> Print.
         * Android app + chosen printer: sends TSPL straight to the label printer over Bluetooth (core/label.js + native-printer.js).
         * Normal browser: opens the print dialog with the exact label page size (works with any printer that has a driver).
         (Invoice printing will be added here in the sales phase.)
STATUS: written (Task 11)
*/
import { el, toast, openModal } from './ui.js';
import { barcodeSvg } from './barcode.js';
import { tsplLabel, priceLabel, cleanText, labelWarnings } from './label.js';
import * as NP from './native-printer.js';
import { printPage } from './page-print.js';

export const labelSize = shop => ({ widthMm: Number(shop && shop.label_width_mm) || 38, heightMm: Number(shop && shop.label_height_mm) || 25 });

/** The label as HTML. Same element is used for the preview and the browser print. asPrinter = show what the TSPL printer will really print. */
export function buildLabel({ shop, name, barcode, price }, { widthMm = 38, heightMm = 25, asPrinter = false } = {}) {
  const t = v => (asPrinter ? cleanText(v) : String(v ?? ''));
  const svg = barcodeSvg(barcode, { height: 20, quiet: 6, stretch: true });
  if (svg) svg.style.height = 'calc(var(--mm) * 6)';
  return el('div', { class: 'lbl', style: `--w:${widthMm};--h:${heightMm}` },
    el('div', { class: 'lbl-shop' }, t(shop)), el('div', { class: 'lbl-name' }, t(name)),
    svg || el('div', { class: 'error' }, 'No barcode'), el('div', { class: 'lbl-code' }, barcode), el('div', { class: 'lbl-price' }, price));
}

export function printLabelsBrowser(data, copies, size) {
  document.querySelectorAll('.print-root').forEach(n => n.remove());
  const root = el('div', { class: 'print-root labels' });
  for (let i = 0; i < copies; i++) root.append(buildLabel(data, size));
  const pageStyle = el('style', { id: 'lbl-page' }, `@page { size: ${size.widthMm}mm ${size.heightMm}mm; margin: 0; }`);
  document.head.append(pageStyle); document.body.append(root); document.body.classList.add('print-label');
  const cleanup = () => { document.body.classList.remove('print-label'); root.remove(); pageStyle.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  printPage('Barcode labels');
}

/** product: {name, barcode, sellingPrice}   shop: {label_shop_name, label_width_mm, label_height_mm} */
export function openLabelDialog({ name, barcode, sellingPrice, shop = {} }) {
  const size = labelSize(shop);
  const native = NP.isNative();
  const printer = native ? NP.getSavedPrinter() : null;
  const shopName = shop.label_shop_name || 'SHAFIQ';
  const data = { shop: shopName, product: name, barcode, price: sellingPrice };
  const shown = { shop: shopName, name, barcode, price: priceLabel(sellingPrice) };

  const copies = el('input', { class: 'input', type: 'number', min: 1, max: 100, value: 1, inputmode: 'numeric', style: 'max-width:120px' });
  const err = el('div', { class: 'error' }); const progress = el('div', { class: 'muted' });
  const mode = native
    ? (printer ? `Prints straight to ${printer.name} over Bluetooth.` : 'No label printer chosen yet. Go to Settings → Label printer and choose one.')
    : `Opens the print dialog. Choose paper size ${size.widthMm} × ${size.heightMm} mm and margins "None". For direct Bluetooth printing use the Android app.`;
  const warns = native ? labelWarnings(data) : [];

  const m = openModal({ title: 'Print barcode label', content: [
    el('div', { class: 'label-stage' }, buildLabel(shown, { ...size, asPrinter: native })),
    ...warns.map(w => el('p', { class: 'error', style: 'margin:var(--s2) 0 0' }, w)),
    el('p', { class: 'muted', style: 'margin-top:var(--s3)' }, mode),
    el('div', { class: 'field' }, el('label', { class: 'label' }, 'Number of labels'), copies), err, progress] });

  const btn = el('button', { class: 'btn btn-primary', type: 'button' }, 'Print');
  btn.addEventListener('click', async () => {
    err.textContent = ''; progress.textContent = '';
    const n = Math.floor(Number(copies.value));
    if (!(n >= 1 && n <= 100)) { err.textContent = 'Enter a number from 1 to 100.'; return; }
    btn.disabled = true;
    try {
      if (native) {
        if (!printer) { err.textContent = 'Choose your printer first: Settings → Label printer.'; return; }
        await NP.printCopies(printer.address, tsplLabel(data, size), n, (i, total) => { progress.textContent = `Printed ${i} of ${total}`; });
        toast(`Printed ${n} label${n === 1 ? '' : 's'}`, 'ok'); m.close();
      } else { m.close(); printLabelsBrowser(shown, n, size); }
    } catch (e) { err.textContent = e.message || 'Printing failed.'; }
    finally { btn.disabled = false; }
  });
  m.footer.append(el('button', { class: 'btn', type: 'button', onclick: m.close }, 'Close'), btn);
}
