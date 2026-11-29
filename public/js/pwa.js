// Registers the service worker and handles the "install app" button.
let prompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; });
if ('serviceWorker' in navigator && !window.Capacitor) navigator.serviceWorker.register('/sw.js').catch(() => {});
window.jrInstall = async () => {
  if (prompt) { const p = prompt; prompt = null; await p.prompt(); return; }
  alert('Chrome-এ উপরের ⋮ মেনু থেকে "Install app" বা "Add to Home screen" চাপুন।\niPhone-এ Share বাটন থেকে "Add to Home Screen" চাপুন।\nআগে ইনস্টল করা থাকলে হোম স্ক্রিন থেকে অ্যাপটি খুলুন।');
};
