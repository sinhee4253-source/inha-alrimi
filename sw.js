// 본편 앱 화면과 학교 자료 캐시를 분리하여 업데이트 시에도 자료를 유지합니다.
const V='inha-shell-v16', DATA='inha-data-v1';
const ROOT=new URL('./',self.registration.scope);
const SHELL=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
const DATA_FILES=new Set(['data/official.json','data/classes.json','data/notices.json']);
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const data=await caches.open(DATA);
 for(const k of await caches.keys()){
  if(k===V||k===DATA||!/^inha-(?:v\d+|shell-v\d+)$/.test(k))continue;
  const old=await caches.open(k);
  for(const f of DATA_FILES){const key=new URL(f,ROOT).href;if(!await data.match(key)){const r=await old.match(key);if(r)await data.put(key,r)}}
  await caches.delete(k);
 }
 await self.clients.claim();
})()));
async function getNetwork(request){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),9000);
 try{const r=await fetch(request,{signal:ctl.signal});if(!r.ok)throw Error('HTTP '+r.status);return r}finally{clearTimeout(timer)}
}
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
 const rel=u.pathname.slice(ROOT.pathname.length);
 // 위클래스와 별도 앱의 페이지, 자료 및 캐시에는 관여하지 않습니다.
 const isData=DATA_FILES.has(rel),isPage=rel===''||rel==='index.html',isShell=SHELL.includes('./'+rel);
 if(!isData&&!isPage&&!isShell)return;
 if(isData){
  e.respondWith((async()=>{
   const key=u.origin+u.pathname,c=await caches.open(DATA);
   try{const r=await getNetwork(e.request);try{await c.put(key,r.clone())}catch{}return r}
   catch{const saved=await c.match(key);if(saved){const headers=new Headers(saved.headers);headers.set('X-Inha-Cache','fallback');return new Response(await saved.arrayBuffer(),{status:saved.status,headers})}return new Response(JSON.stringify({error:'offline'}),{status:503,headers:{'Content-Type':'application/json'}})}
  })());return;
 }
 if(isPage){
  e.respondWith((async()=>{const c=await caches.open(V),key=new URL('index.html',ROOT).href;try{const r=await getNetwork(e.request);try{await c.put(key,r.clone())}catch{}return r}catch{return (await c.match(key))||Response.error()}})());return;
 }
 e.respondWith(caches.open(V).then(async c=>(await c.match(e.request))||fetch(e.request)));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 e.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const app=windows.find(c=>{const u=new URL(c.url);return u.origin===ROOT.origin&&(u.pathname===ROOT.pathname||u.pathname===ROOT.pathname+'index.html')});
  if(app){await app.focus();app.postMessage({type:'OPEN_INBOX'});return}
  const root=new URL(ROOT.href);root.hash='inbox';await self.clients.openWindow(root.href);
 })());
});
