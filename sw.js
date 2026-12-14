// 앱 화면은 캐시해서 오프라인에서도 열리고, 자료(data/)는 항상 네트워크 먼저 시도.
const V = 'inha-v7';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('inha-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const isData = u.pathname.includes('/data/');
  const isPage = e.request.mode === 'navigate' || u.pathname.endsWith('/index.html');
  if (isData || isPage) {
    e.respondWith(fetch(e.request).then(async (r) => { if(!r.ok)throw Error('HTTP '+r.status); const c = r.clone(); try{await (await caches.open(V)).put(isData ? u.origin + u.pathname : e.request, c)}catch{} return r; })
      .catch(() => caches.match(isData ? u.origin + u.pathname : e.request).then((r) => r || (isData ? new Response(JSON.stringify({error:'offline'}),{status:503,headers:{'Content-Type':'application/json'}}) : caches.match('./index.html')))));
  } else {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  }
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil((async()=>{
    const root=new URL('./',self.registration.scope);
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const app=windows.find(c=>c.url.startsWith(root.href));
    if(app){await app.focus();app.postMessage({type:'OPEN_INBOX'});return}
    root.hash='inbox';await self.clients.openWindow(root.href);
  })());
});

self.addEventListener('push',e=>{
 e.waitUntil((async()=>{
  let d;try{d=e.data?.json()}catch{return}
  if(d?.type!=='timetable-change'||! /^[123]-\d{1,2}$/.test(d.cls)||! /^\d{4}-\d{2}-\d{2}$/.test(d.date)||!Number.isInteger(d.period)||! /^[a-f0-9]{64}$/.test(d.id))return;
  const [grade,room]=d.cls.split('-');
  await self.registration.showNotification('시간표 변동 · '+grade+'학년 '+room+'반',{body:d.date+' '+d.period+'교시: '+String(d.before||'수업 없음').slice(0,80)+' → '+String(d.after||'수업 없음').slice(0,80),tag:'push:'+d.id,icon:'./icons/icon-192.png',data:{target:'inbox'}});
 })());
});
