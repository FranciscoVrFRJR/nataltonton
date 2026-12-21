const CACHE_VERSION = 'warcraft-natal-v15-webp-mix-2026-12-21';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const GAMES_CACHE = `${CACHE_VERSION}-games`;
const WALLPAPER_CACHE = `${CACHE_VERSION}-wallpapers`;
const MAX_WALLPAPER_ENTRIES = 28;

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './imagens/warcraft-1.jpg',
  './imagens/warcraft-2-tod.jpg',
  './imagens/warcraft-2-bdp.jpg',
  './imagens/android.webp',
  './imagens/icon-192.png',
  './imagens/favicon32.ico',
  './imagens/favicon16.ico'
];

function isIntroAudio(urlObj) {
  const path = (urlObj.pathname || '').toLowerCase();
  return path.endsWith('/intro.mp3') || path === 'intro.mp3';
}

function isGameBundle(urlObj) {
  const path = (urlObj.pathname || '').toLowerCase();
  return path.endsWith('.jsdos') || path.endsWith('.zip');
}

function isWallpaperOrSlider(urlObj) {
  const path = (urlObj.pathname || '').toLowerCase();
  return path.includes('/imagens/wallpaper') && /\.(webp|jpe?g|png)$/.test(path);
}

function isStaticAsset(urlObj) {
  const path = (urlObj.pathname || '').toLowerCase();
  return (
    path.endsWith('.html') ||
    path.endsWith('.webmanifest') ||
    path.endsWith('.ico') ||
    path.endsWith('.css') ||
    path.endsWith('.js') ||
    (path.startsWith('/imagens/') && /\.(webp|jpe?g|png)$/.test(path))
  );
}

async function trimCacheFIFO(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const removeCount = keys.length - maxEntries;
  for (let i = 0; i < removeCount; i++) {
    await cache.delete(keys[i]);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([STATIC_CACHE, GAMES_CACHE, WALLPAPER_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Nunca cacheia intro.mp3 nem requisições Range (206)
  if (isIntroAudio(url) || req.headers.has('range')) {
    return;
  }

  // Jogos (.jsdos / .zip): Cache First
  if (url.origin === self.location.origin && isGameBundle(url)) {
    event.respondWith(
      caches.open(GAMES_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(req, resp.clone()).catch(() => {});
        }
        return resp;
      })
    );
    return;
  }

  // Wallpapers / sliders: Cache First com teto FIFO
  if (url.origin === self.location.origin && isWallpaperOrSlider(url)) {
    event.respondWith(
      caches.open(WALLPAPER_CACHE).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        const resp = await fetch(req);
        if (resp && resp.ok) {
          await cache.put(req, resp.clone()).catch(() => {});
          await trimCacheFIFO(WALLPAPER_CACHE, MAX_WALLPAPER_ENTRIES);
        }
        return resp;
      })
    );
    return;
  }

  // Estáticos / capas / ícones da mesma origem: Stale-While-Revalidate
  if (url.origin === self.location.origin && isStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: true });
        const fetchPromise = fetch(req)
          .then((resp) => {
            if (resp && resp.ok) {
              cache.put(req, resp.clone()).catch(() => {});
            }
            return resp;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});