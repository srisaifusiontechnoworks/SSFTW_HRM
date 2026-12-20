self.addEventListener('push', (event) => {
  let data = {
    title: 'SSFTW HRM',
    body: 'A leave request requires your attention.',
    targetUrl: '/leave',
  };
  try {
    if (event.data) {
      data = { ...data, ...event.data.json() };
    }
  } catch {
    // Use default payload
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/favicon.svg',
      data: { targetUrl: data.targetUrl || '/leave' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.targetUrl) || '/leave';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
