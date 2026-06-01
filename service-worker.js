// service-worker.js — 离线缓存（缓存优先）。改动静态资源时，提升 CACHE 版本号即可触发更新。
const CACHE = 'br-cache-v4';

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-192-maskable.png',
  './icon-512-maskable.png',
  './fonts/fonts.css',
  './fonts/bricolage-var.woff2',
  './fonts/hanken-var.woff2',
  './js/app.js',
  './js/sync.js',
  './js/util.js',
  './js/idb.js',
  './js/store.js',
  './js/seed.js',
  './js/state.js',
  './js/bus.js',
  './js/ui.js',
  './js/charts.js',
  './js/flows.js',
  './js/today.js',
  './js/foods.js',
  './js/stats.js',
  './js/settings.js',
];

// 允许页面催促等待中的新版本立即接管
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('install', (event) => {
  // 逐个缓存（allSettled）：单个资源 404 不会让整个预缓存失败，并记录是哪一个出错。
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(
        ASSETS.map((a) => cache.add(a).catch((err) => console.warn('[sw] precache miss', a, err)))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return; // 跨域请求不拦截

  // 页面导航：缓存优先（spec §6.1），缓存里没有才走网络
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html')
        .then((r) => r || caches.match('./'))
        .then((cached) => cached || fetch(req))
    );
    return;
  }

  // 其它静态资源：缓存优先，未命中再网络，并回填缓存
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.status === 200 && (resp.type === 'basic' || resp.type === 'default')) {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return resp;
      }).catch(() => cached);
    })
  );
});
