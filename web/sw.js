// Service Worker: App-Shell offline verfügbar, Videos kommen immer live von YouTube.
const CACHE = 'akmtube-v4';
const SHELL = ['config.js', './', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'epub/index.html', 'epub/reader.css', 'epub/reader.js', 'epub/lib/jszip.min.js', 'epub/lib/epub.min.js',
  'shop/index.html', 'shop/manifest.webmanifest', 'shop/icons/icon.svg', 'shop/icons/icon-180.png', 'shop/icons/icon-192.png', 'shop/icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Network-first, damit Updates sofort ankommen; offline aus dem Cache.
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
