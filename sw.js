// Offline support: the app, the engine and the card data are stored on the first visit;
// card pictures are stored the first time each one is shown.
importScripts('src/version.js');
const PREFIX = `edison-app-${new URL('./', location).pathname}-`;
const APP = PREFIX + self.EDISON_VERSION, IMAGES = 'edison-images';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'src/version.js', 'src/app.js', 'src/ui.js', 'src/options.js', 'src/home.js', 'src/worker.js', 'src/styles.css', 'src/fonts.css', 'src/fonts/inter.woff2', 'src/fonts/space-grotesk.woff2',
  'src/vendor/preact-htm.js', 'src/core/ocgcore.mjs', 'src/core/ocgcore.wasm', 'src/core/engine.js', 'src/core/messages.js',
  'src/core/scenario.js', 'src/core/duel.js', 'src/core/db.js', 'src/core/explain.js', 'src/core/why.js', 'src/core/rulings.js', 'src/core/diagnose.js',
  'data/cards.json', 'data/scripts.json', 'data/strings.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => (k.startsWith(PREFIX) || /^edison-app-v\d+$/.test(k)) && k !== APP).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'images.ygoprodeck.com') {
    e.respondWith(caches.open(IMAGES).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // App files: network first (to pick up updates), stored copy when offline.
  // no-cache: ask the server every time, so an update on GitHub Pages shows up at once instead of after its 10-minute cache
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(APP).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))));
});
