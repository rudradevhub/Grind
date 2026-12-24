/* eslint-disable no-restricted-globals */
/**
 * Grind service worker.
 *
 * The data lives on the device, so the app must open with no network at all.
 * Every screen is a static page, cached at install together with the scripts
 * and styles it references.
 *
 * * Navigations      network first (so updates arrive), cache after 2.5s or on
 *                    failure.
 * * Build assets     cache first; they are content-hashed and never change.
 * * Icons/manifest   stale-while-revalidate.
 * * Everything else  straight to the network. Nothing from Supabase is cached.
 */

const VERSION = 'grind-v2';
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
const OFFLINE_URL = '/offline.html';
const NETWORK_TIMEOUT_MS = 2500;

const PRECACHE = [OFFLINE_URL, '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
const ROUTES = [
  '/', '/tasks', '/habits', '/insights', '/calendar', '/goals', '/focus',
  '/reading', '/review', '/settings', '/onboarding',
];

/** Caches one screen and every build asset its HTML points at. */
async function cacheRoute(route) {
  const response = await fetch(route, { cache: 'reload' });
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const shell = await caches.open(SHELL_CACHE);
  const assets = await caches.open(ASSET_CACHE);
  await shell.put(route, response);
  const urls = [...new Set(html.match(/\/_next\/static\/[^"'\\)\s]+/g) || [])];
  await Promise.all(urls.map(async (url) => (await assets.match(url)) || assets.add(url).catch(() => {})));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      await shell.addAll(PRECACHE).catch(() => {});
      await Promise.all(ROUTES.map((route) => cacheRoute(route).catch(() => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

/** Never touch anything that could carry a session. */
function isBypassed(url, request) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith('/auth/')) return true;
  if (url.pathname.startsWith('/api/')) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (isBypassed(url, request)) return;

  // ---- Navigations: network first, but never make the user wait on it ----
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        const network = fetch(request).then(async (response) => {
          if (response.ok && response.type === 'basic') {
            const cache = await caches.open(SHELL_CACHE);
            cache.put(request, response.clone());
          }
          return response;
        });
        try {
          if (!cached) return await network;
          const slow = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
          return await Promise.race([network, slow]);
        } catch {
          return (
            cached ||
            (await caches.match(OFFLINE_URL)) ||
            new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
          );
        }
      })(),
    );
    return;
  }

  // ---- Hashed build output: cache first ----
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(ASSET_CACHE);
          cache.put(request, response.clone());
        }
        return response;
      })(),
    );
    return;
  }

  // ---- Icons and manifest: stale while revalidate ----
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        const network = fetch(request)
          .then(async (response) => {
            if (response.ok) {
              const cache = await caches.open(ASSET_CACHE);
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })(),
    );
  }
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

// Tapping a reminder brings the app forward.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open[0]) return open[0].focus();
      return self.clients.openWindow('/');
    })(),
  );
});
