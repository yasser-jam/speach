const CACHE = 'speacah-display-v3';
const ASSETS = [
  '/display', '/app.js', '/ui.js', '/display.js', '/content.js', '/app.css',
  '/assets/mark.svg', '/assets/lobby-art.webp',
  '/assets/plex-arabic-400.woff2', '/assets/plex-arabic-600.woff2', '/assets/plex-arabic-700.woff2',
  '/assets/plex-latin-400.woff2', '/assets/plex-latin-600.woff2', '/assets/plex-latin-700.woff2',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('speacah-display-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

async function fromNetworkOrCache(request, key) {
  try {
    const response = await fetch(request);
    if (response.status < 500) return response;
    return await caches.match(key) || response;
  } catch {
    return await caches.match(key) || Response.error();
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && ['/', '/display', '/display/'].includes(url.pathname)) {
    event.respondWith(fromNetworkOrCache(request, '/display'));
  } else if (ASSETS.includes(url.pathname) && url.pathname !== '/display') {
    event.respondWith(fromNetworkOrCache(request, url.pathname));
  }
});
