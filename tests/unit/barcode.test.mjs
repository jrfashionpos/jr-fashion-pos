// Run: node tests/unit/barcode.test.mjs   (no dependencies)
import { PATTERNS, STOP, encode128B, checksum, widthsToBits } from '../../public/js/core/barcode.js';
let fail = 0; const t = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fail++; };

t('107 symbol patterns? (0..105 = 106 data/start symbols)', PATTERNS.length === 106);
t('every symbol is 6 elements totalling 11 modules', PATTERNS.every(p => p.length === 6 && [...p].reduce((a, d) => a + Number(d), 0) === 11));
t('all patterns unique', new Set(PATTERNS).size === 106);
t('every element width is 1..4', PATTERNS.every(p => [...p].every(d => d >= 1 && d <= 4)));
t('stop = 7 elements, 13 modules', STOP.length === 7 && [...STOP].reduce((a, d) => a + Number(d), 0) === 13);
t('known bits: value 0', widthsToBits(PATTERNS[0]) === '11011001100');
t('known bits: Start B', widthsToBits(PATTERNS[104]) === '11010010000');
t('known bits: Start A', widthsToBits(PATTERNS[103]) === '11010000100');
t('known bits: Start C', widthsToBits(PATTERNS[105]) === '11010011100');
t('known bits: stop', widthsToBits(STOP) === '1100011101011');
t('checksum matches the published PJJ123C example (=54)', checksum([103, 48, 42, 42, 17, 18, 19, 35]) === 54);

// Independent decoder: bits -> symbols -> text, verifying start, checksum and stop
const lookup = new Map(PATTERNS.map((p, v) => [widthsToBits(p), v]));
function decode(bits) {
  if (!bits.endsWith(widthsToBits(STOP))) return null;
  const body = bits.slice(0, -13);
  if (body.length % 11) return null;
  const vals = []; for (let i = 0; i < body.length; i += 11) { const v = lookup.get(body.slice(i, i + 11)); if (v === undefined) return null; vals.push(v); }
  if (vals[0] !== 104) return null;
  const chk = vals.pop(); if (checksum(vals) !== chk) return null;
  return vals.slice(1).map(v => String.fromCharCode(v + 32)).join('');
}
for (const s of ['1085-sLL', '1006-sLL', 'JRF-1001-786521', 'A', ' ~ ', 'Abc xyz 0123456789 -/.', '1084-RRr']) {
  const e = encode128B(s);
  t(`round trip: "${s}"`, e.ok && decode(e.bits) === s && e.bits.length === e.modules);
}
t('width formula: 11*(chars+2)+13', encode128B('1085-sLL').modules === 11 * (8 + 2) + 13);
t('rejects empty', !encode128B('').ok);
t('rejects Bangla/non-ASCII', !encode128B('১০৮৫').ok);
t('rejects tab/control', !encode128B('a\tb').ok);
t('rejects > 40 chars', !encode128B('x'.repeat(41)).ok);
t('different text -> different bars', encode128B('1085-sLL').bits !== encode128B('1085-sLl').bits);
console.log(fail ? `\n${fail} FAILED` : '\nAll passed'); process.exit(fail ? 1 : 0);
