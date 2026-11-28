/*
FILE: public/js/core/label.js
PURPOSE: Barcode LABEL content for the label printer (TSPL, 203 dpi = 8 dots/mm). Pure functions, unit-tested.
         Ported from the owner's working "JR Barcode Generator" app (38 x 25 mm, GAP 2 mm, built-in font "0",
         the printer draws the Code 128 barcode itself). Layout numbers are kept identical on purpose; the tests
         compare this output byte-for-byte with the old app's function.
STATUS: written (Task 11)
*/
export const DOTS_PER_MM = 8;
const CHAR_W = 12;            // dots per character of font "0" (used only for centring)
const TEXT_SHIFT = 24;        // empirical left shift from the old app (printer's printable-area offset)
const BARCODE_SHIFT = 32;
export const MAX_BARCODE_CHARS = 24;

/** The label printer font is ASCII only: anything else prints as "?" */
export function cleanText(value, max = 35) {
  return String(value ?? '').replace(/[^\x20-\x7E]/g, '?').replace(/["\\]/g, '').trim().slice(0, max);
}
export const hasUnprintable = value => /[^\x20-\x7E]/.test(String(value ?? ''));

/** 850 -> "Price: 850" ; 1250.5 -> "Price: 1250.50"  (no taka sign: the printer font cannot print it) */
export function priceLabel(price) {
  const n = Number(price);
  if (!Number.isFinite(n)) return 'Price: 0';
  return 'Price: ' + (Number.isInteger(n) ? String(n) : n.toFixed(2));
}

/** Estimated Code 128 width in modules (start + symbols + check + stop) */
export function barcodeModules(barcode) {
  const numeric = /^\d+$/.test(barcode);
  return numeric && barcode.length >= 2
    ? 11 + Math.floor(barcode.length / 2) * 11 + (barcode.length % 2 ? 11 : 0) + 11 + 13
    : 11 + barcode.length * 11 + 11 + 13;
}

/**
 * data: {shop, product, barcode, price}  (price = number/string, e.g. 850 or "Price: 850")
 * opts: {widthMm, heightMm, gapMm}  -> Uint8Array of TSPL commands for ONE label
 */
export function tsplLabel(data, { widthMm = 38, heightMm = 25, gapMm = 2 } = {}) {
  const W = Math.round(widthMm * DOTS_PER_MM), H = Math.round(heightMm * DOTS_PER_MM);
  const shop = cleanText(data.shop || 'JR FASHION', 35);
  const product = cleanText(data.product || 'Product', 35);
  const barcode = cleanText(data.barcode || '', MAX_BARCODE_CHARS);
  if (!barcode) throw new Error('Barcode is missing.');
  if (String(data.barcode).trim().length > MAX_BARCODE_CHARS) throw new Error('Barcode is longer than ' + MAX_BARCODE_CHARS + ' characters.');

  const rawPrice = String(data.price ?? '0').replace(/^\s*price\s*[:：-]?\s*/i, '').replace(/[৳$]/g, '').trim();
  const priceText = `Price: ${cleanText(rawPrice || '0', 16)}`;

  const centerTextX = (value, charWidth = CHAR_W) => Math.max(4, Math.floor((W - value.length * charWidth) / 2) - TEXT_SHIFT);
  const modules = barcodeModules(barcode);
  const maxBar = W - 16;
  if (modules > maxBar) throw new Error('This barcode is too long for the label width.');
  const moduleDots = Math.max(1, Math.min(3, Math.floor(maxBar / modules)));
  const barcodeWidth = Math.min(maxBar, modules * moduleDots);
  const barcodeX = Math.max(8, Math.floor((W - barcodeWidth) / 2) - BARCODE_SHIFT);
  const y = Math.max(0, Math.floor((H - 200) / 2)); // 25 mm tall labels use the original positions

  const tspl = [
    `SIZE ${widthMm} mm,${heightMm} mm`,
    `GAP ${gapMm} mm,0 mm`,
    'DIRECTION 1',
    'REFERENCE 0,0',
    'CLS',
    `TEXT ${centerTextX(shop)},${12 + y},"0",0,1,1,"${shop}"`,
    `TEXT ${centerTextX(product)},${46 + y},"0",0,1,1,"${product}"`,
    `BARCODE ${barcodeX},${76 + y},"128",45,0,0,${moduleDots},${moduleDots},"${barcode}"`,
    `TEXT ${centerTextX(barcode)},${129 + y},"0",0,1,1,"${barcode}"`,
    `TEXT ${centerTextX(priceText)},${163 + y},"0",0,1,1,"${priceText}"`,
    'PRINT 1,1',
  ].join('\r\n') + '\r\n';
  return new TextEncoder().encode(tspl);
}

/** Things the owner should know before printing on the label printer */
export function labelWarnings(data) {
  const w = [];
  if (hasUnprintable(data.product) || hasUnprintable(data.shop)) w.push('Bangla or special letters cannot be printed by the label printer. They print as "?". Use English names on labels.');
  if (String(data.product ?? '').length > 26) w.push('This product name is long and may be cut at the label edge.');
  return w;
}
