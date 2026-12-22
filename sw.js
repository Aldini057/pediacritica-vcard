const CACHE_NAME = 'pediacritica-vcard-v1';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/app.js',
  './js/qr.js',
  './data/profiles.json',
  './vcf/pediacritica.vcf',
  './vcf/dr-luis-ruben-miranda.vcf',
  './assets/logo-placeholder.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests (including ?perfil=... or ?medico=...) fall back cleanly to cached index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => {
        if (cached) {
          // Refresh cache in background while returning fast cached shell
          fetch(request)
            .then((networkRes) => {
              if (networkRes && networkRes.ok) {
                const copy = networkRes.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
              }
            })
            .catch(() => {});
          return cached;
        }
        return fetch(request);
      })
    );
    return;
  }

  // Cache First for static assets and .vcf files
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    })
  );
});
