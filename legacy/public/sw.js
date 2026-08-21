const CACHE_NAME = 'mysklad-cache-v1';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/items.html',
  '/categories.html',
  '/cell.html',
  '/module.html',
  '/setup.html',
  '/style.css',
  '/app.js',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png'
];

// Install event: cache static assets
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[Service Worker] Caching static assets');
      return cache.addAll(STATIC_ASSETS).catch(err => {
        console.warn('[Service Worker] Pre-caching failed (some assets might be generated later):', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate event: clean up old caches
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.map(key => {
          if (key !== CACHE_NAME) {
            console.log('[Service Worker] Removing old cache', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch event: handle requests
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Bypass cache for API calls and non-GET requests
  if (url.pathname.startsWith('/api/') || event.request.method !== 'GET') {
    return;
  }

  // Stale-While-Revalidate strategy for static assets
  event.respondWith(
    caches.open(CACHE_NAME).then(cache => {
      return cache.match(event.request).then(cachedResponse => {
        const fetchPromise = fetch(event.request).then(networkResponse => {
          if (networkResponse.status === 200) {
            cache.put(event.request, networkResponse.clone());
          }
          return networkResponse;
        }).catch(err => {
          console.log('[Service Worker] Fetch failed, resource might be unavailable offline:', err);
          return cachedResponse; // fallback to cache if network fails
        });

        // Return cached version if available, otherwise wait for network
        return cachedResponse || fetchPromise;
      });
    })
  );
});
