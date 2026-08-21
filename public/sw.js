// ─── Service worker: оболочка работает офлайн, данные всегда из сети ────────
const CACHE = 'mysklad-v2.0.0';
const SHELL = ['/', '/index.html', '/css/app.css', '/manifest.json', '/icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  // API и загруженные файлы — только из сети, чтобы не показывать устаревшие остатки
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return;

  // Остальное — сеть с откатом на кэш; свежий ответ кладём в кэш
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match('/index.html')))
  );
});
