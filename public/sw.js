// Minimal pass-through service worker for PWA installability (Add to Home Screen).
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
