// Cache only the public, static app shell. Never cache private API responses.
const prefix = 'minicloud-shell-';
const cacheName =
  prefix + new URL(self.location.href).searchParams.get('build');
const root = new URL('/', self.location.origin).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch(root, {
        cache: 'no-store',
        credentials: 'omit',
      });
      if (!response.ok || response.redirected)
        throw new Error('Cannot cache shell');
      const html = await response.clone().text();
      const assets = Array.from(
        html.matchAll(
          /(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g,
        ),
        (m) => m[1].replaceAll('&amp;', '&'),
      );
      if (!assets.length) throw new Error('Missing build assets');
      const cache = await caches.open(cacheName);
      await cache.addAll([
        ...new Set([...assets, '/icon.svg', '/manifest.webmanifest']),
      ]);
      await cache.put(root, response);
    })(),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== cacheName)
          await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (
    req.method !== 'GET' ||
    url.origin !== self.location.origin ||
    req.headers.has('authorization') ||
    req.headers.has('range')
  )
    return;
  if (req.mode === 'navigate' && url.pathname === '/' && !url.search) {
    event.respondWith(
      fetch(req).catch(async () => (await caches.open(cacheName)).match(root)),
    );
  } else if (
    url.pathname.startsWith('/_next/static/') ||
    ['/icon.svg', '/manifest.webmanifest'].includes(url.pathname)
  ) {
    event.respondWith(
      (async () =>
        (await (await caches.open(cacheName)).match(req)) || fetch(req))(),
    );
  }
});
