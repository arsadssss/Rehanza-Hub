// No fetch interception or offline cache for private dashboard pages.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  if (!event.data) return;
  const { title, body, tag } = event.data.json();
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window' });
      await self.registration.showNotification(title, {
        body,
        tag,
        icon: '/icon-512.png?v=2',
        badge: '/images/favicon.png?v=2',
      });
      for (const tab of tabs) {
        if (tab.visibilityState === 'visible' && new URL(tab.url).pathname === '/dashboard') {
          tab.postMessage('refresh-order-alerts');
        }
      }
    })(),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL('/dashboard', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const tab = tabs.find((t) => t.url === url);
      if (tab) {
        await tab.focus();
        tab.postMessage('refresh-order-alerts');
      } else await self.clients.openWindow(url);
    })(),
  );
});
