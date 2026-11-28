/*
FILE: public/js/core/save-file.js
PURPOSE: Let the owner choose WHERE a file is saved.
  1) Desktop Chrome/Edge and Android Chrome: "Save as" window (folder + file name) via showSaveFilePicker.
  2) Phone/Android app (no save window): share sheet -> Save to Files / Drive / Downloads / WhatsApp...
  3) Anything else: normal browser download (browser setting "Ask where to save each file" applies).
USAGE: const target = await pickSaveTarget(name, 'application/json');   // call FIRST, directly from the click
       ...slow work...
       await target.save(blob);   // returns { method: 'picker'|'share'|'download'|'cancelled', name }
*/
const ext = n => (/\.[a-z0-9]+$/i.exec(n) || ['.json'])[0];

export async function pickSaveTarget(name, mime = 'application/json') {
  if (typeof window.showSaveFilePicker === 'function') {
    const t0 = Date.now();
    try {
      const handle = await window.showSaveFilePicker({ suggestedName: name,
        types: [{ description: 'Backup file', accept: { [mime]: [ext(name)] } }] });
      return { cancelled: false, usesPicker: true, save: async blob => {
        const w = await handle.createWritable(); await w.write(blob); await w.close();
        return { method: 'picker', name: handle.name || name };
      } };
    } catch (e) {
      // A real "Cancel" takes the person a moment. An instant AbortError means this WebView (e.g. a code editor's
      // preview) cannot show the save window -> do NOT treat it as cancel; use share / download instead.
      if (e && e.name === 'AbortError' && Date.now() - t0 > 1500) return { cancelled: true, save: async () => ({ method: 'cancelled', name }) };
      /* blocked (e.g. iframe) -> fall through */
    }
  }
  return { cancelled: false, usesPicker: false, save: blob => saveFallback(blob, name, mime) };
}

export async function saveFallback(blob, name, mime) {
  const file = new File([blob], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /android|iphone|ipad/i.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: name }); return { method: 'share', name }; }
    catch (e) { if (e && e.name === 'AbortError') return { method: 'cancelled', name }; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { method: 'download', name };
}
