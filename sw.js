const version = 'kyhub-arcade-v11';
const assets = ['./', './index.html', './style.css?v=11', './app.mjs?v=11', './games.mjs?v=11', './arcade.mjs?v=11', './cloud.mjs?v=11', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(version).then(cache => cache.addAll(assets.map(url => new Request(url,{cache:"reload"})))).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(
  keys.filter(key => key.startsWith('kyhub-arcade-') && key !== version).map(key => caches.delete(key))
))));
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate' && new URL(event.request.url).href.startsWith(self.registration.scope)) {
    event.respondWith(fetch(event.request).catch(() => caches.open(version).then(cache => cache.match('./index.html'))));
    return;
  }
  if (event.request.method !== 'GET' || !assets.some(path => new URL(path, self.location).href === event.request.url)) return;
  event.respondWith(caches.open(version).then(async cache => (await cache.match(event.request)) ?? fetch(event.request)));
});
