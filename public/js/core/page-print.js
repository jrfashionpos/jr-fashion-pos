/*
FILE: public/js/core/page-print.js
PURPOSE: One place that opens the print dialog. In a browser: window.print(). In the Android app (WebView has no
         window.print): the PagePrint plugin opens Android's print screen, which also offers "Save as PDF".
STATUS: written (Task 16)
*/
import { isNative, getPlugin } from './native-plugin.js';
export async function printPage(title = 'JR FASHION POS') {
  if (isNative()) {
    try { await getPlugin('PagePrint').print({ title }); return; } catch { /* fall back */ }
  }
  window.print();
}
