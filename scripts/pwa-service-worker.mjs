export function generatePosServiceWorker(staticAssets) {
  const urls = [...new Set(['/', '/index.html', '/manifest.webmanifest', '/icons/dmx-pos-192.png', '/icons/dmx-pos-512.png', '/icons/dmx-pos-maskable-512.png', '/apple-touch-icon.png', ...staticAssets])]
  const signature = urls.join('|').split('').reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261).toString(16)
  return `const CACHE_NAME = 'dmx-pos-static-${signature}';
const PRECACHE_URLS = ${JSON.stringify(urls)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)));
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('dmx-pos-static-') && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/index.html')) || Response.error()));
    return;
  }
  if (PRECACHE_URLS.includes(url.pathname)) event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
`
}
