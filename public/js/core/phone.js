/*
FILE: public/js/core/phone.js
PURPOSE: Bangladesh mobile numbers: validate, store as 01XXXXXXXXX, and make the international form for WhatsApp links.
STATUS: written (Task 14)
*/
/** "+8801712345678", "8801712345678", "01712-345 678" -> "01712345678"; anything else -> null */
export function normalizeBdMobile(input) {
  let s = String(input ?? '').replace(/[\s\-().]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('880')) s = s.slice(2);
  else if (/^1[3-9]\d{8}$/.test(s)) s = '0' + s;
  return /^01[3-9]\d{8}$/.test(s) ? s : null;
}
export const isValidBdMobile = input => normalizeBdMobile(input) !== null;
/** For https://wa.me/<number> : 01712345678 -> 8801712345678 */
export const whatsappNumber = input => { const n = normalizeBdMobile(input); return n ? '88' + n : null; };
