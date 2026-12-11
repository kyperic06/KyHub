const version = 'kyhub-arcade-v3';
const assets = ['./', './index.html', './style.css', './app.mjs', './games.mjs', './cloud.mjs', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(version).then(cache => cache.addAll(assets)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(
  keys.filter(key => key.startsWith('kyhub-arcade-') && key !== version).map(key => caches.delete(key))
))));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !assets.some(path => new URL(path, self.location).href === event.request.url)) return;
  event.respondWith(caches.open(version).then(async cache => (await cache.match(event.request)) ?? fetch(event.request)));
});
