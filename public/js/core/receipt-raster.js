/*
FILE: public/js/core/receipt-raster.js
PURPOSE: Print an invoice / return slip / purchase voucher DIRECTLY on a Bluetooth receipt printer (58 mm / 80 mm, ESC/POS)
         from the Android app, without the Android print screen ("Save as PDF").
         The document is drawn as a picture (canvas) and sent as an ESC/POS raster image, so Bangla text, ৳ and any
         font print correctly. Pure helpers (rows, raster bytes) are unit-tested.
STATUS: written (Task 25)
*/
import { formatBDT, formatDateTime } from './format.js';

export const DOTS = { '58': 384, '80': 576 };

/* ---------- 1. document -> simple rows ---------- */
export function invoiceRows(v) {
  const R = [];
  const c = (t, o = {}) => t && R.push({ k: 'c', t: String(t), ...o });
  const lr = (l, r, o = {}) => R.push({ k: 'lr', l: String(l), r: String(r), ...o });
  const tx = (t, o = {}) => t && R.push({ k: 't', t: String(t), ...o });
  c(v.shopName, { big: true }); c(v.address); v.phone && c('Phone: ' + v.phone);
  R.push({ k: 'title', t: (v.title || 'INVOICE') + (v.voided ? ' — CANCELLED' : '') });
  lr(v.numberLabel || 'Invoice', v.invoiceNo ?? ''); lr('Date', formatDateTime(v.when)); lr(v.partyLabel || 'Customer', v.customerName || '');
  v.customerMobile && lr('Mobile', v.customerMobile);
  R.push({ k: 'rule' });
  (v.lines || []).forEach(l => {
    tx(l.name, { bold: true }); lr(`${l.qty} × ${formatBDT(l.unit)}`, formatBDT(l.total));
    l.discount > 0 && lr('Discount', '− ' + formatBDT(l.discount));
  });
  R.push({ k: 'rule' });
  lr('Subtotal', formatBDT(v.subtotal)); v.discount > 0 && lr('Discount', '− ' + formatBDT(v.discount));
  lr('Total', formatBDT(v.total), { bold: true });
  (v.payments || []).forEach(p => lr('Paid · ' + p.label + (p.reference ? ' (' + p.reference + ')' : ''), formatBDT(p.amount)));
  v.change > 0 && lr('Change given', formatBDT(v.change));
  lr('Due', formatBDT(v.due), v.due > 0 ? { bold: true } : {});
  v.voided && tx('This sale was cancelled' + (v.voidReason ? ': ' + v.voidReason : '.'));
  v.note && tx('Note: ' + v.note); v.policy && tx(v.policy);
  v.footer && (R.push({ k: 'rule' }), c(v.footer));
  return R;
}

export function returnRows(v) {
  const R = [];
  const c = (t, o = {}) => t && R.push({ k: 'c', t: String(t), ...o });
  const lr = (l, r, o = {}) => R.push({ k: 'lr', l: String(l), r: String(r), ...o });
  const tx = (t, o = {}) => t && R.push({ k: 't', t: String(t), ...o });
  c(v.shopName, { big: true }); c(v.address); v.phone && c('Phone: ' + v.phone);
  R.push({ k: 'title', t: (v.title || 'RETURN RECEIPT') + (v.voided ? ' — CANCELLED' : '') });
  lr('Return', v.returnNo || '—'); lr('Invoice', v.invoiceNo || '—'); lr('Date', formatDateTime(v.when)); lr('Customer', v.customerName || '');
  R.push({ k: 'rule' });
  (v.lines || []).forEach(l => { tx(l.name + (l.damaged ? ' (damaged)' : ''), { bold: true }); lr(`${l.qty} × ${formatBDT(l.unit)}`, formatBDT(l.value)); });
  R.push({ k: 'rule' });
  lr('Return value', formatBDT(v.total), { bold: true });
  v.dueAdjustment > 0 && lr('Taken off your due', formatBDT(v.dueAdjustment));
  v.refund > 0 && lr('Refunded' + (v.refundMethod ? ' (' + v.refundMethod + ')' : ''), formatBDT(v.refund), { bold: true });
  v.reason && tx('Reason: ' + v.reason); v.note && tx(v.note);
  v.voided && tx('This return was cancelled' + (v.voidReason ? ': ' + v.voidReason : '.'));
  return R;
}

/* ---------- 2. rows -> canvas ---------- */
const FONT = '"Noto Sans Bengali","Noto Sans","Segoe UI",Arial,sans-serif';
const font = (size, bold) => `${bold ? 'bold ' : ''}${size}px ${FONT}`;

function wrap(ctx, text, max) {
  const out = []; let line = '';
  const push = () => { if (line) out.push(line); line = ''; };
  for (const word of String(text).split(/\s+/)) {
    if (!word) continue;
    const t = line ? line + ' ' + word : word;
    if (ctx.measureText(t).width <= max) { line = t; continue; }
    push();
    if (ctx.measureText(word).width <= max) { line = word; continue; }
    for (const ch of word) { if (ctx.measureText(line + ch).width > max) push(); line += ch; }   // very long word: break by letter
  }
  push(); return out.length ? out : [''];
}

export const RECEIPT_TAIL_DOTS = 24;   // blank paper under the last line (24 dots = 3 mm). Raise it if the last line is cut when tearing.
export function renderRows(rows, width, doc = globalThis.document) {
  const PAD = 6, SIZE = width > 400 ? 26 : 23, GAP = 10;
  const probe = doc.createElement('canvas').getContext('2d');
  const ops = []; let y = 6; const inner = width - PAD * 2;
  const text = (t, x, size, bold, align) => { ops.push({ t, x, y: y + size, size, bold, align }); };
  for (const r of rows) {
    if (r.k === 'rule') { ops.push({ rule: true, y: y + 6 }); y += 14; continue; }
    if (r.k === 'title') {
      ops.push({ rule: true, y: y + 4 }); y += 10; probe.font = font(SIZE + 2, true);
      for (const ln of wrap(probe, r.t, inner)) { text(ln, width / 2, SIZE + 2, true, 'center'); y += (SIZE + 2) * 1.3; }
      ops.push({ rule: true, y: y + 2 }); y += 10; continue;
    }
    const size = r.big ? SIZE + 6 : SIZE; probe.font = font(size, r.bold || r.big);
    if (r.k === 'c') { for (const ln of wrap(probe, r.t, inner)) { text(ln, width / 2, size, r.big, 'center'); y += size * 1.3; } y += 2; }
    else if (r.k === 't') { for (const ln of wrap(probe, r.t, inner)) { text(ln, PAD, size, r.bold, 'left'); y += size * 1.3; } }
    else if (r.k === 'lr') {
      const rw = probe.measureText(r.r).width;
      const left = wrap(probe, r.l, Math.max(60, inner - rw - GAP));
      left.forEach((ln, i) => { text(ln, PAD, size, r.bold, 'left'); if (i === left.length - 1) text(r.r, width - PAD, size, r.bold, 'right'); y += size * 1.3; });
    }
  }
  /* Bottom blank space = RECEIPT_TAIL_DOTS only (8 dots = 1 mm). Height is rounded UP to a whole millimetre so the TSPL SIZE
     command below says exactly how much paper this receipt needs: no more, no less. */
  const height = Math.ceil((y + RECEIPT_TAIL_DOTS) / 8) * 8;
  const canvas = doc.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  for (const o of ops) {
    if (o.rule) { ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(PAD, o.y); ctx.lineTo(width - PAD, o.y); ctx.stroke(); continue; }
    ctx.font = font(o.size, o.bold); ctx.textAlign = o.align; ctx.textBaseline = 'alphabetic'; ctx.fillText(o.t, o.x, o.y);
  }
  return canvas;
}

/* ---------- 3. pixels -> ESC/POS raster chunks ---------- */
/** rgba: Uint8ClampedArray of a width x height image (white background). Returns Uint8Array chunks to send one after another. */
export function rasterChunks(rgba, width, height, band = 96) {
  if (width % 8) throw new Error('width must be a multiple of 8');
  const bpr = width / 8, chunks = [];
  for (let y0 = 0; y0 < height; y0 += band) {
    const rows = Math.min(band, height - y0);
    const out = new Uint8Array(8 + bpr * rows);
    out.set([0x1D, 0x76, 0x30, 0x00, bpr & 255, bpr >> 8, rows & 255, rows >> 8], 0);
    for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
      const i = ((y0 + y) * width + x) * 4;
      const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      if (rgba[i + 3] > 40 && lum < 150) out[8 + y * bpr + (x >> 3)] |= 0x80 >> (x & 7);
    }
    chunks.push(out);
  }
  const first = chunks[0], head = new Uint8Array(2 + first.length); head.set([0x1B, 0x40], 0); head.set(first, 2); chunks[0] = head;   // ESC @ (reset)
  chunks.push(new Uint8Array([0x1B, 0x64, 0x04]));                                                                                  // feed 4 lines
  return chunks;
}

export function receiptChunks(rows, format = '58') {
  const width = DOTS[format] || DOTS['58'];
  const canvas = renderRows(rows, width);
  const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  return rasterChunks(img.data, canvas.width, canvas.height);
}

/* ---------- 4. pixels -> TSPL BITMAP (for the MP 58T, which only understands TSPL) ---------- */
/* TSPL BITMAP: a set bit = WHITE, a cleared bit = BLACK (opposite of ESC/POS). If a test print comes out
   inverted (white text on black), change INVERT to false. TSPL_X_SHIFT moves the picture right if the left edge is cut. */
export const TSPL_INVERT = true;
export const TSPL_X_SHIFT = 0;
const TSPL_CHUNK = 1024;        // bytes per Bluetooth write: small pieces so the cheap printer buffer never overflows

/** rgba of a width x height image -> ONE TSPL job (SIZE, GAP, CLS, BITMAP, PRINT) split into small pieces to send in order. */
export function tsplBitmapChunks(rgba, width, height, { paperMm = 58, variant = 'a' } = {}) {
  if (width % 8) throw new Error('width must be a multiple of 8');
  const bpr = width / 8, enc = new TextEncoder();
  const data = new Uint8Array(bpr * height).fill(TSPL_INVERT ? 0xFF : 0x00);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    if (rgba[i + 3] > 40 && lum < 150) { if (TSPL_INVERT) data[y * bpr + (x >> 3)] &= ~(0x80 >> (x & 7)); else data[y * bpr + (x >> 3)] |= 0x80 >> (x & 7); }
  }
  const heightMm = Math.ceil(height / 8);   // exactly the picture height: no extra length, so the printer has nothing extra to feed/search for
  /* variant 'a' = original job.  'b' = minimal job, continuous paper written as "GAP 0,0" (no units, no extra SET lines).
     'c' = like 'b' but declares continuous paper with BLINE 0,0 instead of GAP. The printer feeds to the next label gap after PRINT;
     on a plain roll there is no gap, so it keeps feeding (~100 mm). b / c try to tell it the paper is continuous. */
  const body = `CLS\r\nBITMAP ${TSPL_X_SHIFT},0,${bpr},${height},0,`;
  const heads = {
    a: `SIZE ${paperMm} mm,${heightMm} mm\r\nGAP 0 mm,0 mm\r\nDIRECTION 0\r\nREFERENCE 0,0\r\nOFFSET 0 mm\r\nSET TEAR OFF\r\nSET PEEL OFF\r\nSET CUTTER OFF\r\n`,
    b: `SIZE ${paperMm} mm,${heightMm} mm\r\nGAP 0,0\r\nDIRECTION 0\r\n`,
    c: `SIZE ${paperMm} mm,${heightMm} mm\r\nBLINE 0,0\r\nDIRECTION 0\r\n`,
  };
  const head = enc.encode((heads[variant] || heads.a) + body);
  const tail = enc.encode('\r\nPRINT 1,1\r\n');
  const all = new Uint8Array(head.length + data.length + tail.length);
  all.set(head, 0); all.set(data, head.length); all.set(tail, head.length + data.length);
  const chunks = [];
  for (let o = 0; o < all.length; o += TSPL_CHUNK) chunks.push(all.subarray(o, Math.min(all.length, o + TSPL_CHUNK)));
  return chunks;
}

export function tsplReceiptChunks(rows, format = '58', variant = 'a') {
  const width = DOTS[format] || DOTS['58'];
  const canvas = renderRows(rows, width);
  const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  return tsplBitmapChunks(img.data, canvas.width, canvas.height, { paperMm: format === '80' ? 80 : 58, variant });
}
