/* eslint-disable no-restricted-globals */

self.addEventListener('push', function (event) {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'Pasar Lokal — Notifikasi Transaksi';
  const options = {
    body: payload.body || 'Ada pembaruan transaksi pesanan terbaru.',
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || 'pasar-lokal-tx',
    renotify: true,
    vibrate: [200, 100, 200],
    requireInteraction: Boolean(payload.requireInteraction),
    data: payload.data || { url: '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('message', function (event) {
  const msg = event && event.data;
  if (!msg || msg.type !== 'SHOW_OUTSIDE_NOTIFICATION') return;

  const title = msg.title || 'Pasar Lokal';
  const options = Object.assign(
    {
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      vibrate: [200, 100, 200],
      renotify: true,
    },
    msg.options || {}
  );

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();

  const data = (event.notification && event.notification.data) || {};
  let targetPath = '/';
  try {
    const params = new URLSearchParams();
    if (data.role) params.set('notif_role', String(data.role));
    if (data.route) params.set('notif_route', String(data.route));
    if (data.orderId) params.set('notif_order_id', String(data.orderId));
    if (data.threadId) params.set('notif_thread_id', String(data.threadId));
    const qs = params.toString();
    targetPath = qs ? '/?' + qs : data.url || '/';
  } catch {
    targetPath = data.url || '/';
  }

  const absoluteTargetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        for (let i = 0; i < clientList.length; i++) {
          const client = clientList[i];
          if (client.url && client.url.indexOf(self.location.origin) === 0) {
            client.postMessage({
              type: 'PASAR_LOKAL_NOTIFICATION_CLICK',
              payload: data,
            });
            if ('focus' in client) {
              return client.focus();
            }
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(absoluteTargetUrl);
        }
        return undefined;
      })
  );
});
