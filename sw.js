// Service worker: keeps the app shell available so a reload during a network outage
// still shows the dashboard (with cached, clearly-stale data) instead of a browser error page.
// Network-first for our own files, so updates land as soon as the network is up.
const CACHE = 'sun-dashboard-v9';
const SHELL = [
  './', 'index.html', 'a.html', 'b.html', 'c.html',
  'css/base.css', 'js/core.js', 'js/cams.js', 'js/widgets.js', 'js/crowd.js', 'js/ratings.js', 'js/nowcast.js', 'js/stomps.js', 'js/radar.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const sameOrigin = url.origin === self.location.origin;
  const libs = url.host === 'cdnjs.cloudflare.com';
  if (e.request.method !== 'GET' || !(sameOrigin || libs)) return; // live data is never cached here
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: sameOrigin }))
  );
});
