// Clear the previous arcade's caches without intercepting KyOS requests.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('kyhub-arcade-')) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const home = new URL('./',self.registration.scope).href;
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing = windows.find(client => client.url.startsWith(home));
    if (existing) await existing.focus();
    else await self.clients.openWindow(home);
  })());
});
