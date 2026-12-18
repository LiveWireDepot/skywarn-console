// SKYWARN Console service worker: makes the console installable and lets the app shell open on a weak signal.
// Safety rules (weather data must never be stale):
//   * It only ever touches same-origin GET requests for the app shell: /, /index.html, /js/*.js,
//     /manifest.webmanifest and /icons/*. Everything else (NWS alerts, radar tiles, IEM storm reports,
//     /proxy/* feeds, YouTube, radio and every other host) is not intercepted at all: the browser fetches it
//     exactly as if there were no service worker, and nothing about it is stored.
//   * Shell files are network-first: always fetched fresh, and the cached copy is used only if the network
//     fails or takes longer than 6 seconds.
const CACHE = 'skywarn-shell-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'js/config.js', 'js/core.js', 'js/map.js', 'js/cams.js',
  'js/feeds.js', 'js/media.js', 'js/layout.js', 'js/spotter.js', 'js/app.js', 'icons/icon-192.png', 'icons/icon-512.png'];
const SCOPE_PATH = new URL(self.registration.scope).pathname; // e.g. "/"

function isShell(url) {
  if (url.origin !== self.location.origin) return false;
  if (!url.pathname.startsWith(SCOPE_PATH)) return false;
  const p = url.pathname.slice(SCOPE_PATH.length);
  return p === '' || p === 'index.html' || p === 'manifest.webmanifest' ||
    /^js\/[A-Za-z0-9_-]+\.js$/.test(p) || /^icons\/[A-Za-z0-9_.-]+\.(png|svg)$/.test(p);
}
function cacheKey(url) {
  const p = url.pathname.slice(SCOPE_PATH.length);
  return new URL(SCOPE_PATH + (p === '' ? 'index.html' : p), self.location.origin).href; // drop query strings
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(async f => {
    const url = new URL(f, self.registration.scope);
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) await c.put(cacheKey(url), res);
  }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('skywarn-') && k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!isShell(url)) return; // not ours: no respondWith, so the browser handles it normally and nothing is cached
  event.respondWith(networkFirst(req, cacheKey(url)));
});
async function networkFirst(req, key) {
  const cache = await caches.open(CACHE);
  const net = fetch(req, { cache: 'no-store' }).then(res => {
    if (res.ok && res.type === 'basic') cache.put(key, res.clone());
    return res;
  });
  try {
    return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 6000))]);
  } catch (e) {
    const hit = await cache.match(key);
    if (hit) return hit;
    return net; // nothing cached: keep waiting on the network (or fail like a normal request)
  }
}
// Tapping an alarm notification brings the console to the front.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(c => new URL(c.url).pathname.startsWith(SCOPE_PATH));
    return win ? win.focus() : self.clients.openWindow(SCOPE_PATH);
  }));
});
