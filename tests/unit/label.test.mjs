// Run: node tests/unit/label.test.mjs   (no dependencies)
// Compares the new TSPL generator with the OWNER'S OLD APP function (if the old source is available).
import { readFileSync, existsSync } from 'node:fs';
import * as L from '../../public/js/core/label.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };
const dec = b => new TextDecoder().decode(b);
const ex = { shop: 'Jr fashion', product: 'Rockies Pant', barcode: 'AsL', price: 850 };

const out = dec(L.tsplLabel(ex));
t('starts with SIZE 38 mm,25 mm', out.startsWith('SIZE 38 mm,25 mm\r\nGAP 2 mm,0 mm\r\nDIRECTION 1\r\nREFERENCE 0,0\r\nCLS\r\n'));
t('ends with PRINT 1,1', out.endsWith('PRINT 1,1\r\n'));
t('has shop, product, barcode, price lines', out.includes('"Jr fashion"') && out.includes('"Rockies Pant"') && out.includes('"128"') && out.includes('"Price: 850"'));
t('barcode text printed once under the bars', out.split('"AsL"').length - 1 === 2); // BARCODE content + TEXT below
t('price sign and prefix stripped', dec(L.tsplLabel({ ...ex, price: 'Price: ৳ 850' })).includes('"Price: 850"'));
t('Bangla name becomes ?', dec(L.tsplLabel({ ...ex, product: 'প্যান্ট' })).includes('"???????"') || dec(L.tsplLabel({ ...ex, product: 'প্যান্ট' })).includes('"?'));
t('quotes removed from text (cannot break the command)', !dec(L.tsplLabel({ ...ex, product: 'a"b\\c' })).includes('a"b'));
t('missing barcode rejected', (() => { try { L.tsplLabel({ ...ex, barcode: ' ' }); return false; } catch { return true; } })());
t('barcode longer than 24 rejected', (() => { try { L.tsplLabel({ ...ex, barcode: 'x'.repeat(25) }); return false; } catch { return true; } })());
t('too wide for a small label rejected', (() => { try { L.tsplLabel({ ...ex, barcode: 'x'.repeat(22) }, { widthMm: 30 }); return false; } catch { return true; } })());
t('50x30 label uses SIZE 50 mm,30 mm and shifts down by 20 dots', (() => { const o = dec(L.tsplLabel(ex, { widthMm: 50, heightMm: 30 })); return o.startsWith('SIZE 50 mm,30 mm') && /TEXT \d+,32,"0"/.test(o) && /BARCODE \d+,96,/.test(o); })());
t('module dots chosen so the bars fit', /BARCODE \d+,76,"128",45,0,0,2,2,"1085-sLL"/.test(dec(L.tsplLabel({ ...ex, barcode: '1085-sLL' }))));
t('numeric barcode estimate uses Code C packing', L.barcodeModules('123456') === 11 + 3 * 11 + 11 + 13);
t('price label whole', L.priceLabel(850) === 'Price: 850');
t('price label decimals', L.priceLabel('1250.5') === 'Price: 1250.50');
t('price label garbage', L.priceLabel('x') === 'Price: 0');
t('warning for Bangla', L.labelWarnings({ product: 'প্যান্ট', shop: 'A' }).length === 1);
t('warning for long name', L.labelWarnings({ product: 'x'.repeat(30), shop: 'A' }).length === 1);
t('no warnings for a normal label', L.labelWarnings(ex).length === 0);

// ---- byte-for-byte parity with the old app ----
const OLD = '../JR_BARCODE_GENERATOR-main/Js/barcode-print.js';
const paths = ['/home/claude/bc/JR_BARCODE_GENERATOR-main/Js/barcode-print.js', 'legacy-reference/JR_BARCODE_GENERATOR-main/Js/barcode-print.js'];
const src = paths.find(existsSync);
if (!src) console.log('SKIP parity test (old app source not found; put it in legacy-reference/)');
else {
  const text = readFileSync(src, 'utf8');
  const a = text.indexOf('function tsplLabelBytes(data) {'), b = text.indexOf('async function nativePrint');
  const oldFn = new Function('return (' + text.slice(a, b).trim().replace(/\}\s*$/, '}') + ')')();
  const cases = [
    { shop: 'Jr fashion', product: 'Rockies Pant', barcode: 'AsL', price: '850' },
    { shop: 'SHAFIQ', product: 'Cotton Shirt', barcode: '1085-sLL', price: '1250' },
    { shop: 'JR FASHION', product: 'Panjabi', barcode: '1006-sLL', price: '2,400' },
    { shop: 'A', product: 'B', barcode: '123456', price: 'Price: ৳ 99' },
    { shop: 'A', product: 'B', barcode: '12345', price: '1' },
    { shop: 'x'.repeat(40), product: 'y'.repeat(40), barcode: 'ABCDEFGHIJKLMNOPQRS', price: '10' },
    { shop: 'Shop', product: 'Item', barcode: 'abc 123', price: '' },
  ];
  cases.forEach((c, i) => {
    const o = dec(oldFn(c)), n = dec(L.tsplLabel({ shop: c.shop, product: c.product, barcode: c.barcode, price: c.price }));
    t(`parity with old app, case ${i + 1} (${c.barcode})`, o === n);
  });
}
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
