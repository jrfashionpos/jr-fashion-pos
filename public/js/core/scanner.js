/*
FILE: public/js/core/scanner.js
PURPOSE: Camera barcode scanner for every product search box (works in the Android app, a phone browser and a
         desktop browser with a webcam). Reads Code 128 (our labels), EAN/UPC and QR. The scanned text is put in the
         search box and Enter is "pressed", so each screen reacts exactly as if the code was typed or scanned by a USB scanner.
         The decoder (vendor/zxing-library.min.js) is loaded only when Scan is pressed.
USE:     scanField(inputElement, { continuous: true })  -> returns a wrapper (input + Scan button) to append instead of the input.
STATUS: written (Task 25)
*/
import { el, toast } from './ui.js';

let libPromise = null;
function loadLib() {
  if (globalThis.ZXing) return Promise.resolve(globalThis.ZXing);
  if (!libPromise) libPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/zxing-library.min.js', import.meta.url).href;
    s.onload = () => globalThis.ZXing ? resolve(globalThis.ZXing) : reject(new Error('Scanner library did not start.'));
    s.onerror = () => { libPromise = null; reject(new Error('Could not load the scanner library.')); };
    document.head.append(s);
  });
  return libPromise;
}

function beep() {
  try {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; if (!Ctx) return;
    const ctx = new Ctx(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 1100; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
    o.start(); setTimeout(() => { o.stop(); ctx.close(); }, 120);
  } catch { /* sound is optional */ }
  try { navigator.vibrate && navigator.vibrate(60); } catch { /* optional */ }
}

function friendlyError(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Camera permission was denied. Allow Camera for this app (phone Settings → Apps → JR FASHION POS → Permissions), then try again.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera was found on this device.';
  if (n === 'NotReadableError') return 'The camera is being used by another app. Close it and try again.';
  return (e && e.message) || 'Could not start the camera.';
}

/** Opens the scanner. onCode(text) is called for each scanned code. continuous=true keeps the camera open for the next item. */
export function openScanner({ title = 'Scan barcode', continuous = false, onCode } = {}) {
  let reader = null, closed = false, last = '', lastAt = 0, devices = [], devIndex = 0, loopId = 0, nativeOn = false;
  const video = el('video', { class: 'scan-video', playsinline: 'true', autoplay: 'true' });
  video.muted = true;
  const status = el('p', { class: 'muted', role: 'status', 'aria-live': 'polite', style: 'margin:var(--s2) 0 0' }, 'Starting camera…');
  const switchBtn = el('button', { class: 'btn hidden', type: 'button', onclick: () => { devIndex = (devIndex + 1) % devices.length; start(devices[devIndex].deviceId); } }, 'Switch camera');
  const done = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => close() }, continuous ? 'Done' : 'Cancel');
  const onKey = e => { if (e.key === 'Escape') close(); };
  const backdrop = el('div', { class: 'modal-backdrop', role: 'dialog', 'aria-modal': 'true' },
    el('div', { class: 'modal' }, el('h2', {}, title),
      el('div', { class: 'scan-box' }, video, el('div', { class: 'scan-line' })),
      status, el('div', { class: 'modal-actions' }, switchBtn, done)));
  function close() {
    if (closed) return; closed = true;
    document.removeEventListener('keydown', onKey);
    loopId++;
    try { reader && reader.reset(); } catch { /* ignore */ }
    const st = video.srcObject; if (st && st.getTracks) st.getTracks().forEach(t => t.stop());
    backdrop.remove();
  }
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  document.body.append(backdrop);

  async function handle(text) {
    const now = Date.now();
    if (text === last && now - lastAt < 2500) return;     // same label still in view
    last = text; lastAt = now; beep();
    if (!continuous) close();
    else status.textContent = 'Scanned: ' + text;
    try { await onCode(text); } catch (e) { toast((e && e.message) || 'Could not use this code.', 'error'); }
  }

  /* Keep the camera in focus and, where the browser has it (Chrome on Android), also use its built-in barcode detector,
     which reads small / slightly blurry labels much better than the JavaScript decoder. */
  /* Several labels can be in view at once: take the code nearest the centre (where the red line is), not just the first one found. */
  function pickCentral(list) {
    const codes = (list || []).filter(c => c && c.rawValue); if (!codes.length) return null;
    const cx = (video.videoWidth || 1) / 2, cy = (video.videoHeight || 1) / 2;
    const dist = c => { const b = c.boundingBox; return b ? Math.hypot(b.x + b.width / 2 - cx, b.y + b.height / 2 - cy) : 0; };
    return codes.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  }

  async function tuneCamera() {
    const track = video.srcObject && video.srcObject.getVideoTracks && video.srcObject.getVideoTracks()[0];
    if (track && track.applyConstraints) {
      const caps = (track.getCapabilities && track.getCapabilities()) || {};
      if (caps.focusMode && caps.focusMode.includes('continuous')) { try { await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch { /* optional */ } }
    }
    const BD = globalThis.BarcodeDetector; if (!BD) return;
    let det; try { det = new BD({ formats: ['code_128', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_39', 'qr_code'] }); } catch { return; }
    const my = ++loopId; nativeOn = true;
    const tick = async () => {
      if (closed || my !== loopId) return;
      try { if (video.readyState >= 2) { const r = await det.detect(video); const hit = pickCentral(r); if (hit) handle(hit.rawValue); } } catch { /* try again */ }
      setTimeout(tick, 120);
    };
    tick();
  }

  async function start(deviceId) {
    loopId++; nativeOn = false;
    status.textContent = 'Starting camera…';
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('The camera needs a secure (https) page. Open the app from its https link.');
      const Z = await loadLib(); if (closed) return;
      try { reader && reader.reset(); } catch { /* ignore */ }
      const hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_39, Z.BarcodeFormat.QR_CODE]);
      hints.set(Z.DecodeHintType.TRY_HARDER, true);
      reader = new Z.BrowserMultiFormatReader(hints, 150);
      const cb = (result) => { if (result && !closed && !nativeOn) handle(result.getText()); };
      if (deviceId) await reader.decodeFromVideoDevice(deviceId, video, cb);
      else await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }, video, cb);
      if (closed) { close(); return; }
      status.textContent = 'Hold the phone about 15–20 cm from the label and keep it flat.';
      tuneCamera();
      try {
        devices = await reader.listVideoInputDevices();
        if (devices.length > 1) switchBtn.classList.remove('hidden');
      } catch { /* switching is optional */ }
    } catch (e) { status.textContent = friendlyError(e); }
  }
  start();
}

/** input + "Scan" button in one row. Scanned text goes into the input and Enter is triggered. */
export function scanField(input, { continuous = false, title } = {}) {
  const fire = code => {
    input.value = code;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  };
  const btn = el('button', { class: 'btn scan-btn', type: 'button', 'aria-label': 'Scan barcode with the camera', onclick: () => openScanner({ title, continuous, onCode: fire }) }, '📷 Scan');
  return el('div', { class: 'scan-field' }, input, btn);
}
