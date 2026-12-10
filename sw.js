// 앱 화면은 캐시해서 오프라인에서도 열리고, 자료(data/)는 항상 네트워크 먼저 시도.
const V = 'inha-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const isData = u.pathname.includes('/data/');
  const isPage = e.request.mode === 'navigate' || u.pathname.endsWith('/index.html');
  if (isData || isPage) {
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(isData ? u.origin + u.pathname : e.request, c)); return r; })
      .catch(() => caches.match(isData ? u.origin + u.pathname : e.request).then((r) => r || caches.match('./index.html'))));
  } else {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  }
});
