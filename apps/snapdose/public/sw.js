/*
 * SnapDose service worker. It exists so dose reminders can be shown with
 * registration.showNotification(), which Android Chrome requires. It does not cache pages or handle
 * fetches, and it holds no schedule data: the reminders are run by the open SnapDose page.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Tapping a reminder brings SnapDose to the front, or opens it.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
      const open = windows.find(w => new URL(w.url).origin === self.location.origin);
      return open ? open.focus() : self.clients.openWindow('/');
    }),
  );
});
