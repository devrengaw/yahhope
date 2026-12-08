// Service Worker for YAH Hope PWA (installability + Web Push Notifications).
// Does not aggressively cache bundles so updates deploy immediately.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Pass through to network without intercepting
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {
    title: 'YAH Hope',
    body: 'Você tem uma nova atualização.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    url: '/portal/dashboard',
    tag: 'yah-hope-notification',
  };

  try {
    const data = event.data.json();
    payload = {
      ...payload,
      ...data,
      title: data.title || payload.title,
      body: data.body || data.message || payload.body,
      url: data.url || data.data?.url || payload.url,
    };
  } catch {
    try {
      const text = event.data.text();
      if (text) payload.body = text;
    } catch {
      // Ignore malformed push payload
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon,
    badge: payload.badge,
    tag: payload.tag,
    renotify: Boolean(payload.renotify),
    data: {
      url: payload.url,
    },
    ...(payload.image ? { image: payload.image } : {}),
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetPath = event.notification.data?.url || '/portal/dashboard';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if ('navigate' in client) {
              client.navigate(targetUrl).catch(() => {});
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
