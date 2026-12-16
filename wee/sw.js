const CACHE='wee-shell-v010';
const shell=['./','./index.html','./manifest.webmanifest','./icon.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('wee-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||!u.href.startsWith(self.registration.scope))return;
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r}).catch(()=>caches.open(CACHE).then(c=>c.match('./index.html'))));return}
e.respondWith(fetch(e.request).catch(()=>caches.open(CACHE).then(c=>c.match(e.request))));});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const root=new URL('./#schedule',self.registration.scope);const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});const current=tabs.find(c=>c.url.startsWith(self.registration.scope));if(current){await current.navigate(root.href);await current.focus()}else await self.clients.openWindow(root.href)})())});