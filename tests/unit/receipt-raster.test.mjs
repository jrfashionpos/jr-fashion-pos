// Run: node tests/unit/receipt-raster.test.mjs   (no dependencies)
import { invoiceRows, returnRows, rasterChunks, tsplBitmapChunks, DOTS } from '../../public/js/core/receipt-raster.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };

const v = { shopName: 'SHOP', address: 'Dhaka', phone: '017', invoiceNo: 'INV-1', when: '2026-11-26T10:00:00Z', customerName: 'Walk-in', customerMobile: '', voided: false,
  lines: [{ name: 'Shirt', qty: 2, unit: 500, discount: 50, total: 950 }], subtotal: 1000, discount: 50, total: 950, paid: 900, due: 50, change: 0, payments: [{ label: 'Cash', amount: 900, reference: '' }], footer: 'Thanks' };
const rows = invoiceRows(v);
t('invoice rows start with the shop name', rows[0].k === 'c' && rows[0].t === 'SHOP');
t('invoice rows contain the item and the total', rows.some(r => r.t === 'Shirt') && rows.some(r => r.k === 'lr' && r.l === 'Total'));
t('no cost / profit words in the rows', !JSON.stringify(rows).match(/cost|profit/i));
t('return rows build', returnRows({ shopName: 'S', lines: [{ name: 'A', qty: 1, unit: 10, value: 10 }], total: 10 }).some(r => r.l === 'Return value'));

// raster: 16 wide x 2 tall; first pixel of row 0 black, last pixel of row 1 black
const w = 16, h = 2, px = new Uint8ClampedArray(w * h * 4).fill(255);
px.set([0, 0, 0, 255], 0); px.set([0, 0, 0, 255], ((1 * w) + 15) * 4);
const ch = rasterChunks(px, w, h);
t('first chunk starts with ESC @', ch[0][0] === 0x1B && ch[0][1] === 0x40);
t('GS v 0 header', ch[0][2] === 0x1D && ch[0][3] === 0x76 && ch[0][4] === 0x30 && ch[0][5] === 0);
t('width bytes = 2, rows = 2', ch[0][6] === 2 && ch[0][7] === 0 && ch[0][8] === 2 && ch[0][9] === 0);
t('first pixel is bit 7 of byte 0', ch[0][10] === 0x80 && ch[0][11] === 0);
t('last pixel of row 2 is bit 0 of last byte', ch[0][13] === 0x01);
t('ends with a paper feed', ch[ch.length - 1][0] === 0x1B && ch[ch.length - 1][1] === 0x64);
const big = rasterChunks(new Uint8ClampedArray(384 * 250 * 4).fill(255), 384, 250);
t('250 rows -> 3 bands + feed', big.length === 4);
t('58mm = 384 dots, 80mm = 576', DOTS['58'] === 384 && DOTS['80'] === 576);

// TSPL bitmap: 16 x 2, first pixel black
const tc = tsplBitmapChunks(px, w, h), all = Buffer.concat(tc.map(c => Buffer.from(c))), txt = all.toString('latin1');
t('TSPL job has SIZE/GAP/CLS/BITMAP/PRINT', /^SIZE 58 mm,\d+ mm\r\nGAP 0 mm,0 mm/.test(txt) && txt.includes('CLS\r\nBITMAP 0,0,2,2,0,') && txt.endsWith('PRINT 1,1\r\n'));
const at = txt.indexOf('BITMAP 0,0,2,2,0,') + 'BITMAP 0,0,2,2,0,'.length;
t('TSPL first pixel is a cleared bit (black), rest white', all[at] === 0x7F && all[at + 1] === 0xFF);
t('TSPL last pixel of row 2 is black', all[at + 3] === 0xFE);
const bigT = tsplBitmapChunks(new Uint8ClampedArray(384 * 400 * 4).fill(255), 384, 400);
t('big TSPL job is split into pieces <= 1024 bytes', bigT.length > 1 && bigT.every(c => c.length <= 1024));
const hm = Number(/^SIZE 58 mm,(\d+) mm/.exec(txt)[1]);
t('TSPL paper length = picture height (whole mm), no extra', hm === Math.ceil(h / 8));
t('TSPL clears any stored extra feed (OFFSET 0)', txt.includes('OFFSET 0 mm\r\n'));
const tb = Buffer.concat(tsplBitmapChunks(px, w, h, { variant: 'b' }).map(c => Buffer.from(c))).toString('latin1'), tcv = Buffer.concat(tsplBitmapChunks(px, w, h, { variant: 'c' }).map(c => Buffer.from(c))).toString('latin1');
t('variant b = GAP 0,0 and still a full job', tb.includes('GAP 0,0\r\n') && tb.includes('BITMAP 0,0,2,2,0,') && tb.endsWith('PRINT 1,1\r\n'));
t('variant c = BLINE 0,0 and still a full job', tcv.includes('BLINE 0,0\r\n') && tcv.includes('BITMAP 0,0,2,2,0,') && tcv.endsWith('PRINT 1,1\r\n'));
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
