// Allow the previous installation to update even if it still serves cached HTML.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('kyhub-arcade-')) await caches.delete(name);
    }
    await self.registration.unregister();
  })());
});
