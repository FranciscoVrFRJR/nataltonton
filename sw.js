/* Service Worker - Especial Natal Warcraft (js-dos)
 * Otimiza o cache para assets locais (HTML, manifest, áudio e capas) e recursos estáticos externos,
 * evitando cachear ROMs/bundles pesados (.jsdos/.zip/.wasm/.exe) ou requisições Range parciais.
 */
const CACHE_VERSION = 'warcraft-natal-v14-2026-12-17';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './intro.mp3',
  './imagens/warcraft-1.jpg',
  './imagens/warcraft-2-tod.jpg',
  './imagens/warcraft-2-bdp.jpg',
  './imagens/index.png',
  './imagens/index2.png',
  './imagens/sala.png',
  './imagens/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      for (const url of PRECACHE_ASSETS) {
        try {
          const resp = await fetch(url, { cache: 'no-cache' });
          if (resp && resp.ok) {
            await cache.put(url, resp);
          }
        } catch (err) {
          // Ignora recursos opcionais não encontrados no ambiente atual
        }
      }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

function isHeavyRomOrBinary(urlObj) {
  const path = (urlObj.pathname || '').toLowerCase();
  return (
    path.endsWith('.jsdos') ||
    path.endsWith('.zip') ||
    path.endsWith('.wasm') ||
    path.endsWith('.exe') ||
    path.endsWith('.iso') ||
    path.endsWith('.img')
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (isHeavyRomOrBinary(url) || req.headers.has('range')) {
    return;
  }

  // Navegação / HTML: Network-first com fallback para cache e ./index.html
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((networkResp) => {
          if (networkResp && networkResp.ok && url.origin === self.location.origin) {
            const clone = networkResp.clone();
            caches.open(RUNTIME_CACHE).then((c) => c.put(req, clone)).catch(() => {});
          }
          return networkResp;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || caches.match('./index.html') || caches.match('./');
        })
    );
    return;
  }

  // Mesma origem: Stale-While-Revalidate para carregar rápido e atualizar em segundo plano
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cachedResp) => {
        const fetchPromise = fetch(req)
          .then((networkResp) => {
            if (networkResp && networkResp.ok) {
              const clone = networkResp.clone();
              caches.open(RUNTIME_CACHE).then((c) => c.put(req, clone)).catch(() => {});
            }
            return networkResp;
          })
          .catch(() => cachedResp);

        return cachedResp || fetchPromise;
      })
    );
    return;
  }

  // Origem externa (Google Fonts, CDN js-dos): Cache-first com fallback de rede
  event.respondWith(
    caches.match(req).then((cachedResp) => {
      if (cachedResp) return cachedResp;
      return fetch(req)
        .then((networkResp) => {
          if (networkResp && (networkResp.ok || networkResp.type === 'opaque')) {
            const clone = networkResp.clone();
            caches.open(RUNTIME_CACHE).then((c) => c.put(req, clone)).catch(() => {});
          }
          return networkResp;
        })
        .catch(() => cachedResp);
    })
  );
});
