/* Zara — service worker v2.
 * Cache-first только для оболочки приложения (свои статичные файлы) и версионированных CDN-файлов.
 * Запросы к Supabase (API, Auth, Storage, Realtime) и всё остальное НЕ перехватываются и не кэшируются.
 * После правки index.html / app.js / config.js поднимите версию: zara-app-v7 → zara-app-v9.
 */
const C = 'zara-app-v12';
const SHELL = ['./', './index.html', './app.js', './config.js', './xlsx.js', './spisok.js', './feed.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png'];
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  // cache:'reload' — мимо HTTP-кэша браузера (GitHub Pages отдаёт max-age=600), иначе новая версия может собраться из старых файлов.
  e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, {cache:'reload'})))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))));
  self.clients.claim();
});

const okToCache = res => res && (res.ok || res.type === 'opaque');

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Свои файлы: ответ из кэша сразу, в фоне обновляем кэш (новая версия — со следующего открытия).
  if (url.origin === location.origin) {
    const key = req.mode === 'navigate' ? new Request(url.origin + url.pathname) : req;
    const net = fetch(req, {cache:'no-cache'}).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(key, cp)); }
      return res;
    });
    e.waitUntil(net.then(() => {}, () => {}));
    e.respondWith(
      caches.match(key, {ignoreSearch: req.mode === 'navigate'})
        .then(r => r || net)
        .catch(() => caches.match('./index.html'))
        .then(r => r || caches.match('./index.html'))
    );
    return;
  }

  // CDN (версия зашита в URL): cache-first.
  if (CDN.includes(url.hostname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      if (okToCache(res)) { const cp = res.clone(); caches.open(C).then(c => c.put(req, cp)); }
      return res;
    })));
  }
  // Остальное (в т.ч. *.supabase.co) — мимо service worker.
});
