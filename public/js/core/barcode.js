/*
FILE: public/js/core/barcode.js
PURPOSE: Real Code 128 (subset B, ASCII 32-126) barcode encoder + SVG renderer. Scanner-readable.
         Used for the live preview now and for printed labels later. Pure encoder is unit-tested
         (pattern table checks, checksum, full decode round-trip).
STATUS: written (Task 9)
*/
// Bar/space widths (6 elements, 11 modules) for symbol values 0..105 (103=Start A, 104=Start B, 105=Start C)
export const PATTERNS = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
'221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112',
'312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321',
'112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121',
'211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411',
'431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211',
'241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112',
'421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131',
'311141','411131','211412','211214','211232'];
export const STOP = '2331112'; // 13 modules
export const START_B = 104;

export function widthsToBits(widths) {
  let bit = 1, out = '';
  for (const w of widths) { out += String(bit).repeat(Number(w)); bit ^= 1; }
  return out;
}

export function checksum(values) {
  let sum = values[0];
  for (let i = 1; i < values.length; i++) sum += values[i] * i;
  return sum % 103;
}

/** Returns { ok, bits, values, checksum, modules } or { ok:false, error } */
export function encode128B(text) {
  const s = String(text ?? '');
  if (!s.length) return { ok: false, error: 'Nothing to encode.' };
  if (s.length > 40) return { ok: false, error: 'Barcode text is too long (max 40).' };
  const values = [START_B];
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) return { ok: false, error: 'Barcode can use English letters, numbers and common symbols only.' };
    values.push(c - 32);
  }
  const check = checksum(values);
  values.push(check);
  const bits = values.map(v => widthsToBits(PATTERNS[v])).join('') + widthsToBits(STOP);
  return { ok: true, bits, values, checksum: check, modules: bits.length };
}

/** SVG element (white background, black bars, quiet zones). Scale it with CSS width; keep height auto. */
export function barcodeSvg(text, { height = 60, quiet = 10, stretch = false } = {}) {
  const enc = encode128B(text);
  if (!enc.ok) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const total = enc.bits.length + quiet * 2;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${total} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Barcode ' + text);
  svg.setAttribute('shape-rendering', 'crispEdges');
  if (stretch) svg.setAttribute('preserveAspectRatio', 'none'); // only the bar HEIGHT is stretched; widths stay exact
  svg.style.display = 'block'; svg.style.width = '100%'; svg.style.height = 'auto';
  const bg = document.createElementNS(NS, 'rect');
  bg.setAttribute('width', total); bg.setAttribute('height', height); bg.setAttribute('fill', '#fff');
  svg.append(bg);
  let i = 0;
  while (i < enc.bits.length) {
    if (enc.bits[i] === '1') {
      let j = i; while (j < enc.bits.length && enc.bits[j] === '1') j++;
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', quiet + i); r.setAttribute('y', 0); r.setAttribute('width', j - i); r.setAttribute('height', height); r.setAttribute('fill', '#000');
      svg.append(r); i = j;
    } else i++;
  }
  return svg;
}
