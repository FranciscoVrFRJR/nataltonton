const CACHE_VERSION = 'warcraft-natal-v17-offline-3games-2026-12-21';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const GAMES_CACHE = `${CACHE_VERSION}-games`;
const WALLPAPER_CACHE = `${CACHE_VERSION}-wallpapers`;
const AUDIO_CACHE = `${CACHE_VERSION}-audio`;
const MAX_WALLPAPER_ENTRIES = 40;

const PRECACHE_STATIC = [
  './',
  './index.html',
  './manifest.webmanifest',
  './imagens/warcraft-1.webp',
  './imagens/warcraft-2-tod.webp',
  './imagens/warcraft-2-bdp.webp',
  './imagens/android.webp',
  './imagens/icon-192.png',
  './imagens/favicon32.ico',
  './imagens/favicon16.ico'
];

const PRECACHE_GAMES = [
  './MEMO/PC/warcraft.jsdos',
  './MEMO/PC/war2.jsdos',
  './MEMO/PC/War2Beyong.jsdos'
];

const PRECACHE_WALLPAPERS = [
  './imagens/Wallpaper1.webp',
  './imagens/Wallpaper2.webp',
  './imagens/Wallpaper3.jpeg',
  './imagens/wallpaper4.webp',
  './imagens/wallpaper5.webp',
  './imagens/wallpaper6.webp',
  './imagens/Wallpaper8.webp',
  './imagens/wallpaper9.webp',
  './imagens/wallpaper10.webp',
  './imagens/wallpaper11.webp',
  './imagens/wallpaper12.webp',
  './imagens/Wallpaper13.webp',
  './imagens/wallpaper14.webp',
  './imagens/wallpaper15.webp',
  './imagens/wallpaper16.webp',
  './imagens/wallpaper17.webp',
  './imagens/wallpaper18.webp',
  './imagens/wallpaper19.webp'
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

async function cacheUrlsWithReport(cache, urls) {
  const results = await Promise.allSettled(
    urls.map(async (url) => {
      const resp = await fetch(url, { cache: 'no-cache' });
      if (!resp || !resp.ok) {
        throw new Error(`Falha ao baixar ${url}: ${resp ? resp.status : 'sem resposta'}`);
      }
      await cache.put(url, resp);
      return url;
    })
  );

  const cached = [];
  const failed = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') cached.push(urls[i]);
    else failed.push({ url: urls[i], reason: r.reason?.message || String(r.reason) });
  });
  return { cached, failed };
}

async function broadcastStatus(payload) {
  const clientsList = await self.clients.matchAll({ includeUncontrolled: true });
  for (const client of clientsList) {
    client.postMessage(payload);
  }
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
    (async () => {
      const staticCache = await caches.open(STATIC_CACHE);
      const gamesCache = await caches.open(GAMES_CACHE);
      const wallpaperCache = await caches.open(WALLPAPER_CACHE);
      const audioCache = await caches.open(AUDIO_CACHE);

      await cacheUrlsWithReport(staticCache, PRECACHE_STATIC);
      await cacheUrlsWithReport(wallpaperCache, PRECACHE_WALLPAPERS);
      await cacheUrlsWithReport(audioCache, ['./intro.mp3']);
      await trimCacheFIFO(WALLPAPER_CACHE, MAX_WALLPAPER_ENTRIES);

      const gamesReport = await cacheUrlsWithReport(gamesCache, PRECACHE_GAMES);
      await broadcastStatus({
        type: 'WARCRAFT_CACHE_STATUS',
        ...gamesReport
      });

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([STATIC_CACHE, GAMES_CACHE, WALLPAPER_CACHE, AUDIO_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data) return;

  if (data.type === 'CACHE_WARCRAFT_BUNDLES' || data.type === 'RETRY_WARCRAFT_CACHE') {
    event.waitUntil(
      (async () => {
        const gamesCache = await caches.open(GAMES_CACHE);
        const report = await cacheUrlsWithReport(gamesCache, PRECACHE_GAMES);
        await broadcastStatus({
          type: 'WARCRAFT_CACHE_STATUS',
          ...report
        });
      })()
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Música (intro.mp3): Cache First com fallback para rede
  if (isIntroAudio(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(AUDIO_CACHE);
        const cached = await cache.match('./intro.mp3') || await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        const resp = await fetch(req);
        if (resp && resp.status === 200) {
          cache.put('./intro.mp3', resp.clone()).catch(() => {});
        }
        return resp;
      })()
    );
    return;
  }

  // Jogos (.jsdos / .zip): Cache First
  if (isGameBundle(url)) {
    event.respondWith(
      caches.open(GAMES_CACHE).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: true });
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

  // Wallpapers / slides: Cache First com teto FIFO
  if (isWallpaperOrSlider(url)) {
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

  // Estáticos / capas / ícones: Stale-While-Revalidate
  if (isStaticAsset(url)) {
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