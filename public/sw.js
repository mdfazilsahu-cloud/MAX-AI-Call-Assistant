/* Genuine Web Push Service Worker for MAX AI Proactive Daily Conversations */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'MAX AI wants to chat',
    body: 'Open MAX AI to continue your conversation and explore a new topic today.',
    tag: 'max-ai-proactive-daily',
    topic: 'Daily Check-In',
    url: '/?proactive_push=1',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : payload.title,
          body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body : payload.body,
          tag: typeof parsed.tag === 'string' && parsed.tag.trim() ? parsed.tag : payload.tag,
          topic: typeof parsed.topic === 'string' ? parsed.topic : payload.topic,
          url: typeof parsed.url === 'string' ? parsed.url : payload.url,
        };
      }
    }
  } catch {
    if (event.data) {
      const rawText = event.data.text();
      if (rawText) payload.body = rawText;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      renotify: true,
      data: {
        url: payload.url,
        topic: payload.topic,
        body: payload.body,
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetUrl = typeof notifData.url === 'string' ? notifData.url : '/?proactive_push=1';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'MAX_PROACTIVE_PUSH_OPENED',
            topic: notifData.topic || '',
            body: notifData.body || '',
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
