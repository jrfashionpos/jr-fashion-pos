// Network only: nothing is cached, so every deploy reaches the installed app on its next load.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><p>ইন্টারনেট সংযোগ নেই। সংযোগ চালু করে আবার চেষ্টা করুন।</p>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
